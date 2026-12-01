"use client";

import { forwardRef, useId, type TextareaHTMLAttributes } from "react";
import { FormField } from "@/components/ui/FormField";
import {
  cn,
  FIELD_BASE_SURFACE,
  FIELD_SIZE_CLASSES,
  FIELD_STATE_DEFAULT,
  FIELD_STATE_ERROR,
  type FieldSize,
} from "@/components/ui/field-styles";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  inputSize?: FieldSize;
  variant?: "default" | "code";
  containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(
    {
      id,
      label,
      hint,
      error,
      required,
      inputSize = "md",
      variant = "default",
      containerClassName,
      className,
      ...rest
    },
    ref
  ) {
    const generatedId = useId();
    const textareaId = id ?? generatedId;

    const control = (
      <textarea
        ref={ref}
        id={textareaId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={cn(
          FIELD_BASE_SURFACE,
          FIELD_SIZE_CLASSES[inputSize],
          "leading-relaxed resize-y min-h-[76px]",
          variant === "code"
            ? "bg-slate-950! hover:bg-slate-950! focus:bg-slate-950! text-emerald-300! font-mono border-slate-800 dark:border-slate-700 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/20"
            : error
            ? FIELD_STATE_ERROR
            : FIELD_STATE_DEFAULT,
          className
        )}
        {...rest}
      />
    );

    if (!label && !hint && !error) {
      return control;
    }

    return (
      <FormField
        label={label}
        htmlFor={textareaId}
        required={required}
        hint={hint}
        error={error}
        className={containerClassName}
      >
        {control}
      </FormField>
    );
  }
);
