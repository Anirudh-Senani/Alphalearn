# Episteme — Adaptive Learning & Cognitive Calibration Workspace

Episteme is a 10-step adaptive learning tool that diagnoses what you actually understand versus what you guessed or memorized, generates schema-driven exercises stored in local files and rendered on the fly, supports multi-language code & conceptual drills, verifies its assumptions directly with you, and builds a persistent file-based memory of both your subject mastery and your meta-level learning habits across every session.

## User Review & Critical Decisions

> [!IMPORTANT]
> This revised plan incorporates your feedback on file-based quiz storage, dynamic on-the-go UI rendering, BYOK provider configurability, stack leanness, and multi-language code exercises. Please review and approve to proceed, or request further changes.

- **Revised — File-Based Storage for Quizzes + Dynamic On-the-Go UI**: Both long-term memory *and* every quiz, exercise payload, boilerplate project, user response, and causal inference trace are persisted as clean JSON/Markdown files per session. The frontend acts as a declarative, schema-driven renderer that composes the exact interactive UI needed on the fly from each stored exercise schema.
- **Revised — Configurable BYOK Provider Abstraction (Server-Side)**: All AI calls flow through a pluggable server-side provider adapter supporting Gemini (default via Secrets / environment), OpenAI, Anthropic, and OpenAI-compatible endpoints (including local models like Ollama or OpenRouter). Keys and provider selection live strictly in server-side environment configuration (`.env` / Secrets) so no API keys are ever handled or exposed in the browser.
- **Revised — Lean Single-Runtime Stack (TypeScript + File Store)**: Keeps dependencies minimal with a single Node.js/TypeScript runtime and zero external database servers—far lighter and simpler to run across devices than coordinating separate Rust, Python, and frontend runtimes, while running natively in this web workspace.
- **Revised — Multi-Language Code Completion & Boilerplate Projects**: Supports any language (JavaScript, TypeScript, Python, Rust, Go, C++, Java, SQL, etc.). JavaScript/TypeScript exercises run live in an isolated browser sandbox against real unit tests plus AI semantic review; all other languages use structured multi-file/function boilerplates with automated AI test-case dry-run tracing and semantic code review—no local compilers required.
- **Confirmed — Clean Academic Minimal (Swiss Grid) & Adaptive 3–5 Module Path**: High-contrast archival Swiss grid workspace with 3 to 5 targeted modules per topic before the Final Synthesis Quiz.

---

## 1. Overview & Core Concept

- **What It Does**: Guides learners through a closed-loop mastery cycle for any topic or concept:
  1. **Topic Intake**: Accept any subject, concept, or follow-up branch, grounded in your existing file-based knowledge history.
  2. **Depth & Breadth Gauge**: Deliver a focused diagnostic quiz mixing multiple-choice and written responses with hidden prerequisite-to-extension dependency links, saved directly into the session's quiz file store.
  3. **Cognitive Profiling**: Map your current mastery across depth (fundamentals → mechanics → transfer) and breadth (adjacent sub-concepts), pinpointing strengths and blind spots.
  4. **Targeted Path Generation (3–5 Modules) & Schema-Driven UI**: Build an adaptive sequence of declarative exercise definitions stored as files and rendered dynamically on the fly—selecting the highest-leverage modality for each gap:
     - **Code Completion** (any programming language, with missing logic slots)
     - **Boilerplate Project Implementation** (multi-function or mini-module implementation from starter files)
     - **Multiple-Choice Questions (MCQs)** (conceptual traps & transfer probes)
     - **Written Answers** (explain-in-your-own-words mental-model checks)
     - **Concept Matching** (interactive pair-binding board)
     - **Math Solving** (symbolic/numeric derivation with structured equation display)
     - **Gamified Intuition Drills** (Sequence Ordering, Predict-the-Output, or Spot-the-Flaw scenarios composed from declarative schemas)
  5. **Immediate Reveal & Causal Inference**: Grade answers immediately and run dependency-aware inference to distinguish **Verified Mastery**, **Probable Wild Guess / Rote Memorization** (missed prerequisite, right higher-order item), and **Intuition Extension Gap** (mastered prerequisite, missed transfer/extension item).
  6. **Plain-Language Assumption**: State clearly—without jargon—what the results imply about your mental model, enriched by cross-session patterns from your meta-learning memory files.
  7. **Calibration & Critique**: Ask directly whether the assumption is **Right**, **Partially Right**, or **Wrong**, and invite you to explain the true root of any error.
  8. **Path & Memory Adaptation**: Dynamically revise upcoming module files (reordering, injecting foundational bridges, or switching challenge formats) and record how you responded to the challenge in your persistent memory files.
  9. **Final Mastery Quiz**: Once the path is cleared, administer a capstone synthesis assessment testing prerequisite stability and transfer intuition.
  10. **Explore Further (Breadth & Depth)**: Present structured **Go Deeper** and **Branch Wider** pathways that launch immediately into new connected sessions.
- **Target Audience / Persona**: Self-directed learners, engineers, students, and researchers who want rigorous, honest diagnostics of their mental models, portable file-based memory, and zero heavy setup across devices.
- **Key Value**: Separates true internalized intuition from lucky guesses or memorization while compounding transparent, file-backed meta-cognitive insights across every topic and programming language you study.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Zero-State & Session Launch (Step 1)**:
   - Opens to a clean Swiss-grid intake canvas with a focused topic input, optional goal/context field, and concise recent-session continuity cues pulled from your file memory.
   - Submitting a topic initializes the session's file directory and transitions smoothly into the 10-step loop rail along the top of the workspace.
2. **Schema-Driven Adaptive Workspace (Steps 2–10)**:
   - Every quiz and exercise is loaded from its stored JSON definition and rendered dynamically by a modular **Exercise Renderer Registry** so the UI adapts naturally to each step and exercise modality:
     - **Step 2 (Gauge)**: Clean split canvas with question progress index on the left and focused MCQ / written response surfaces on the right.
     - **Step 3 (Profile)**: Two-column analytical sheet displaying a Depth × Breadth mastery matrix, prerequisite readiness breakdown, and longitudinal grounding cues from past sessions.
     - **Step 4 (Learning Path & Multi-Language / Multi-Modal Drills)**: A 35% structured curriculum rail (3–5 numbered modules with format and language indicators) paired with a 65% dynamic exercise stage:
       - *Code / Boilerplate (JS & TS)*: Monospace editor with starter template, Run Tests button executing live in the isolated browser sandbox, live test-case pass/fail panel, console log output, and Submit for AI Review.
       - *Code / Boilerplate (Python, Rust, Go, C++, Java, SQL, etc.)*: Language-labeled multi-section monospace workspace with starter boilerplate, visible test specifications, and Submit for AI Step-by-Step Test Trace + Semantic Review.
       - *Matching / Math / Sequence Ordering / Predict-the-Output / MCQ / Written*: Purpose-built, distraction-free interactive controls generated directly from the stored exercise schema.
     - **Step 5 & 6 (Reveal, Causal Inference & Plain-Language Assumption)**: Immediate side-by-side grading paired with a visual Prerequisite → Extension causal map highlighting verified links, probable guesses, and extension gaps—leading directly into a plain-language Assumption Statement grounded in your meta-learning memory files.
     - **Step 7 & 8 (Verification & Dynamic Path Update)**: Direct three-way verdict control (`Accurate`, `Partially Right`, `Off the Mark`) with a focused explanation prompt when correcting the model; submitting updates the remaining module files on disk and shows a crisp diff of what changed and why.
     - **Step 9 & 10 (Final Quiz & Next Frontiers)**: Comprehensive capstone check followed by a structured two-column **Depth vs. Breadth** exploration map where clicking any branch seeds a new connected session.
3. **Session Archive & File Memory Inspector**:
   - Accessible anytime from the top bar without losing active progress: browse/resume past sessions, inspect both the long-term Markdown/JSON memory files *and* individual stored quiz files, add personal learning reflections to `meta-learning.md`, see the active server-configured provider/model readout (read-only, no key inputs), or export your entire file archive.

### Visual Identity & Theme

- **Aesthetic Direction**: Clean Academic Minimal anchored in International Typographic Style (Swiss Grid)—exposed 1px structural hairline rules, disciplined alignment, generous negative space, and zero ornamental clutter.
- **Color Palette & Mood (60-30-10 Budget)**:
  - `--background` (60%): Archival Off-White (`#FAFAF9`) canvas with pure white (`#FFFFFF`) primary workspace surfaces.
  - `--surface-muted` / `--border` (30%): Subtle stone surface (`#F4F4F5`), crisp hairline grid borders (`#E4E4E7`), primary ink (`#111827`), secondary graphite (`#52525B`).
  - `--primary` (10%): Swiss Cobalt Blue (`#1D4ED8`, hover `#1E40AF`) strictly reserved for primary CTAs, active step markers, and focused interactive states.
  - Semantic states (always dual-coded with explicit icons and labels, never hue alone): Emerald (`#047857`) for Verified Mastery, Amber (`#B45309`) for Probable Guess / Rote Memorization, Crimson (`#B91C1C`) for Extension Gap / Incorrect.
- **Typography & Hierarchy**:
  - *Display / Headings*: `Bricolage Grotesque` (weights 600–700, `text-wrap: balance`) for architectural section headers and step titles.
  - *Body Prose*: `DM Sans` (weights 400, 500, 15px–16px, line-height 1.6, 65–72ch measure) for calm, fatigue-free reading.
  - *Code, Math & File Previews*: `IBM Plex Mono` with `tabular-nums` for step numbers, test assertions, equations, code editors, and raw Markdown/JSON file previews.
- **Component Styling & Layout**:
  - Strict 3-zone top bar (`Episteme` wordmark — `Workspace`, `Sessions`, `Memory Files` links — `New Session` button).
  - Unboxed metadata separated by typographic `·` and `/` dividers (no static pill capsules, no thick left accent borders, no pulsing status dots).
  - Single-elevation surfaces bounded by clean 1px hairlines rather than nested cards-within-cards.
  - Responsive 1440px desktop-first Swiss grid that collapses cleanly on tablets and mobile.

### Interactive Feedback & Motion

- Fast, crisp state transitions ($\le 200\text{ms}$ settling curves) for step switches, answer reveals, and path diffs.
- Purposeful loading states describing the active cognitive step (e.g., "Analyzing prerequisite dependencies…", "Updating file memory…") with clear inline retry recovery on any API error.
- Live test execution output inside the JS/TS sandbox runner and structured test-trace feedback for other languages.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Why Lean Single-Runtime TypeScript Beats Rust + Python Here**
  - *Chosen Approach*: Keep a lean, unified TypeScript stack (React UI + lightweight Express backend + plain filesystem storage, zero database servers or extra runtimes).
  - *Why*: Combining Rust, Python, and a web frontend introduces three separate toolchains, build pipelines, and cross-process IPC overhead—making it heavier to install and maintain across devices. Because Episteme's workload is I/O-bound (LLM calls + small JSON/Markdown file reads/writes) rather than CPU-bound, TypeScript delivers clean end-to-end type safety across stored quiz schemas, causal graph logic, and dynamic UI rendering with minimal dependencies and single-command portability—while running natively in this environment.
  - *Alternatives Considered*: Rust + Python polyglot backend (higher setup complexity and multi-runtime friction without meaningful latency gains on LLM-bound loops).

- **Decision 2 — File-Based Quiz & Memory Storage with Schema-Driven On-the-Go UI**
  - *Chosen Approach*: Store both longitudinal memory (`learner-profile.md`, `meta-learning.md`, `concept-graph.json`) *and* per-session quiz artifacts (diagnostic quizzes, adaptive module specs, submissions, inferences, and revisions) as plain files on disk. The frontend dynamically composes the right interactive UI components on the fly from each exercise's declarative JSON schema.
  - *Why*: Decouples generated pedagogical content from hardcoded views, makes every quiz inspectable/resumable/exportable as a durable file, and allows future exercise formats to be added cleanly to the schema registry without rewriting session persistence.

- **Decision 3 — Configurable Server-Side BYOK Client Adapter**
  - *Chosen Approach*: Route all model requests through a single backend `LLMProvider` abstraction configured via environment variables (`.env` / Secrets): defaults seamlessly to Gemini (`gemini-4-hydrogen` via `@google/genai` and `GEMINI_API_KEY`), and supports switching to `openai`, `anthropic`, or any `openai-compatible` endpoint (e.g., Ollama, OpenRouter, LM Studio) via `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, and provider key env vars.
  - *Why*: Gives full BYOK and local-model portability when self-hosting on any device while keeping API keys strictly off the browser and fully aligned with secure server-side secret management.

- **Decision 4 — Hybrid Multi-Language Code Evaluation**
  - *Chosen Approach*: Support code completion and boilerplate projects in any language. Execute JavaScript and TypeScript live inside a locked-down browser sandbox against real unit test assertions before AI semantic review; evaluate Python, Rust, Go, C++, Java, SQL, and other languages via structured boilerplate workspaces paired with AI step-by-step test-case dry-run tracing and semantic logic review.
  - *Why*: Avoids shipping massive compiler toolchains or running untrusted code on the backend, preserving ultra-lean cross-device portability while giving authentic, language-native coding practice across any topic.

- **Decision 5 — Explicit Prerequisite Dependency Graph for Guess vs. Intuition Inference**
  - *Chosen Approach*: Tag every stored quiz item with `conceptId`, `tier` (`prerequisite` | `core` | `extension`), and `dependsOn` links, combining deterministic graph checks with LLM reasoning to classify **Verified Mastery**, **Probable Wild Guess / Memorization**, and **Intuition Extension Gap**.
  - *Why*: Produces transparent, reproducible inferences that learners can inspect and challenge in Steps 5–7.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                          BROWSER (React + Tailwind)                          │
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ Top Bar (Episteme  |  Workspace · Sessions · Memory Files  | New Sess) │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
│                                      │                                       │
│       ┌──────────────────────────────┼──────────────────────────────┐        │
│       ▼                              ▼                              ▼        │
│  ┌─────────────────────┐   ┌──────────────────────┐   ┌───────────────────┐  │
│  │ 10-Step Loop Stage  │   │   Session Archive    │   │   File Inspector  │  │
│  │  • Step Rail (1–10) │   │  • Past Sessions     │   │  • learner-profile│  │
│  │  • Dynamic Schema   │   │  • Resume / Delete   │   │  • meta-learning  │  │
│  │    UI Renderer:     │   │  • Stored Quiz JSON  │   │  • concept-graph  │  │
│  │    MCQ, Written,    │   └──────────────────────┘   │  • Annotate/Export│  │
│  │    Match, Math,     │                              └───────────────────┘  │
│  │    Sequence, Code,  │   ┌──────────────────────────────────────────────┐  │
│  │    Boilerplate      │◄──┤ Isolated Browser JS/TS Sandbox               │  │
│  │  • Causal Map &     │   │ (Null-Origin Worker/Frame + Timeout + Tests) │  │
│  │    Assumption Check │   └──────────────────────────────────────────────┘  │
│  └──────────┬──────────┘                                                     │
└─────────────┼────────────────────────────────────────────────────────────────┘
              │ HTTP JSON (/api/*)
              ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                       EXPRESS SERVER (Node / TypeScript)                     │
│                                                                              │
│  ┌───────────────────────────────────┐   ┌────────────────────────────────┐  │
│  │     Adaptive Learning Engine      │   │     File-Based Storage Root    │  │
│  │  • Diagnostic & Profile Engine    │◄─►│  • memory/learner-profile.md   │  │
│  │  • Schema-Driven Quiz Generator   │   │  • memory/meta-learning.md     │  │
│  │  • Causal Inference & Assumption  │   │  • memory/concept-graph.json   │  │
│  │  • Path Re-Planner & Final Exam   │   │  • sessions/<id>/session.json  │  │
│  │  • Multi-Lang Code Trace & Review │   │  • sessions/<id>/quizzes/*.json│  │
│  └─────────────────┬─────────────────┘   │  (Strict path confinement)     │  │
│                    │                     └────────────────────────────────┘  │
│                    ▼                                                         │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │            Pluggable BYOK LLM Provider Client (Server-Only)            │  │
│  │  • Default: Gemini (@google/genai · gemini-4-hydrogen)                 │  │
│  │  • Configurable via .env: OpenAI · Anthropic · OpenAI-Compatible/Local │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & File-Based State

- **Longitudinal Memory Files**:
  - `learner-profile.md`: Rolling human-readable synthesis of verified levels across all topics, foundational strengths, and persistent gaps.
  - `meta-learning.md`: Structured portrait of *how* the learner approaches new concepts, *challenge strategies* designed to disrupt passive habits and optimize absorption, and a chronological log of *how those challenges were met* (including assumption corrections).
  - `concept-graph.json`: Machine-readable index of topics, mastery scores, guess rates, intuition transfer rates, and assumption calibration accuracy.
- **Per-Session & Quiz Files**:
  - `session.json`: Session metadata, topic/goal, current step (1–10), cognitive profile, adaptive module list (3–5 modules), revision history, final evaluation, and depth/breadth exploration map.
  - `quizzes/diagnostic.json`, `quizzes/module-<n>.json`, `quizzes/final.json`: Complete declarative exercise schemas (prompts, language, starter boilerplate files, test cases, matching pairs, sequence items, prerequisite links) alongside user responses, sandbox/trace outputs, causal inferences, plain-language assumptions, and calibration verdicts.

### Interactive Component & State Mapping

- **Step 1 → 2 (Intake → Diagnostic)**: Validates topic input, creates the session directory and metadata file, reads long-term memory files, generates and writes `quizzes/diagnostic.json`, and dynamically renders the diagnostic UI.
- **Step 2 → 3 → 4 (Gauge → Profile → Path)**: Saves diagnostic responses, runs dependency-aware scoring, writes the Depth × Breadth cognitive profile, and creates 3–5 targeted module plans tailored to the topic's discipline (including language-appropriate coding drills when relevant).
- **Step 4 → 5 → 6 (Dynamic Exercise → Reveal & Causal Inference → Assumption)**:
  - Loads or generates the active module's quiz file and renders the exact interactive components on the fly (including live JS/TS browser sandbox execution or multi-language boilerplate editor).
  - Submitting persists answers, computes deterministic prerequisite/extension flags + AI semantic evaluation, and renders the Step 5 causal graph and Step 6 plain-language assumption grounded in `meta-learning.md`.
- **Step 7 → 8 (User Calibration → Path & Memory Update)**: Submitting `Accurate`, `Partially Right`, or `Off the Mark` (with correction context) re-plans remaining modules, records the challenge outcome, rewrites `learner-profile.md`, `meta-learning.md`, and `concept-graph.json` on disk, and advances smoothly to the next module or Step 9.
- **Step 9 → 10 (Final Quiz → Explore Further)**: Writes and grades `quizzes/final.json`, updates long-term mastery files, and renders **Go Deeper** and **Branch Wider** cards that launch new connected sessions.
- **Memory & Session Navigation**: Switching between Workspace, Sessions, and Memory Files preserves live state; inspecting or annotating memory files and exporting the archive immediately reflects the real on-disk files.

### Security & Reliability Safeguards

- **Server-Only BYOK Credentials**: All provider API keys (`GEMINI_API_KEY` or configured BYOK env vars) stay strictly in server-side environment variables and are never sent to or collected in the browser.
- **Strict File-Store Confinement**: All file reads and writes validate session IDs and file names against strict allowlists and enforce normalized path-prefix boundary checks within the storage root to prevent path traversal.
- **Sandboxed Code Execution & Safe Rendering**: Browser-executed JS/TS runs inside an isolated null-origin sandbox with hard timeouts and structured message passing; all rendered text, equations, and file previews use safe React bindings without raw HTML injection.
