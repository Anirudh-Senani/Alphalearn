export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-10 sm:px-10">
      <header className="flex items-center justify-between border-b border-border pb-5">
        <div className="flex items-baseline gap-3">
          <span className="mono-label">AlphaLearn</span>
          <span className="text-xs text-ink-faint">local learning harness</span>
        </div>
        <span className="mono-label">Foundation / 0.1</span>
      </header>

      <section className="flex flex-1 items-center py-16">
        <div className="max-w-2xl">
          <p className="mono-label mb-4">Phase zero</p>
          <h1 className="serif-title text-5xl leading-[1.02] text-ink sm:text-7xl">
            Learn from evidence,
            <br />
            not assumptions.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
            A learning loop that diagnoses what you can do, shows its working
            theory, and lets you correct it before deciding what comes next.
          </p>
          <div className="quiet-panel mt-10 max-w-lg p-5">
            <p className="mono-label">Foundation ready</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              The canonical loop, licensing decisions and portable skill are in
              place. The session store and shell are next.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
