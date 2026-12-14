import type { z } from "zod";

/** Shape every form-backed Server Action returns to useActionState. */
export type ActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** Echo of submitted values so fields survive a failed submit. Never includes passwords. */
  values?: Record<string, string>;
  /** Extra non-sensitive result data for the UI (e.g. a freshly created invite link). */
  data?: Record<string, string>;
};

export const initialActionState: ActionState = {};

export function fieldErrorsFrom(error: z.ZodError): ActionState["fieldErrors"] {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
