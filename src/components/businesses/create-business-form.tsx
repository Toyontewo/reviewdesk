"use client";

import { useActionState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialActionState } from "@/lib/action-state";
import { createBusiness } from "@/server/actions/businesses";

export function CreateBusinessForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(createBusiness, initialActionState);

  return (
    <form action={action} className="grid gap-3" noValidate>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
        <FormField
          name="name"
          label="Business name"
          placeholder="Corner Bakery, Main St"
          required
          maxLength={80}
          key={state.success /* clear after success */}
          defaultValue={state.success ? "" : state.values?.name}
          errors={state.fieldErrors?.name}
        />
        <SubmitButton pending={pending} className="sm:mt-6">
          Add business
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
