"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Share2,
  Sun,
} from "lucide-react";
import { useLogoLoader } from "@/context/LogoLoaderContext";
import type { PresenceUser } from "@/lib/yjs/supabase-provider";

interface HeaderProps {
  title: string;
  backHref: string;
  backLabel: string;
  canEdit: boolean;
  isOwner: boolean;
  isFullscreen: boolean;
  saveStatus: "saved" | "saving" | "error";
  activeUsers: PresenceUser[];
  darkMode: boolean;
  onTitleChange: (title: string) => void;
  onToggleFullscreen: () => void;
  onToggleDarkMode: () => void;
  onOpenShare: () => void;
  onSignOut: () => void;
}

export default function Header({
  title,
  backHref,
  backLabel,
  canEdit,
  isOwner,
  isFullscreen,
  saveStatus,
  activeUsers,
  darkMode,
  onTitleChange,
  onToggleFullscreen,
  onToggleDarkMode,
  onOpenShare,
  onSignOut,
}: HeaderProps) {
  const { renderLogo } = useLogoLoader();

  return (
    <header className="h-16 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center justify-between px-4 sm:px-6 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors shrink-0"
        >
          <ArrowLeft size={14} />
          <span className="hidden sm:inline">{backLabel}</span>
        </Link>

        {renderLogo({ size: 32 })}
        <input
          value={title}
          disabled={!canEdit}
          onChange={(e) => onTitleChange(e.target.value)}
          className="text-base sm:text-lg font-bold bg-transparent text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 rounded px-2 py-0.5 truncate disabled:opacity-80"
        />
      </div>

      <div className="flex items-center gap-3">
        <div className="text-xs font-medium">
          {saveStatus === "saving" && (
            <span className="inline-flex items-center gap-1 text-amber-500">
              <Loader2 size={12} className="animate-spin" />
              Saving...
            </span>
          )}
          {saveStatus === "saved" && (
            <span className="text-green-600 dark:text-green-400">Saved</span>
          )}
          {saveStatus === "error" && (
            <span className="text-red-500">Save failed</span>
          )}
        </div>

        <div className="flex -space-x-2">
          {activeUsers.map((user) => (
            <div
              key={user.id}
              title={`${user.name} (${user.status})`}
              className="w-8 h-8 rounded-full border-2 border-white dark:border-gray-800 flex items-center justify-center text-white text-[10px] font-bold"
              style={{ backgroundColor: user.color }}
            >
              {user.avatar}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? "Exit fullscreen (Normal size)" : "Focus fullscreen"}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200 transition-colors"
        >
          {isFullscreen ? (
            <>
              <Minimize2 size={14} />
              <span className="hidden md:inline">Normal Size</span>
            </>
          ) : (
            <>
              <Maximize2 size={14} />
              <span className="hidden md:inline">Fullscreen</span>
            </>
          )}
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={onOpenShare}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            <Share2 size={14} />
            Share
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          title="Toggle theme"
          className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
        >
          {darkMode ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          title="Sign out"
          className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:text-red-500"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
