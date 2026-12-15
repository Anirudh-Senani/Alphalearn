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
