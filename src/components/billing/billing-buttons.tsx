"use client";

import { useActionState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialActionState } from "@/lib/action-state";
import { openPortal, startCheckout } from "@/server/actions/billing";

export function UpgradeButton({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(startCheckout, initialActionState);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <SubmitButton pending={pending} className="w-full">
        Upgrade to Pro
      </SubmitButton>
      {state.error && <FormAlert state={state} />}
    </form>
  );
}

export function ManageBillingButton({ workspaceId, label = "Manage billing" }: { workspaceId: string; label?: string }) {
  const [state, action, pending] = useActionState(openPortal, initialActionState);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <SubmitButton pending={pending} variant="outline" className="w-full">
        {label}
      </SubmitButton>
      {state.error && <FormAlert state={state} />}
    </form>
  );
}
