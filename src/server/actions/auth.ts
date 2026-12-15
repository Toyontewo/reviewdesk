"use server";

import { redirect } from "next/navigation";
import { fieldErrorsFrom, type ActionState } from "@/lib/action-state";
import { siteUrl } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DEMO_EMAIL, isDemoEmail } from "@/server/demo/data";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  safeNext,
  signInSchema,
  signUpSchema,
} from "@/lib/validation/auth";

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Confirm your email first. Check your inbox for the link.", values };
    }
    // Same message for unknown email and wrong password, so attackers can't probe for accounts.
    return { error: "Invalid email or password.", values };
  }

  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  const values = {
    fullName: String(formData.get("fullName") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  // Carry ?next= through email confirmation, so invitees land back on their invite.
  const next = safeNext(formData.get("next"));
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: siteUrl(`/auth/callback?next=${encodeURIComponent(next)}`),
    },
  });

  if (error) {
    if (error.code === "weak_password") return { error: error.message, values };
    if (error.status === 429) return { error: "Too many attempts. Try again in a few minutes.", values };
    return { error: "Could not create your account. Please try again.", values };
  }

  // Supabase returns success for already-registered emails too (anti-enumeration),
  // so we always show the same "check your inbox" screen.
  redirect("/verify-email");
}

export async function signInWithGoogle(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: siteUrl(`/auth/callback?next=${encodeURIComponent(next)}`) },
  });

  if (error || !data.url) redirect("/auth/error?reason=oauth");
  redirect(data.url);
}

export async function requestPasswordReset(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  // The demo addresses aren't real inboxes; never send them mail. Same reply as always.
  if (isDemoEmail(parsed.data.email)) {
    return { success: "If an account exists for that email, a reset link is on its way." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: siteUrl("/auth/callback?next=/reset-password"),
  });

  if (error?.status === 429) {
    return { error: "Too many requests. Try again in a few minutes.", values };
  }

  // Never reveal whether the email exists.
  return { success: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data: current } = await supabase.auth.getUser();
  if (isDemoEmail(current.user?.email)) return { error: "The demo account's password can't be changed." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    if (error.code === "same_password") {
      return { error: "Choose a password different from your current one." };
    }
    return { error: "Your reset link may have expired. Request a new one." };
  }

  redirect("/app");
}

/**
 * One-click demo sign-in. No demo password exists anywhere: the server mints a single-use
 * magic-link token with the admin API (no email is sent) and redeems it right away, which
 * sets the normal session cookies. A visitor who changes the password can't lock others out.
 */
export async function signInAsDemo(): Promise<ActionState> {
  let tokenHash: string;
  try {
    const { data, error } = await createAdminClient().auth.admin.generateLink({
      type: "magiclink",
      email: DEMO_EMAIL,
    });
    if (error) throw error;
    tokenHash = data.properties.hashed_token;
  } catch (e) {
    console.error("[demo sign-in]", e);
    return { error: "The demo is unavailable right now. Try again in a minute." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (error) return { error: "The demo is unavailable right now. Try again in a minute." };

  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
