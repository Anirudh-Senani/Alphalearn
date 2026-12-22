import type { Metadata, Viewport } from "next";

import { AppChrome } from "@/components/shell/app-chrome";
import { MotionObserver } from "@/components/shell/motion-observer";
import { getDataDir, getSessionStore } from "@/lib/server/store";

import "katex/dist/katex.min.css";

import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "AlphaLearn",
  description: "A local-first, evidence-calibrated learning harness.",
};

export const viewport: Viewport = {
  themeColor: "#121117",
  colorScheme: "dark",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const sessions = await getSessionStore().listSessions();

  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&family=Inter:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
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
        <MotionObserver />
      </body>
    </html>
  );
}
