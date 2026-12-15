"use client";

import { useActionState, type ComponentProps } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import type { Button } from "@/components/ui/button";
import { initialActionState } from "@/lib/action-state";
import { signInAsDemo } from "@/server/actions/auth";

type Props = Pick<ComponentProps<typeof Button>, "className" | "size" | "variant"> & { label?: string };

export function DemoButton({ className, size, variant = "secondary", label = "Try the demo" }: Props) {
  const [state, action, pending] = useActionState(signInAsDemo, initialActionState);

  return (
    <form action={action} className="grid gap-2">
      <FormAlert state={state} />
      <SubmitButton pending={pending} variant={variant} size={size} className={className}>
        {label}
      </SubmitButton>
    </form>
  );
}
