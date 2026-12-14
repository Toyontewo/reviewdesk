"use client";

import { useActionState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialActionState } from "@/lib/action-state";
import { createWorkspace } from "@/server/actions/workspaces";

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspace, initialActionState);

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormAlert state={state} />
      <FormField
        name="name"
        label="Workspace name"
        placeholder="Acme Hospitality"
        autoComplete="organization"
        required
        maxLength={60}
        autoFocus
        hint="Usually your company name. You can add multiple businesses inside it."
        defaultValue={state.values?.name}
        errors={state.fieldErrors?.name}
      />
      <SubmitButton pending={pending} className="w-full">
        Create workspace
      </SubmitButton>
    </form>
  );
}
