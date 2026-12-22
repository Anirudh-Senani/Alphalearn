import { z } from "zod";

/**
 * The explain-instrument contract. The host owns the page, controls,
 * readout tiles and theme; the model supplies only copy, readout metadata,
 * a pure rules expression and a stage renderer, matching the game shell.
 */

export const EXPLAIN_HARNESS_GLOBAL = "__alphalearn";
export const EXPLAIN_HARNESS_METHODS = ["reset", "setParam", "step", "getState"] as const;

export const ExplainCopySchema = z.object({
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().min(1).max(280),
  /** Shown after the first adjustment or step, never before. */
  predictionResult: z.string().trim().min(1).max(300),
  relationTitle: z.string().trim().min(1).max(120),
  relationSteps: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  notice: z.string().trim().min(1).max(400),
});
export type ExplainCopy = z.infer<typeof ExplainCopySchema>;

export const ExplainReadoutSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
    .max(80),
  label: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(20).optional(),
});
export type ExplainReadout = z.infer<typeof ExplainReadoutSchema>;

export const ExplainModuleSchema = z.object({
  copy: ExplainCopySchema,
  readouts: z.array(ExplainReadoutSchema).min(1).max(4),
  /**
   * JS expression evaluating to:
   * { init(), setParam(state, name, value), step(state), getState(state),
   *   describe?(state) }.
   */
  rules: z.string().trim().min(120).max(18_000),
  /**
   * JS function expression render(stage, state, view) that redraws the stage.
   * view = { steps, parameters, lastAction }.
   */
  render: z.string().trim().min(120).max(18_000),
});
export type ExplainModule = z.infer<typeof ExplainModuleSchema>;
