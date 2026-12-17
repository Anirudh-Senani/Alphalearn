import { describe, expect, it } from "vitest";
import { z } from "zod";

import { OpenAICompatibleGateway } from "@/lib/model/openai";
import { ModelError } from "@/lib/model/types";

const Answer = z.object({ answer: z.string(), confidence: z.number().min(0).max(1) });

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function completion(content: string, usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }) {
  return jsonResponse({ model: "test-model", choices: [{ message: { content } }], usage });
}

interface Stub {
  calls: Array<{ url: string; body: Record<string, unknown> }>;
  fetchImpl: typeof fetch;
}

function stub(...handlers: Array<(call: number) => Response | Promise<Response>>): Stub {
  const calls: Stub["calls"] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url: String(input), body });
    const handler = handlers[Math.min(calls.length - 1, handlers.length - 1)]!;
    return handler(calls.length);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

function gateway(fetchImpl: typeof fetch, overrides: Partial<ConstructorParameters<typeof OpenAICompatibleGateway>[0]> = {}) {
  return new OpenAICompatibleGateway({
    baseUrl: "https://provider.test/v1/",
    apiKey: "sk-test",
    fetchImpl,
    maxRetries: 2,
    sleep: async () => {},
    ...overrides,
  });
}

const request = {
  model: "test-model",
  schema: Answer,
  schemaName: "answer",
  messages: [{ role: "user" as const, content: "Answer." }],
};

describe("OpenAICompatibleGateway", () => {
  it("returns validated JSON and usage from a fenced completion", async () => {
    const s = stub(() => completion('```json\n{"answer":"42","confidence":0.8}\n```'));
    const result = await gateway(s.fetchImpl).generateJson(request);

    expect(result.value).toEqual({ answer: "42", confidence: 0.8 });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15, costUsd: undefined });
    expect(result.attempts).toBe(1);
    expect(s.calls[0]!.url).toBe("https://provider.test/v1/chat/completions");
    expect(s.calls[0]!.body.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { name: "answer" },
    });
  });

  it("repairs once with the validation error, then succeeds", async () => {
    const s = stub(
      () => completion('{"answer":"42","confidence":"high"}'),
      () => completion('{"answer":"42","confidence":0.9}'),
    );
    const result = await gateway(s.fetchImpl).generateJson(request);

    expect(result.value.confidence).toBe(0.9);
    const repairMessages = s.calls[1]!.body.messages as Array<{ role: string; content: string }>;
    expect(repairMessages).toHaveLength(4);
    expect(repairMessages.at(-1)!.content).toMatch(/did not validate/);
    expect(repairMessages.at(-1)!.content).toContain("confidence");
  });

  it("falls back when a provider rejects response_format", async () => {
    const s = stub(
      () => new Response('{"error":"response_format is not supported"}', { status: 400 }),
      () => completion('{"answer":"42","confidence":0.7}'),
    );
    const result = await gateway(s.fetchImpl).generateJson(request);

    expect(result.value.answer).toBe("42");
    expect(s.calls[1]!.body.response_format).toBeUndefined();
    const messages = s.calls[1]!.body.messages as Array<{ content: string }>;
    expect(messages.some((m) => m.content.includes("JSON Schema"))).toBe(true);
  });

  it("does not retry an authentication failure", async () => {
    const s = stub(() => new Response('{"error":"invalid api key"}', { status: 401 }));
    await expect(gateway(s.fetchImpl).generateJson(request)).rejects.toMatchObject({
      kind: "auth",
      status: 401,
      retryable: false,
    });
    expect(s.calls).toHaveLength(1);
  });

  it("retries a rate limit and then succeeds", async () => {
    const s = stub(
      () => new Response('{"error":"slow down"}', { status: 429 }),
      () => completion('{"answer":"ok","confidence":1}'),
    );
    const result = await gateway(s.fetchImpl).generateJson(request);
    expect(result.value.answer).toBe("ok");
    expect(s.calls).toHaveLength(2);
  });

  it("surfaces a timeout as a typed error", async () => {
    const fetchImpl = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as typeof fetch;

    const error = await gateway(fetchImpl, { timeoutMs: 10 })
      .generateJson(request)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ModelError);
    expect((error as ModelError).kind).toBe("timeout");
  });

  it("gives up after two repairs when responses stay invalid", async () => {
    const s = stub(
      () => completion("not json at all"),
      () => completion('{"answer":"42"}'),
    );
    await expect(gateway(s.fetchImpl).generateJson(request)).rejects.toMatchObject({
      kind: "invalid_response",
    });
    expect(s.calls).toHaveLength(3);
  });

  it("always sends the schema in the prompt even when response_format is used", async () => {
    const s = stub(() => completion('{"answer":"42","confidence":0.8}'));
    await gateway(s.fetchImpl).generateJson(request);

    const messages = s.calls[0]!.body.messages as Array<{ role: string; content: string }>;
    expect(s.calls[0]!.body.response_format).toBeDefined();
    expect(messages[0]!.role).toBe("system");
    expect(messages[0]!.content).toContain("JSON Schema");
    expect(messages[0]!.content).toContain('"confidence"');
  });

  it("repairs twice and succeeds on the third schema attempt", async () => {
    const s = stub(
      () => completion('{"answer":"42","confidence":"high"}'),
      () => completion('{"answer":"42"}'),
      () => completion('{"answer":"42","confidence":0.9}'),
    );
    const result = await gateway(s.fetchImpl).generateJson(request);

    expect(result.value.confidence).toBe(0.9);
    expect(result.attempts).toBe(3);
    const repairMessages = s.calls[1]!.body.messages as Array<{ content: string }>;
    expect(repairMessages.at(-1)!.content).toContain("JSON Schema");
    expect(repairMessages.at(-1)!.content).toContain("confidence");
  });

  it("treats null optional values as absent", async () => {
    const schema = z.object({ answer: z.string(), note: z.string().optional() });
    const s = stub(() => completion('{"answer":"42","note":null}'));
    const result = await gateway(s.fetchImpl).generateJson({ ...request, schema });
    expect(result.value).toEqual({ answer: "42" });
  });

  it("classifies a server failure as retryable", async () => {
    const s = stub(() => new Response('{"error":"boom"}', { status: 503 }));
    const error = (await gateway(s.fetchImpl, { maxRetries: 1 })
      .generateJson(request)
      .catch((caught: unknown) => caught)) as ModelError;

    expect(error.kind).toBe("server");
    expect(s.calls).toHaveLength(2);
  });

  it("probes a model with a tiny completion", async () => {
    const s = stub(() => completion("ready"));
    const result = await gateway(s.fetchImpl).probe("test-model");
    expect(result.model).toBe("test-model");
    expect(s.calls[0]!.body.max_tokens).toBe(5);
  });
});
