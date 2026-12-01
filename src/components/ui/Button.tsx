"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui/field-styles";

export type ButtonVariant =
  | "primary"
  | "emerald"
  | "indigo"
  | "secondary"
  | "outline"
  | "warning"
  | "warningOutline"
  | "danger"
  | "dangerOutline"
  | "ghost";

export type ButtonSize = "xs" | "sm" | "md";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-blue-600 hover:bg-blue-700 text-white shadow-xs shadow-blue-600/20",
  emerald:
    "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs shadow-emerald-600/20",
  indigo:
    "bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs shadow-indigo-600/20",
  secondary:
    "bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100",
  outline:
    "border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/70 text-gray-700 dark:text-gray-200",
  warning:
    "bg-amber-600 hover:bg-amber-700 text-white shadow-xs shadow-amber-600/20",
  warningOutline:
    "border border-amber-300 dark:border-amber-700/70 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-100/70 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300",
  danger:
    "bg-red-600 hover:bg-red-700 text-white shadow-xs shadow-red-600/20",
  dangerOutline:
    "border border-red-200 dark:border-red-800/60 bg-red-50/70 dark:bg-red-950/20 hover:bg-red-100/80 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400",
  ghost:
    "hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "px-2.5 py-1.5 text-xs rounded-lg gap-1.5",
  sm: "px-3 py-2 text-xs rounded-xl gap-1.5",
  md: "px-4 py-2.5 text-sm rounded-xl gap-2",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  leftIcon,
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-semibold transition-all duration-150 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.99]",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && "w-full",
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={size === "xs" ? 12 : 14} className="animate-spin shrink-0" />
      ) : (
        leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>
      )}
      {children}
    </button>
  );
}
