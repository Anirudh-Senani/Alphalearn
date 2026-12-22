# Third-party notices

AlphaLearn is licensed under **AGPL-3.0-only**. This file records third-party works whose
ideas or code are reused or adapted. See `docs/adr/0003-licensing-and-reuse.md` for provenance.

## Game-Anything

- **Source:** <https://github.com/HKUDS/Game-Anything>
- **Version inspected:** `main` at commit `96932d8d07b05f5d39b30f8ff19bf01bfbc27efb` (2026-12-21)
- **License:** MIT
- **Files referenced for the adapted contract:**
  - `LICENSE`
  - `games/*/game/ga-kernel.js` (seeded, deterministic browser kernel: `reset`, `state`,
    `status`, `legalActions`, `step`, `progress`, `actionTags`, `phase`)
  - `gamehub/policy.mjs` and `.github/verify-games.mjs` (policy replay and knowledge-tag
    verification pattern, `K<n>:follow` / `K<n>:violate`)
- **Nature of reuse:** conceptual adaptation only. No Game-Anything JavaScript, HTML, CSS,
  game assets, models or dataset files are copied into this repository. AlphaLearn's
  `lib/artifact/game-spec.ts`, `lib/artifact/game-shell.ts`, `lib/artifact/verify-game.ts`,
  `lib/artifact/game-audit.ts` and `lib/artifact/insight.ts` are original implementations of a
  narrower host-owned kernel, knowledge-tag policy replay and trace-derived insight contract.
  AlphaLearn does not reuse Game-Anything's generation pipeline, model weights, CDN code or
  game assets.

### MIT License

Copyright (c) 2026 Game-Anything contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
