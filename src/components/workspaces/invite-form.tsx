"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { initialActionState } from "@/lib/action-state";
import { createInvite } from "@/server/actions/workspaces";

export function InviteForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(createInvite, initialActionState);
  const [copied, setCopied] = useState(false);
  const inviteUrl = state.data?.inviteUrl;

  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start" noValidate>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <FormField
          name="email"
          label="Email address"
          type="email"
          placeholder="teammate@company.com"
          autoComplete="off"
          required
          key={inviteUrl /* clear the field after a successful invite */}
          defaultValue={inviteUrl ? "" : state.values?.email}
          errors={state.fieldErrors?.email}
        />
        <SubmitButton pending={pending} className="sm:mt-6">
          Create invite
        </SubmitButton>
      </form>

      <FormAlert state={state} />

      {inviteUrl && (
        <div className="flex gap-2">
          <Input readOnly value={inviteUrl} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
    </div>
  );
}
