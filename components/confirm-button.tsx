"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** Submit button that asks for confirmation before a destructive action. */
export function ConfirmButton({ message, children, className = "btn-danger", pendingLabel = "Deleting…" }: {
  message: string; children: ReactNode; className?: string; pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

export function SubmitButton({ children, pendingLabel, className = "btn-primary", name, value }: {
  children: ReactNode; pendingLabel?: string; className?: string; name?: string; value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} name={name} value={value}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
