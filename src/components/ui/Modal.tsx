"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/components/ui/field-styles";

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClassName?: string;
}

export function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  maxWidthClassName = "max-w-lg",
}: ModalShellProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-gray-950/55 backdrop-blur-[3px] flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        className={cn(
          "w-full max-h-[88vh] flex flex-col bg-white dark:bg-gray-800 rounded-2xl border border-gray-200/90 dark:border-gray-700 shadow-2xl shadow-gray-950/20 overflow-hidden animate-scale-in",
          maxWidthClassName
        )}
      >
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700/80 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-gray-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700/70 transition-colors cursor-pointer shrink-0"
          >
            <X size={17} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}
