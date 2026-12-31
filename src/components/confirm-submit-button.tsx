"use client";

import { Button, Spinner } from "@/components/ui";
import { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function ConfirmSubmitButton({
  children,
  confirmMessage,
  variant = "secondary",
}: {
  children: ReactNode;
  confirmMessage: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      disabled={pending}
      onClick={(e) => {
        if (!confirm(confirmMessage)) e.preventDefault();
      }}
    >
      {pending ? (
        <span className="inline-flex items-center gap-1.5">
          <Spinner />
          {children}
        </span>
      ) : (
        children
      )}
    </Button>
  );
}
