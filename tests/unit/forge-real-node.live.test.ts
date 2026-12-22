import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { deriveGameInsight } from "@/lib/artifact/insight";
import { verifyArtifact } from "@/lib/artifact/verify";
import { loadNodeArtifact, forgeNodeGame, forgeNodeExplain } from "@/lib/server/artifact";
import { verifyGame } from "@/lib/artifact/verify-game";
import { getDataDir, getSessionStore } from "@/lib/server/store";

const live = process.env.ALPHALEARN_LIVE_PROVIDER === "1";
const sessionId = process.env.ALPHALEARN_REAL_GAME_SESSION;
const nodeId = process.env.ALPHALEARN_REAL_GAME_NODE;
const evidenceDir =
  process.env.ALPHALEARN_EVIDENCE_DIR ??
  path.join(process.cwd(), ".tmp-real-game-evidence");

describe.runIf(live && sessionId && nodeId)("real node live game generation", () => {
  it(
    "forges a verified game for the saved lesson node and captures screenshots",
    async () => {
      const loaded = await forgeNodeGame(sessionId!, nodeId!, { regenerate: true });
      const outcome = loaded.outcome;
      if (outcome.kind !== "game") throw new Error("Expected a game outcome.");
      console.log("game outcome:", outcome.status, outcome.key);
      if (outcome.status !== "verified") {
        console.log("game failures:", JSON.stringify(outcome.failure, null, 2));
        console.log("game attempts:", JSON.stringify(outcome.attempts, null, 2));
      }
      expect(outcome.status).toBe("verified");
      expect(outcome.module).not.toBeNull();
      expect(outcome.html).not.toBeNull();

      const module = outcome.module!;
      console.log("copy:", module.copy);
      console.log("knowledge:", module.knowledge);
      console.log("policies:", module.policies);
      console.log(
        "stored:",
        path.join(getDataDir(), "artifacts", outcome.key),
      );

      const store = getSessionStore();
      const events = await store.readEvents(sessionId!);
      const recorded = events.filter(
        (event) =>
          ((event.type === "artifact.forged" && event.payload.key === outcome.key) ||
            (event.type === "game.failed" && event.payload.key === outcome.key)),
      );
      console.log("session events:", recorded.map((event) => event.type));

      const verification = await verifyGame({
        html: outcome.html!,
        module,
        blind: outcome.blind,
        screenshotDir: evidenceDir,
      });
      expect(verification.failures).toEqual([]);
      expect(verification.ok).toBe(true);
      console.log("verification:", {
        ok: verification.ok,
        runMs: verification.runMs,
        failures: verification.failures,
        warnings: verification.warnings,
        screenshots: verification.screenshots.map((shot) => shot.name),
      });
      console.log("replayed runs:", JSON.stringify(verification.runs, null, 2));

      if (verification.runs) {
        const informedInsight = deriveGameInsight({
          module,
          trace: verification.runs.informed.trace,
          outcome: verification.runs.informed.outcome,
          seed: 1,
          reference: verification.runs.informed.trace,
        });
        const misconceptionInsight = deriveGameInsight({
          module,
          trace: verification.runs.misconception.trace,
          outcome: verification.runs.misconception.outcome,
          seed: 1,
          reference: verification.runs.informed.trace,
        });
        console.log("informed insight:", informedInsight.kind, informedInsight.summary);
        console.log("misconception insight:", misconceptionInsight.kind, misconceptionInsight.summary);
      }

      await mkdir(evidenceDir, { recursive: true });
      await writeFile(
        path.join(evidenceDir, "evidence.json"),
        `${JSON.stringify(
          {
            sessionId,
            nodeId,
            key: outcome.key,
            status: outcome.status,
            copy: module.copy,
            knowledge: module.knowledge,
            policies: module.policies,
            verification: {
              ok: verification.ok,
              runMs: verification.runMs,
              failures: verification.failures,
              warnings: verification.warnings,
              runs: verification.runs,
            },
            events: recorded.map((event) => event.type),
          },
          null,
          2,
        )}\n`,
      );

      const reloaded = await loadNodeArtifact(sessionId!, nodeId!, "game");
      expect(reloaded?.outcome.key).toBe(outcome.key);
      expect(reloaded?.outcome.kind).toBe("game");
    },
    600_000,
  );

  it(
    "forges a verified explain instrument with the shared shell and captures screenshots",
    async () => {
      const loaded = await forgeNodeExplain(sessionId!, nodeId!, { regenerate: true });
      const outcome = loaded.outcome;
      if (outcome.kind !== "explain") throw new Error("Expected an explain outcome.");
      console.log("explain outcome:", outcome.status, outcome.key);
      if (outcome.status !== "verified") {
        console.log("explain failures:", JSON.stringify(outcome.failure, null, 2));
        console.log("explain attempts:", JSON.stringify(outcome.attempts, null, 2));
      }
      expect(outcome.status).toBe("verified");
      expect(outcome.module).not.toBeNull();
      expect(outcome.html).not.toBeNull();

      const module = outcome.module!;
      console.log("explain copy:", module.copy);
      console.log("explain readouts:", module.readouts);
      console.log("explain stored:", path.join(getDataDir(), "artifacts", outcome.key));

      const explainDir = path.join(evidenceDir, "explain");
      const verification = await verifyArtifact({
        html: outcome.html!,
        probes: outcome.brief.probes,
        module,
        screenshotDir: explainDir,
      });
      expect(verification.failures).toEqual([]);
      expect(verification.ok).toBe(true);
      console.log("explain verification:", {
        ok: verification.ok,
        runMs: verification.runMs,
        failures: verification.failures,
        warnings: verification.warnings,
        screenshots: verification.screenshots.map((shot) => shot.name),
      });

      await mkdir(explainDir, { recursive: true });
      await writeFile(
        path.join(explainDir, "evidence.json"),
        `${JSON.stringify(
          {
            sessionId,
            nodeId,
            key: outcome.key,
            status: outcome.status,
            brief: outcome.brief,
            copy: module.copy,
            readouts: module.readouts,
            verification: {
              ok: verification.ok,
              runMs: verification.runMs,
              failures: verification.failures,
              warnings: verification.warnings,
            },
          },
          null,
          2,
        )}\n`,
      );

      const reloaded = await loadNodeArtifact(sessionId!, nodeId!, "explain");
      expect(reloaded?.outcome.key).toBe(outcome.key);
      expect(reloaded?.outcome.kind).toBe("explain");
    },
    600_000,
  );
});
