"use client";

import { ReactNode } from "react";
import { useFormStatus } from "react-dom";

// Same idea as SubmitButton, for the app's smaller inline text-link
// actions (Mark paid, Remove, Undo, Reset password, Deactivate) — these
// are deliberately styled as plain underlined text rather than the boxy
// Button component, so this keeps that lighter weight instead of turning
// every table row into a button, just dims and (optionally) relabels
// itself while its form's submission is actually in flight.
export function SubmitLink({
  children,
  pendingText,
  className = "text-sm text-neutral-600 underline",
}: {
  children: ReactNode;
  pendingText?: ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`disabled:cursor-default disabled:text-neutral-400 disabled:no-underline ${className}`}
    >
      {pending ? (pendingText ?? children) : children}
    </button>
  );
}
