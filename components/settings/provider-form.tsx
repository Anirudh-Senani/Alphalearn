"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import { clearKeyAction, providerAction, type ProviderFormState } from "@/app/settings/actions";
import type { Settings } from "@/lib/settings/schema";

const initialState: ProviderFormState = { status: "idle" };

interface FormValues {
  baseUrl: string;
  authoringModel: string;
  visionModel: string;
  perSessionUsd: string;
  dailyUsd: string;
  monthlyUsd: string;
  inputPricePerMillion: string;
  outputPricePerMillion: string;
}

function initialValues(settings: Settings): FormValues {
  const number = (value: number | undefined) => (value === undefined ? "" : String(value));
  return {
    baseUrl: settings.provider.baseUrl,
    authoringModel: settings.provider.authoringModel,
    visionModel: settings.provider.visionModel,
    perSessionUsd: number(settings.budgets.perSessionUsd),
    dailyUsd: number(settings.budgets.dailyUsd),
    monthlyUsd: number(settings.budgets.monthlyUsd),
    inputPricePerMillion: number(settings.budgets.inputPricePerMillion),
    outputPricePerMillion: number(settings.budgets.outputPricePerMillion),
  };
}

export function ProviderForm({
  settings,
  maskedKey,
  hasKey,
  backend,
}: {
  settings: Settings;
  maskedKey: string | null;
  hasKey: boolean;
  backend: "macos-keychain" | "file";
}) {
  const [state, formAction] = useActionState(providerAction, initialState);
  // Controlled inputs survive React's automatic form reset after an action.
  const [values, setValues] = useState<FormValues>(() => initialValues(settings));
  const [apiKey, setApiKey] = useState("");
  const errors = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.status === "saved") setApiKey("");
  }, [state.status]);

  const update = (field: keyof FormValues) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  return (
    <div className="mt-4">
      <form action={formAction} className="quiet-panel p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Base URL" htmlFor="baseUrl" error={errors.baseUrl} wide>
            <input
              id="baseUrl"
              name="baseUrl"
              type="url"
              value={values.baseUrl}
              onChange={update("baseUrl")}
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field label="Authoring model" htmlFor="authoringModel" error={errors.authoringModel}>
            <input
              id="authoringModel"
              name="authoringModel"
              value={values.authoringModel}
              onChange={update("authoringModel")}
              placeholder="model id"
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field label="Vision model (optional)" htmlFor="visionModel" error={errors.visionModel}>
            <input
              id="visionModel"
              name="visionModel"
              value={values.visionModel}
              onChange={update("visionModel")}
              placeholder="screenshot reviewer"
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field
            label="API key"
            htmlFor="apiKey"
            hint={
              hasKey
                ? `Stored: ${maskedKey}. Leave blank to keep it.`
                : "Stored server-side. Never written to session files."
            }
            wide
          >
            <input
              id="apiKey"
              name="apiKey"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder={hasKey ? "••••••••" : "paste key"}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="mt-6 border-t border-border pt-5">
          <h3 className="mono-label">Budgets (USD, optional)</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
            Unlimited by default. At 80% AlphaLearn warns; at 100% it pauses model work until you
            override.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <NumberField name="perSessionUsd" label="Per session" value={values.perSessionUsd} onChange={update("perSessionUsd")} error={errors.perSessionUsd} />
            <NumberField name="dailyUsd" label="Per day" value={values.dailyUsd} onChange={update("dailyUsd")} error={errors.dailyUsd} />
            <NumberField name="monthlyUsd" label="Per month" value={values.monthlyUsd} onChange={update("monthlyUsd")} error={errors.monthlyUsd} />
            <NumberField name="inputPricePerMillion" label="Input $ / M tokens" value={values.inputPricePerMillion} onChange={update("inputPricePerMillion")} error={errors.inputPricePerMillion} />
            <NumberField name="outputPricePerMillion" label="Output $ / M tokens" value={values.outputPricePerMillion} onChange={update("outputPricePerMillion")} error={errors.outputPricePerMillion} />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-ink-faint">
            Key storage: {backend === "macos-keychain" ? "macOS Keychain" : "restricted local file"}
          </p>
          <div className="flex gap-2">
            <SubmitButton intent="test" label="Test connection" variant="secondary" />
            <SubmitButton intent="save" label="Save" variant="primary" />
          </div>
        </div>

        <div aria-live="polite" className="mt-4 space-y-2">
          {state.status === "saved" && state.message ? (
            <p className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success">
              {state.message}
            </p>
          ) : null}
          {state.status === "error" && state.message ? (
            <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
              {state.message}
            </p>
          ) : null}
          {state.test ? (
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                state.test.ok
                  ? "border-success/40 bg-success/10 text-success"
                  : "border-danger/40 bg-danger/10 text-danger"
              }`}
            >
              <p>{state.test.message}</p>
              {state.test.model ? (
                <p className="mt-1 text-ink-muted">Model replied as {state.test.model}.</p>
              ) : null}
              {state.detail ? (
                <p className="mt-1 break-words text-ink-muted">{state.detail}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </form>

      {hasKey ? (
        <form action={clearKeyAction} className="mt-3">
          <button
            type="submit"
            className="rounded-md border border-border px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
          >
            Remove stored key
          </button>
        </form>
      ) : null}
    </div>
  );
}

const inputClass =
  "mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-ink placeholder:text-ink-faint/70";

function Field({
  label,
  htmlFor,
  hint,
  error,
  wide,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={htmlFor} className="mono-label">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs leading-relaxed text-ink-faint">{hint}</p> : null}
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
    </div>
  );
}

function NumberField({
  name,
  label,
  value,
  onChange,
  error,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="mono-label">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={value}
        onChange={onChange}
        placeholder="unlimited"
        className={inputClass}
      />
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
    </div>
  );
}

function SubmitButton({
  intent,
  label,
  variant,
}: {
  intent: "save" | "test";
  label: string;
  variant: "primary" | "secondary";
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className={
        variant === "primary"
          ? "rounded-md border border-accent/50 bg-accent/15 px-3.5 py-2 text-sm text-accent hover:bg-accent/25 disabled:opacity-60"
          : "rounded-md border border-border px-3.5 py-2 text-sm text-ink-muted hover:text-ink disabled:opacity-60"
      }
    >
      {pending ? "Working…" : label}
    </button>
  );
}
