# ADR 0001 — Local web app with a deterministic host

Status: accepted  
Date: 2026-12-15

## Context

AlphaLearn is a single-learner, local-first learning harness. It needs a rich
phase-specific interface, server-side model calls, local file persistence, and a
deterministic layer that owns state, grading and progression. The first release does
not need desktop packaging, multi-user hosting, or a database.

The visual reference is LearnHarness: a collapsible session sidebar and a reading-first
main column, with dark charcoal surfaces, serif titles, monospace chrome and restrained
status colours. We will implement that language originally, reusing selected LearnHarness
code where it saves meaningful time and the AGPL obligations are acceptable.

## Decision

Use:

- **Next.js (App Router) + React + TypeScript** as one local application;
- **Tailwind CSS v4** with project-owned design tokens;
- **Radix primitives** (MIT) for accessible dialogs, menus, tabs and popovers where useful;
- **Node route handlers/server modules** for model calls, file access and verification;
- **Zod** for runtime contracts and schema validation;
- **Vitest** for unit/integration tests and **Playwright** for browser and artifact tests;
- **npm** as the package manager;
- **plain local files** under a configurable data directory, default `./data/`;
- **one server owner per data directory**, with serialized writes.

Do not introduce a database, Electron shell, multi-tenant auth or background job service in
R1. Background work is an in-process job registry with persisted state.

## Consequences

- The app runs with `npm run dev` and is reachable only on localhost by default.
- The browser never receives provider secrets or unrestricted filesystem access.
- The host can be tested without a live model by injecting recorded fixtures at the module
  boundary. This is an internal test seam, not a user-facing demo mode.
- A future desktop wrapper or hosted version remains possible, but is not assumed.
- Copying AGPL code from LearnHarness makes the application subject to AGPL-3.0; see ADR 0003.
