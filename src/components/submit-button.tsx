"use client";

import { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button, Spinner } from "@/components/ui";

// Drop in anywhere a plain <Button type="submit"> was used inside a
// server-action form — shows a spinner and disables itself for as long as
// that submission is actually in flight (useFormStatus reads the nearest
// ancestor <form>'s own pending state), instead of sitting there looking
// inert while something slow like a Dropbox upload or an email send is
// happening. Falls back to looking exactly like the old plain Button the
// rest of the time, so swapping this in changes nothing about a fast save.
export function SubmitButton({
  children,
  variant = "primary",
  pendingText,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  // Only needed when the idle label doesn't read naturally with a spinner
  // in front of it (e.g. "Send renewal for signature" vs. just "Sending…").
  pendingText?: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending}>
      {pending ? (
        <span className="inline-flex items-center gap-1.5">
          <Spinner />
          {pendingText ?? children}
        </span>
      ) : (
        children
      )}
    </Button>
  );
}
