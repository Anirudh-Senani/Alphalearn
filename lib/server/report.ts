import "server-only";

import { readFile } from "node:fs/promises";

import { buildReport, renderReportMarkdown, type ReportModel } from "@/lib/report/build";
import { atomicWrite } from "@/lib/store/files";
import { getSessionStore } from "@/lib/server/store";

export interface LoadedReport {
  report: ReportModel;
  markdown: string;
  /** Absolute path of the markdown copy on disk. */
  path: string;
}

/**
 * Build the report and keep a markdown copy beside the event log.
 *
 * The copy is derived, so it is rewritten only when its contents change. This
 * runs after the final review, when the profile has already absorbed the final
 * evidence.
 */
export async function loadReport(sessionId: string): Promise<LoadedReport | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const report = buildReport(session, events, new Date().toISOString());
  const markdown = renderReportMarkdown(report);
  const target = store.reportPath(sessionId);

  const existing = await readFile(target, "utf8").catch(() => null);
  if (existing !== markdown) await atomicWrite(target, markdown);

  return { report, markdown, path: target };
}
