"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { FormField } from "@/components/ui/FormField";
import {
  cn,
  FIELD_BASE_SURFACE,
  FIELD_SIZE_CLASSES,
  FIELD_STATE_DEFAULT,
  FIELD_STATE_ERROR,
  type FieldSize,
} from "@/components/ui/field-styles";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  icon?: ReactNode;
  badge?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  size?: FieldSize;
  searchable?: boolean;
  emptyText?: string;
  align?: "left" | "right";
  minMenuWidth?: number;
  className?: string;
  containerClassName?: string;
  id?: string;
  "aria-label"?: string;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "bottom" | "top";
}

export function Select<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select an option...",
  label,
  hint,
  error,
  required,
  disabled = false,
  size = "md",
  searchable,
  emptyText = "No matching options",
  align = "left",
  minMenuWidth,
  className,
  containerClassName,
  id,
  "aria-label": ariaLabel,
}: SelectProps<T>) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listboxId = `${triggerId}-listbox`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const showSearch = searchable ?? options.length >= 7;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.description?.toLowerCase().includes(q) ||
        opt.badge?.toLowerCase().includes(q)
    );
  }, [options, search]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const margin = 8;

    const width = Math.min(
      vw - margin * 2,
      Math.max(rect.width, minMenuWidth ?? rect.width)
    );

    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const preferBottom = spaceBelow >= 200 || spaceBelow >= spaceAbove;
    const maxHeight = Math.max(
      140,
      Math.min(280, preferBottom ? spaceBelow : spaceAbove)
    );

    let left = align === "right" ? rect.right - width : rect.left;
    left = Math.max(margin, Math.min(left, vw - width - margin));

    setCoords(
      preferBottom
        ? {
            placement: "bottom",
            top: rect.bottom + gap,
            left,
            width,
            maxHeight,
          }
        : {
            placement: "top",
            bottom: vh - rect.top + gap,
            left,
            width,
            maxHeight,
          }
    );
  }, [align, minMenuWidth]);

  useEffect(() => {
    if (!open) return;

    updatePosition();
    const initialIdx = filteredOptions.findIndex(
      (o) => o.value === value && !o.disabled
    );
    setActiveIndex(
      initialIdx >= 0
        ? initialIdx
        : filteredOptions.findIndex((o) => !o.disabled)
    );

    if (showSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
        setSearch("");
      }
    };

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
        triggerRef.current?.focus();
      }
    };

    const onViewportChange = () => updatePosition();

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, updatePosition, showSearch]);

  const handleSelect = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    setSearch("");
    triggerRef.current?.focus();
  };

  const moveHighlight = (delta: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < filteredOptions.length; i++) {
      next = (next + delta + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) {
        setActiveIndex(next);
        break;
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!open) {
      if (
        e.key === "Enter" ||
        e.key === " " ||
        e.key === "ArrowDown" ||
        e.key === "ArrowUp"
      ) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredOptions[activeIndex];
      if (target && !target.disabled) {
        handleSelect(target);
      }
    } else if (e.key === "Tab") {
      setOpen(false);
      setSearch("");
    }
  };

  const trigger = (
    <button
      ref={triggerRef}
      id={triggerId}
      type="button"
      disabled={disabled}
      role="combobox"
      aria-label={ariaLabel ?? label}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-controls={open ? listboxId : undefined}
      onClick={() => {
        if (!disabled) {
          setOpen((v) => !v);
          setSearch("");
        }
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        FIELD_BASE_SURFACE,
        FIELD_SIZE_CLASSES[size],
        error ? FIELD_STATE_ERROR : FIELD_STATE_DEFAULT,
        open &&
          !error &&
          "bg-white dark:bg-gray-900 border-blue-500 dark:border-blue-400 ring-4 ring-blue-500/12",
        "flex items-center justify-between gap-2 text-left cursor-pointer select-none",
        !label && !hint && !error && containerClassName,
        className
      )}
    >
      <span className="flex items-center gap-2 min-w-0 flex-1">
        {selectedOption?.icon && (
          <span className="shrink-0 text-gray-500 dark:text-gray-400 flex items-center">
            {selectedOption.icon}
          </span>
        )}
        <span
          className={cn(
            "truncate font-medium",
            selectedOption
              ? "text-gray-900 dark:text-gray-100"
              : "text-gray-400 dark:text-gray-500 font-normal"
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        {selectedOption?.badge && (
          <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-[10px] font-semibold text-gray-600 dark:text-gray-300">
            {selectedOption.badge}
          </span>
        )}
      </span>

      <ChevronDown
        size={size === "xs" ? 13 : 15}
        className={cn(
          "shrink-0 text-gray-400 dark:text-gray-500 transition-transform duration-150",
          open && "rotate-180 text-blue-600 dark:text-blue-400"
        )}
      />
    </button>
  );

  const menu =
    open && coords && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={triggerId}
            style={{
              position: "fixed",
              left: coords.left,
              width: coords.width,
              ...(coords.placement === "bottom"
                ? { top: coords.top }
                : { bottom: coords.bottom }),
            }}
            onKeyDown={handleKeyDown}
            className={cn(
              "z-[120] rounded-xl border border-gray-200/90 dark:border-gray-700",
              "bg-white dark:bg-gray-900 shadow-2xl shadow-gray-900/15 dark:shadow-black/50",
              "p-1.5 animate-scale-in origin-top"
            )}
          >
            {showSearch && (
              <div className="mb-1.5 px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 flex items-center gap-2">
                <Search size={13} className="text-gray-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActiveIndex(0);
                  }}
                  placeholder="Filter options..."
                  className="w-full bg-transparent text-xs text-gray-900 dark:text-gray-100 placeholder:text-gray-400 outline-none"
                />
              </div>
            )}

            <div
              style={{ maxHeight: coords.maxHeight }}
              className="overflow-y-auto space-y-0.5 pr-0.5"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-3 text-center text-xs text-gray-400">
                  {emptyText}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={cn(
                        "w-full flex items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                        opt.disabled && "opacity-45 cursor-not-allowed",
                        isSelected
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                          : isHighlighted
                          ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                          : "text-gray-700 dark:text-gray-200 hover:bg-gray-100/80 dark:hover:bg-gray-800/70"
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {opt.icon && (
                          <span
                            className={cn(
                              "mt-0.5 shrink-0",
                              isSelected
                                ? "text-blue-600 dark:text-blue-400"
                                : "text-gray-400 dark:text-gray-500"
                            )}
                          >
                            {opt.icon}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "truncate",
                                size === "xs" ? "text-xs" : "text-[13px]",
                                isSelected ? "font-semibold" : "font-medium"
                              )}
                            >
                              {opt.label}
                            </span>
                            {opt.badge && (
                              <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-semibold text-gray-600 dark:text-gray-300 shrink-0">
                                {opt.badge}
                              </span>
                            )}
                          </div>
                          {opt.description && (
                            <p
                              className={cn(
                                "text-[11px] mt-0.5 leading-snug",
                                isSelected
                                  ? "text-blue-600/85 dark:text-blue-300/80"
                                  : "text-gray-500 dark:text-gray-400"
                              )}
                            >
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <Check
                          size={14}
                          className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  if (!label && !hint && !error) {
    return (
      <>
        {trigger}
        {menu}
      </>
    );
  }

  return (
    <FormField
      label={label}
      htmlFor={triggerId}
      required={required}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      {trigger}
      {menu}
    </FormField>
  );
}
