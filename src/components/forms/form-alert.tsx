import { CircleAlert, CircleCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ActionState } from "@/lib/action-state";

export function FormAlert({ state }: { state: ActionState }) {
  if (state.error) {
    return (
      <Alert variant="destructive" aria-live="polite">
        <CircleAlert aria-hidden />
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  }
  if (state.success) {
    return (
      <Alert aria-live="polite">
        <CircleCheck aria-hidden />
        <AlertDescription>{state.success}</AlertDescription>
      </Alert>
    );
  }
  return null;
}
