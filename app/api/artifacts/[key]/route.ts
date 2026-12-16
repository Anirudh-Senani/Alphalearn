import { readStoredArtifactHtml } from "@/lib/artifact/store";
import { getDataDir } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const CSP = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "media-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/**
 * Serve a forged artifact from local storage.
 *
 * The response forces an opaque origin even when opened directly, so artifact
 * code can never reach this app's pages, storage or actions.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  let html: string | null = null;
  try {
    html = await readStoredArtifactHtml(getDataDir(), key);
  } catch {
    html = null;
  }
  if (!html) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
