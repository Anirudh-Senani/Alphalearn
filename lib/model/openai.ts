import { z } from "zod";

import { stripNullObjectKeys } from "@/lib/model/normalize";
import {
  ModelError,
  type JsonRequest,
  type JsonResult,
  type ModelErrorKind,
  type ModelGateway,
  type ModelMessage,
  type ModelUsage,
} from "@/lib/model/types";

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  /** Per-request timeout. */
  timeoutMs?: number;
  /** Extra transport attempts for rate limits, 5xx and network failures. */
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost?: number;
  };
}

type JsonObject = Record<string, unknown>;

/**
 * An OpenAI-compatible chat-completions client.
 *
 * Behaviour that matters for provider portability:
 * - always includes the JSON Schema contract in the prompt, even when the
 *   endpoint accepts `response_format` (many providers ignore enforcement);
 * - sends `response_format` best-effort and retries without it when a provider
 *   rejects the parameter;
 * - validates locally with Zod, allowing at most two repair requests that
 *   repeat the validation error and schema;
 * - strips null object keys and runs an optional request-level normalizer
 *   before strict validation;
 * - classifies failures so callers can show a specific remedy.
 */
export class OpenAICompatibleGateway implements ModelGateway {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(config: OpenAICompatibleConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.timeoutMs = config.timeoutMs ?? 90_000;
    this.maxRetries = config.maxRetries ?? 2;
    this.sleep = config.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async generateJson<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    const schema = providerSchema(request.schema, request.schemaName);
    // Many OpenAI-compatible providers accept `response_format` without
    // enforcing it. Always state the schema in the prompt so the model sees
    // the contract even when the provider ignores the parameter.
    const baseMessages = withSchemaInstruction(request.messages, schema.value);
    const repairs: ModelMessage[] = [];
    let useResponseFormat = true;
    let repairCount = 0;
    let attempts = 0;
    const maxRepairs = 2;

    for (let call = 0; call <= this.maxRetries + maxRepairs + 1; call++) {
      attempts++;
      const body: JsonObject = {
        model: request.model,
        messages: [...baseMessages, ...repairs],
        temperature: request.temperature ?? 0.2,
        max_tokens: request.maxOutputTokens ?? 4096,
        ...(useResponseFormat
          ? {
              response_format: {
                type: "json_schema",
                json_schema: { name: request.schemaName, strict: false, schema: schema.value },
              },
            }
          : {}),
      };

      const response = await this.post("/chat/completions", body, request.signal);

      if (!response.ok) {
        const text = await safeText(response);
        if (useResponseFormat && isResponseFormatRejection(response.status, text)) {
          useResponseFormat = false;
          attempts--;
          continue;
        }
        const error = classifyStatus(response.status, text);
        if (error.retryable && call < this.maxRetries) {
          await this.sleep(backoffMs(call));
          continue;
        }
        throw error;
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.trim() === "") {
        throw new ModelError("invalid_response", "The provider returned an empty completion.", {
          detail: "No assistant content in choices[0].message.content.",
        });
      }

      const parsedResult = tryParseJson(content);
      if (!parsedResult.ok) {
        if (repairCount < maxRepairs) {
          repairCount++;
          repairs.push({ role: "assistant", content });
          repairs.push({
            role: "user",
            content:
              "That was not a valid JSON object. Return one JSON object only, with no prose or code fences.",
          });
          continue;
        }
        throw parsedResult.error;
      }

      // Models often emit explicit nulls for optional keys. Null object keys
      // are equivalent to omitting them for our schemas.
      const cleaned = stripNullObjectKeys(parsedResult.value);
      const prepared = request.normalize ? request.normalize(cleaned) : cleaned;
      const validated = request.schema.safeParse(stripNullObjectKeys(prepared));

      if (validated.success) {
        return {
          value: validated.data,
          raw: content,
          usage: usageFrom(payload),
          model: payload.model ?? request.model,
          attempts,
        };
      }

      if (repairCount < maxRepairs) {
        repairCount++;
        repairs.push({ role: "assistant", content });
        repairs.push({ role: "user", content: repairInstruction(validated.error, schema.value) });
        continue;
      }

      throw new ModelError(
        "invalid_response",
        "The provider's JSON did not match the requested schema.",
        { detail: z.prettifyError(validated.error) },
      );
    }

    throw new ModelError("rate_limit", "Gave up after repeated retries.", { retryable: false });
  }

  async probe(model: string): Promise<{ latencyMs: number; model: string }> {
    const started = Date.now();
    const response = await this.post(
      "/chat/completions",
      {
        model,
        messages: [{ role: "user", content: "Reply with the single word: ready" }],
        max_tokens: 5,
        temperature: 0,
      },
      undefined,
    );

    if (!response.ok) {
      throw classifyStatus(response.status, await safeText(response));
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    if (!payload.choices?.length) {
      throw new ModelError("invalid_response", "The provider replied without a completion.");
    }
    return { latencyMs: Date.now() - started, model: payload.model ?? model };
  }

  private async post(path: string, body: JsonObject, signal?: AbortSignal): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("timeout")), this.timeoutMs);
    const forwardAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason);
      else signal.addEventListener("abort", forwardAbort, { once: true });
    }

    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (signal?.aborted) {
        throw new ModelError("cancelled", "The request was cancelled.", {
          retryable: false,
          cause: error,
        });
      }
      if (controller.signal.aborted) {
        throw new ModelError(
          "timeout",
          `The provider did not respond within ${Math.round(this.timeoutMs / 1000)}s.`,
          { cause: error },
        );
      }
      throw new ModelError("network", "Could not reach the provider. Check the base URL.", {
        cause: error,
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forwardAbort);
    }
  }
}

function usageFrom(payload: ChatCompletionResponse): ModelUsage {
  const usage = payload.usage;
  return {
    inputTokens: usage?.prompt_tokens,
    outputTokens: usage?.completion_tokens,
    totalTokens: usage?.total_tokens,
    costUsd: typeof usage?.cost === "number" ? usage.cost : undefined,
  };
}

function tryParseJson(
  content: string,
): { ok: true; value: unknown } | { ok: false; error: ModelError } {
  try {
    return { ok: true, value: parseJsonContent(content) };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof ModelError
          ? error
          : new ModelError("invalid_response", "The provider did not return valid JSON."),
    };
  }
}

function parseJsonContent(content: string): unknown {
  const trimmed = content.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(withoutFence);
  } catch {
    const first = withoutFence.indexOf("{");
    const last = withoutFence.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(withoutFence.slice(first, last + 1));
      } catch {
        // fall through
      }
    }
    throw new ModelError("invalid_response", "The provider did not return valid JSON.", {
      detail: withoutFence.slice(0, 500),
    });
  }
}

function providerSchema(schema: z.ZodType, name: string): { value: JsonObject } {
  // Zod 4 emits a complete JSON Schema; providers reject `$schema` and `$id`.
  const converted = z.toJSONSchema(schema, { io: "output", target: "draft-7" }) as unknown;
  if (typeof converted !== "object" || converted === null) {
    throw new ModelError("unsupported", `Schema "${name}" could not be converted to JSON Schema.`, {
      retryable: false,
    });
  }
  const json = converted as JsonObject;
  delete json.$schema;
  delete json.$id;
  delete json.title;
  return { value: json };
}

function withSchemaInstruction(messages: ModelMessage[], schema: JsonObject): ModelMessage[] {
  const instruction = `Respond with one JSON object only, with no prose or code fences. It must validate against this JSON Schema:\n${JSON.stringify(schema)}\nOmit optional keys you do not need instead of setting them to null.`;
  const [first, ...rest] = messages;
  if (first?.role === "system") {
    return [{ ...first, content: `${first.content}\n\n${instruction}` }, ...rest];
  }
  return [{ role: "system", content: instruction }, ...messages];
}

function repairInstruction(error: z.ZodError, schema: JsonObject): string {
  return [
    "That JSON did not validate. Fix it and return the corrected JSON object only.",
    "Validation issues:",
    z.prettifyError(error),
    "It must validate against this JSON Schema:",
    JSON.stringify(schema),
  ].join("\n");
}

function isResponseFormatRejection(status: number, text: string): boolean {
  if (status !== 400 && status !== 422 && status !== 404) return false;
  return /response_format|json_schema|structured/i.test(text);
}

function classifyStatus(status: number, text: string): ModelError {
  const detail = text.slice(0, 800);
  const kind: ModelErrorKind =
    status === 401 || status === 403
      ? "auth"
      : status === 429
        ? "rate_limit"
        : status >= 500
          ? "server"
          : "unsupported";

  const messages: Record<ModelErrorKind, string> = {
    auth: "The provider rejected the API key.",
    rate_limit: "The provider rate-limited the request.",
    server: "The provider returned a server error.",
    unsupported: `The provider rejected the request (HTTP ${status}).`,
    timeout: "The provider did not respond in time.",
    network: "Could not reach the provider.",
    invalid_response: "The provider returned an unusable response.",
    cancelled: "The request was cancelled.",
    budget: "The configured budget is exhausted.",
  };

  return new ModelError(kind, messages[kind], { status, detail });
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function backoffMs(attempt: number): number {
  return Math.min(250 * 2 ** attempt, 2_000);
}
