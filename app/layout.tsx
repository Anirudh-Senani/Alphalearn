import type { Metadata } from "next";

import { AppChrome } from "@/components/shell/app-chrome";
import { getDataDir, getSessionStore } from "@/lib/server/store";

import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "AlphaLearn",
  description: "A local-first, evidence-calibrated learning harness.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const sessions = await getSessionStore().listSessions();

  return (
    <html lang="en" className="dark">
      <body>
        <AppChrome
          dataDir={getDataDir()}
          sessions={sessions.map((session) => ({
            id: session.id,
            title: session.title,
            phase: session.phase,
            status: session.status,
            updatedAt: session.updatedAt,
          }))}
        >
          {children}
        </AppChrome>
      </body>
    </html>
  );
}
