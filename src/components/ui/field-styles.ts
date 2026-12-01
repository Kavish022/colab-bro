export type FieldSize = "xs" | "sm" | "md";

export const FIELD_SIZE_CLASSES: Record<FieldSize, string> = {
  xs: "px-2.5 py-1.5 text-xs rounded-lg",
  sm: "px-3 py-2 text-xs rounded-xl",
  md: "px-3.5 py-2.5 text-sm rounded-xl",
};

export const FIELD_BASE_SURFACE =
  "w-full border transition-all duration-150 outline-none shadow-2xs " +
  "bg-gray-50/80 dark:bg-gray-900/80 " +
  "text-gray-900 dark:text-gray-100 " +
  "placeholder:text-gray-400 dark:placeholder:text-gray-500 " +
  "hover:bg-white dark:hover:bg-gray-900 " +
  "disabled:opacity-55 disabled:cursor-not-allowed disabled:bg-gray-100 dark:disabled:bg-gray-800/60";

export const FIELD_STATE_DEFAULT =
  "border-gray-200 dark:border-gray-700 " +
  "hover:border-gray-300 dark:hover:border-gray-600 " +
  "focus:bg-white dark:focus:bg-gray-900 " +
  "focus:border-blue-500 dark:focus:border-blue-400 " +
  "focus:ring-4 focus:ring-blue-500/12";

export const FIELD_STATE_ERROR =
  "border-red-400 dark:border-red-500 " +
  "focus:bg-white dark:focus:bg-gray-900 " +
  "focus:border-red-500 dark:focus:border-red-400 " +
  "focus:ring-4 focus:ring-red-500/15";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
