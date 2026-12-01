"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/ui/field-styles";

export interface SwitchFieldProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function SwitchField({
  checked,
  onChange,
  label,
  description,
  icon,
  disabled = false,
  className,
}: SwitchFieldProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
        checked
          ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/60"
          : "bg-gray-50/80 dark:bg-gray-900/70 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600",
        disabled && "opacity-55 cursor-not-allowed",
        className
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {icon && (
          <span
            className={cn(
              "mt-0.5 shrink-0",
              checked ? "text-blue-600 dark:text-blue-400" : "text-gray-400"
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-100">
            {label}
          </div>
          {description && (
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              {description}
            </div>
          )}
        </div>
      </div>

      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150",
          checked ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"
        )}
      >
        <span
          className={cn(
            "inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform duration-150",
            checked ? "translate-x-4.5" : "translate-x-1"
          )}
        />
      </span>
    </button>
  );
}
