"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { PHASE_LABELS, phaseProgress } from "@/lib/domain/phases";
import type { SessionPhase } from "@/lib/domain/schemas";
import { sessionStatusLabel } from "@/lib/format/session";

export interface SessionSummary {
  id: string;
  title: string;
  phase: SessionPhase;
  status: "active" | "complete" | "abandoned";
  updatedAt: string;
}

interface AppChromeProps {
  sessions: SessionSummary[];
  dataDir: string;
  children: ReactNode;
}

const STORAGE_KEY = "alphalearn.sidebar.collapsed";

export function AppChrome({ sessions, dataDir, children }: AppChromeProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "1");
    // Signals to end-to-end tests that client handlers are attached. Without
    // this, a click can land before hydration and submit the form natively.
    document.documentElement.dataset.hydrated = "true";
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (target?.isContentEditable) return;
      event.preventDefault();
      updateCollapsed(!collapsed);
    }
    function updateCollapsed(next: boolean) {
      setCollapsed(next);
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapsed]);

  const { active, finished } = useMemo(
    () => ({
      active: sessions.filter((session) => session.status === "active"),
      finished: sessions.filter((session) => session.status !== "active").slice(0, 6),
    }),
    [sessions],
  );

  return (
    <div className="flex min-h-screen">
      <aside
        aria-label="Workspace"
        data-collapsed={collapsed}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface/55 backdrop-blur-sm md:flex ${
          collapsed ? "w-16" : "w-72"
        } transition-[width] duration-300 [transition-timing-function:var(--ease-in-out)]`}
      >
        <SidebarContent
          collapsed={collapsed}
          active={active}
          finished={finished}
          pathname={pathname}
          dataDir={dataDir}
          onToggle={() => {
            const next = !collapsed;
            setCollapsed(next);
            window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
          }}
        />
      </aside>

      <div
        aria-hidden={!mobileOpen}
        className={`fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] md:hidden ${
          mobileOpen ? "" : "pointer-events-none opacity-0"
        } transition-opacity duration-200`}
        onClick={() => setMobileOpen(false)}
      />

      <aside
        aria-label="Workspace"
        aria-hidden={!mobileOpen}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-border bg-surface shadow-2xl md:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } transition-transform duration-300 [transition-timing-function:var(--ease-out-expo)]`}
      >
        <SidebarContent
          collapsed={false}
          active={active}
          finished={finished}
          pathname={pathname}
          dataDir={dataDir}
          onToggle={() => setMobileOpen(false)}
          toggleLabel="Close navigation"
          mobile
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/80 px-4 py-3 backdrop-blur-xl md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
            aria-label="Open navigation"
          >
            <MenuIcon />
          </button>
          <span className="serif-title text-lg">AlphaLearn</span>
          <span className="mono-label ml-auto">Local</span>
        </header>
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  collapsed,
  active,
  finished,
  pathname,
  dataDir,
  onToggle,
  toggleLabel,
  mobile = false,
}: {
  collapsed: boolean;
  active: SessionSummary[];
  finished: SessionSummary[];
  pathname: string;
  dataDir: string;
  onToggle: () => void;
  toggleLabel?: string;
  mobile?: boolean;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-2 px-4 pb-4 pt-5">
        <Link href="/" className="group min-w-0">
          {collapsed ? (
            <span className="serif-title flex h-8 w-8 items-center justify-center rounded-lg border border-accent/35 bg-accent/10 text-lg leading-none text-accent">
              A
            </span>
          ) : (
            <>
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="h-2 w-2 rounded-full bg-accent shadow-[0_0_12px_rgba(215,181,109,0.55)]" />
                <span className="serif-title block text-[1.35rem] leading-none">AlphaLearn</span>
              </span>
              <span className="mono-label mt-2 block pl-[1.125rem] text-[0.625rem]">
                Evidence-first harness
              </span>
            </>
          )}
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-label={toggleLabel ?? (collapsed ? "Expand sidebar" : "Collapse sidebar")}
          aria-expanded={!collapsed}
          className={`mt-1 rounded-lg border border-transparent p-1.5 text-ink-faint transition-colors hover:border-border hover:bg-surface-strong/60 hover:text-ink ${
            mobile ? "" : "hidden md:block"
          }`}
        >
          <ChevronIcon collapsed={mobile ? false : collapsed} />
        </button>
      </div>

      <nav aria-label="Primary" className="space-y-1 px-2">
        <NavLink
          href="/"
          active={pathname === "/"}
          collapsed={collapsed}
          label="Home"
          icon={<HomeIcon />}
        />
        <NavLink
          href="/#start"
          active={false}
          collapsed={collapsed}
          label="New topic"
          icon={<PlusIcon />}
        />
        <NavLink
          href="/memory"
          active={pathname === "/memory"}
          collapsed={collapsed}
          label="Memory"
          icon={<MemoryIcon />}
        />
        <NavLink
          href="/settings"
          active={pathname === "/settings"}
          collapsed={collapsed}
          label="Settings"
          icon={<GearIcon />}
        />
      </nav>

      <div className="mt-6 flex-1 overflow-y-auto px-2 pb-4">
        {collapsed ? null : (
          <div className="flex items-baseline justify-between px-2">
            <h2 className="mono-label">Sessions</h2>
            <span className="text-[0.6875rem] text-ink-faint">{active.length} open</span>
          </div>
        )}

        <ul className="mt-2 space-y-1">
          {active.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              active={pathname === `/sessions/${session.id}`}
              collapsed={collapsed}
            />
          ))}
          {active.length === 0 && !collapsed ? (
            <li className="px-2 py-2 text-xs leading-relaxed text-ink-faint">
              No open session. Start one with a topic.
            </li>
          ) : null}
        </ul>

        {finished.length > 0 ? (
          <div className="mt-5">
            {collapsed ? (
              <div className="mx-2 border-t border-border pt-3" />
            ) : (
              <h2 className="mono-label px-2">Recent</h2>
            )}
            <ul className="mt-2 space-y-1">
              {finished.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  active={pathname === `/sessions/${session.id}`}
                  collapsed={collapsed}
                />
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {collapsed ? null : (
        <div className="border-t border-border px-4 py-3">
          <p className="mono-label">Data</p>
          <p className="mt-1 truncate font-mono text-[0.6875rem] text-ink-faint" title={dataDir}>
            {dataDir}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[0.6875rem] text-ink-faint">
            Press{" "}
            <kbd className="rounded border border-border bg-background/60 px-1 font-mono text-[0.625rem] text-ink-muted">
              [
            </kbd>{" "}
            to collapse
          </p>
        </div>
      )}
    </>
  );
}

function NavLink({
  href,
  active,
  collapsed,
  label,
  icon,
}: {
  href: string;
  active: boolean;
  collapsed: boolean;
  label: string;
  icon: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors duration-200 ${
        active
          ? "bg-surface-strong/85 text-ink"
          : "text-ink-muted hover:bg-surface-strong/50 hover:text-ink"
      } ${collapsed ? "justify-center" : ""}`}
    >
      {active ? (
        <span
          aria-hidden
          className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-accent"
        />
      ) : null}
      <span className={active ? "text-accent" : "text-ink-faint"} aria-hidden>
        {icon}
      </span>
      {collapsed ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </Link>
  );
}

function SessionRow({
  session,
  active,
  collapsed,
}: {
  session: SessionSummary;
  active: boolean;
  collapsed: boolean;
}) {
  return (
    <li>
      <Link
        href={`/sessions/${session.id}`}
        aria-current={active ? "page" : undefined}
        title={collapsed ? session.title : undefined}
        className={`relative block rounded-lg py-2 transition-colors duration-200 ${
          collapsed ? "px-0 text-center" : "px-2.5"
        } ${active ? "bg-surface-strong/85" : "hover:bg-surface-strong/50"}`}
      >
        {collapsed ? (
          <>
            <span aria-hidden className="mono-label text-[0.625rem] text-ink-muted">
              {session.title.slice(0, 2).toUpperCase()}
            </span>
            <span className="sr-only">{session.title}</span>
          </>
        ) : (
          <>
            <span className="block truncate text-sm text-ink">{session.title}</span>
            <span className="mt-0.5 block text-[0.6875rem] text-ink-faint">
              {sessionStatusLabel(session)}
            </span>
            <span className="mt-1.5 block h-px w-full bg-border" aria-hidden>
              <span
                className="block h-px bg-accent/80 transition-[width] duration-500 [transition-timing-function:var(--ease-out-expo)]"
                style={{ width: `${session.status === "complete" ? 100 : phaseProgress(session.phase)}%` }}
              />
            </span>
          </>
        )}
      </Link>
    </li>
  );
}

function HomeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2.5 7 8 2.5 13.5 7v6a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5Z" />
      <path d="M6.5 13.5V9.5h3v4" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}

function MemoryIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <ellipse cx="8" cy="3.6" rx="4.6" ry="1.8" />
      <path d="M3.4 3.6v4.2c0 1 2.06 1.8 4.6 1.8s4.6-.8 4.6-1.8V3.6" />
      <path d="M3.4 7.8v4.2c0 1 2.06 1.8 4.6 1.8s4.6-.8 4.6-1.8V7.8" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.7M8 12.5v1.7M2.3 8H4M12 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
    </svg>
  );
}

function ChevronIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      className={collapsed ? "rotate-180" : ""}
    >
      <path d="M9.5 3.5 5 8l4.5 4.5" />
    </svg>
  );
}
