"use client";

import { ReactNode, KeyboardEvent } from "react";

// Wrap a <form> (or the part of one with many text inputs) in this to stop
// the browser's default "Enter in a text field submits the form" — a real
// batch-entry screen has many single-line inputs in a row, and hitting
// Enter out of habit (expecting to move to the next field) submitted the
// whole form instead, confirmed against a real month-end rent entry where
// it marked every unit in the project paid at once, most of them never
// actually typed into.
export function NoEnterSubmit({ children }: { children: ReactNode }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
      e.preventDefault();
    }
  };
  return <div onKeyDown={onKeyDown}>{children}</div>;
}
