"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { FormField } from "@/components/ui/FormField";
import {
  cn,
  FIELD_BASE_SURFACE,
  FIELD_SIZE_CLASSES,
  FIELD_STATE_DEFAULT,
  FIELD_STATE_ERROR,
  type FieldSize,
} from "@/components/ui/field-styles";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  rightLabel?: ReactNode;
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
  inputSize?: FieldSize;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    hint,
    error,
    required,
    rightLabel,
    leftIcon,
    rightElement,
    inputSize = "md",
    containerClassName,
    className,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const control = (
    <div className={cn("relative flex items-center", !label && !hint && !error && containerClassName)}>
      {leftIcon && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 flex items-center">
          {leftIcon}
        </span>
      )}

      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={cn(
          FIELD_BASE_SURFACE,
          FIELD_SIZE_CLASSES[inputSize],
          error ? FIELD_STATE_ERROR : FIELD_STATE_DEFAULT,
          Boolean(leftIcon) && (inputSize === "xs" ? "pl-8" : "pl-9"),
          Boolean(rightElement) && (inputSize === "xs" ? "pr-8" : "pr-9"),
          className
        )}
        {...rest}
      />

      {rightElement && (
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center text-gray-400">
          {rightElement}
        </span>
      )}
    </div>
  );

  if (!label && !hint && !error && !rightLabel) {
    return control;
  }

  return (
    <FormField
      label={label}
      htmlFor={inputId}
      required={required}
      hint={hint}
      error={error}
      rightLabel={rightLabel}
      className={containerClassName}
    >
      {control}
    </FormField>
  );
});
