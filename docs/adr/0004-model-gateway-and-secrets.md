# ADR 0004 — OpenAI-compatible gateway, secure settings and budgets

Status: accepted  
Date: 2026-12-15

## Context

The app needs to call a language model for scoping, content authoring, written-answer grading,
assumption generation, planning, artifact generation and memory summaries. The learner has
OpenAI-compatible API keys and wants to configure the provider from the app rather than edit
environment files.

The app is local-first and must not leak secrets into session files, logs or browser storage.
Provider endpoints vary in their support for structured outputs, vision, usage reporting and
pricing.

## Decision

### Gateway

Use one internal `ModelGateway` interface with an OpenAI-compatible adapter:

- configurable base URL;
- configurable API key;
- separate model IDs for the authoring/grading model and an optional vision reviewer;
- structured-output requests with a JSON-schema validation and repair loop;
- timeouts, cancellation, retry limits and error classification;
- usage captured when the provider returns it, with cost estimated only when pricing is known;
- a test seam that accepts recorded fixtures/stubs. There is no user-facing fake-provider mode.

### Structured output resilience

OpenAI-compatible providers vary in how they implement `response_format`: some reject it,
some accept it but ignore enforcement, and some return near-schema JSON with nulls, casing
drift or alias keys for optional fields. The gateway therefore treats the provider as
untrusted and validates every generation locally:

1. **The schema always travels in the prompt.** `OpenAICompatibleGateway.generateJson` appends
   the JSON Schema contract and a "JSON object only" instruction to the system message on every
   call. `response_format` (`type: "json_schema"`, `strict: false`) is still sent best-effort,
   and the call is retried without it when a provider rejects the parameter with a matching
   400/422/404 error.
2. **Local Zod validation is authoritative.** Schemas remain pure Zod so they convert to JSON
   Schema for the provider. Stored and domain objects remain strictly validated; drift is not
   allowed to leak into persisted session state.
3. **Nulls and common drift are cleaned at the model boundary.** The gateway recursively removes
   null-valued object keys. Requests may supply a `normalize` hook that runs on the parsed object
   before Zod validation to handle provider quirks such as string list entries, `name`/`title`
   aliases, numeric strings, casing differences or contradictory optional fields. Normalizers
   live in domain or generator modules (for example `lib/domain/scope.ts`,
   `lib/diagnostic/blueprint.ts`, `lib/ai/*`) and never relax the stored schemas.
4. **Bounded repair.** A parse failure or Zod validation failure produces at most **two repair
   requests** (three generation attempts total, separate from transport retries). Each repair
   repeats the assistant's bad output, the validation issues and the full JSON Schema so the
   model can correct itself. After the cap the gateway throws an `invalid_response` `ModelError`
   with detail; callers never proceed on unvalidated output.
5. **Transport retries are separate.** Rate limits, 5xx responses and network errors have their
   own bounded retry count with backoff; parse/schema repairs do not consume transport retries
   and vice versa.

Tests cover schema-in-prompt, the third-attempt recovery path, repair exhaustion, null
stripping and normalisation hooks. `tests/unit/provider-live.test.ts` (gated by
`ALPHALEARN_LIVE_PROVIDER=1`) exercises every authoring module against a configured
OpenAI-compatible endpoint with a real key, without printing the key.

The gateway and normalisers are original implementations; no LearnHarness model-client code was
copied (see ADR 0003).

### Secret storage

The key is entered in Settings and posted once to the local server. The server stores it in:

1. the macOS Keychain (or the platform keychain where a supported adapter exists);
2. otherwise a local secret file with `0600` permissions outside the data directory.

The browser receives only a masked hint. The key is never written to session files, JSONL
events, artifact specs, prompts, logs or git-tracked files.

### Budgets

Settings expose per-session, daily and monthly budgets. All default to unlimited and can be
configured independently.

- Warn at 80% of a configured budget.
- Pause model work at 100% with an explicit one-time override.
- Display estimated cost and token usage per session.
- If cost is not reported, allow token budgets or user-entered per-million-token prices.

### Search

A search API key can be added later for topic research. Its absence must not break the app;
the knowledge builder records that grounding is reduced.

## Consequences

- Settings need a connection test that does not persist a failed key.
- Long operations must be cancellable and budget-aware between model calls.
- Tests use injected gateway fixtures, not a live key.
- A provider can be swapped for a local OpenAI-compatible server without code changes.
