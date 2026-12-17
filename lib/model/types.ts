import type { z } from "zod";

export interface ModelMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  /** Only present when the provider reports a cost. */
  costUsd?: number;
}

export interface JsonRequest<T> {
  model: string;
  messages: ModelMessage[];
  schema: z.ZodType<T>;
  schemaName: string;
  /** Optional clean-up of common provider drift before Zod validation. */
  normalize?: (value: unknown) => unknown;
  maxOutputTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface JsonResult<T> {
  value: T;
  raw: string;
  usage: ModelUsage;
  model: string;
  attempts: number;
}

export type ModelErrorKind =
  | "auth"
  | "rate_limit"
  | "timeout"
  | "network"
  | "server"
  | "invalid_response"
  | "cancelled"
  | "unsupported"
  | "budget";

export class ModelError extends Error {
  readonly kind: ModelErrorKind;
  readonly status?: number;
  readonly retryable: boolean;
  readonly detail?: string;

  constructor(
    kind: ModelErrorKind,
    message: string,
    options: { status?: number; retryable?: boolean; detail?: string; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "ModelError";
    this.kind = kind;
    this.status = options.status;
    this.retryable =
      options.retryable ?? (kind === "rate_limit" || kind === "server" || kind === "network");
    this.detail = options.detail;
  }
}

export function isModelError(error: unknown): error is ModelError {
  return error instanceof ModelError;
}

/** A transport boundary that can be stubbed in tests. */
export interface ModelGateway {
  generateJson<T>(request: JsonRequest<T>): Promise<JsonResult<T>>;
  /** A cheap round-trip used by the settings connection test. */
  probe(model: string): Promise<{ latencyMs: number; model: string }>;
}
