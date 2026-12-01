"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/ui/field-styles";

export interface FormFieldProps {
  label?: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  rightLabel?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  required,
  hint,
  error,
  rightLabel,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {(label || rightLabel) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label
              htmlFor={htmlFor}
              className="block text-xs font-semibold tracking-wide text-gray-700 dark:text-gray-300"
            >
              {label}
              {required && (
                <span className="ml-0.5 text-red-500" aria-hidden="true">
                  *
                </span>
              )}
            </label>
          ) : (
            <span />
          )}
          {rightLabel}
        </div>
      )}

      {children}

      {error ? (
        <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{hint}</p>
      ) : null}
    </div>
  );
}
