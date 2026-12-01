import React from "react";

export interface CollabLogoStyle {
  variant: "modern-classic-dark";
  primaryBg: string;
  secondaryBg: string;
  strokeColor: string;
  accentColor: string;
  borderColor: string;
}

export const DEFAULT_LOGO_STYLE: CollabLogoStyle = {
  variant: "modern-classic-dark",
  primaryBg: "#090D16",
  secondaryBg: "#161E2E",
  strokeColor: "#F8FAFC",
  accentColor: "#94A3B8",
  borderColor: "#263145",
};

interface CollabBroLogoProps {
  size?: number;
  animated?: boolean;
  showWordmark?: boolean;
  subtitle?: string;
  logoStyle?: Partial<CollabLogoStyle>;
  className?: string;
}

export function CollabBroLogo({
  size = 40,
  animated = false,
  showWordmark = false,
  subtitle,
  logoStyle,
  className = "",
}: CollabBroLogoProps) {
  const style = { ...DEFAULT_LOGO_STYLE, ...logoStyle };
  const gradId = React.useId();

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Colab Bro Logo"
        className={animated ? "animate-logo-breathe shrink-0" : "shrink-0"}
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="8"
            y1="6"
            x2="56"
            y2="58"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={style.secondaryBg} />
            <stop offset="100%" stopColor={style.primaryBg} />
          </linearGradient>
        </defs>

        {/* Classic Dark Obsidian Seal */}
        <rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="16"
          fill={`url(#${gradId})`}
          stroke={style.borderColor}
          strokeWidth="1.5"
        />

        {/* Subtle Inner Architectural Frame */}
        <rect
          x="8.5"
          y="8.5"
          width="47"
          height="47"
          rx="12"
          stroke={style.borderColor}
          strokeOpacity="0.55"
          strokeWidth="1"
        />

        {/* Rotating Precision Ring (when animated) */}
        {animated && (
          <circle
            cx="32"
            cy="32"
            r="22"
            stroke={style.accentColor}
            strokeOpacity="0.4"
            strokeWidth="1.25"
            strokeDasharray="18 10 6 10"
            className="animate-logo-orbit"
          />
        )}

        {/* Interlocking "C" & "B" Monogram Arcs (Collaboration Seal) */}
        <path
          d="M36 20C33.8 18.6 31.2 18 28.5 18.2C21.6 18.8 16.5 24.8 16.5 32C16.5 39.2 21.6 45.2 28.5 45.8C31.2 46 33.8 45.4 36 44"
          stroke={style.strokeColor}
          strokeWidth="3.2"
          strokeLinecap="round"
          className={animated ? "animate-logo-draw" : undefined}
        />

        <path
          d="M30 21.5H37.5C41.1 21.5 44 24.1 44 27.3C44 29.7 42.3 31.5 40 32.1C42.9 32.6 45 34.8 45 37.7C45 41.2 41.9 43.5 37.8 43.5H30"
          stroke={style.accentColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={animated ? "animate-logo-draw" : undefined}
        />

        {/* Central Real-Time Sync Node */}
        <circle cx="30" cy="32" r="2.7" fill={style.strokeColor} />
        <circle
          cx="44.5"
          cy="20"
          r="2"
          fill={style.accentColor}
          fillOpacity="0.85"
        />
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-tight">
          <span className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
            Colab Bro
          </span>
          {subtitle && (
            <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface CollabBroLogoLoaderProps {
  label?: string;
  fullscreen?: boolean;
  size?: number;
  logoStyle?: Partial<CollabLogoStyle>;
}

export function CollabBroLogoLoader({
  label = "Syncing workspace...",
  fullscreen = false,
  size = 68,
  logoStyle,
}: CollabBroLogoLoaderProps) {
  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-md flex flex-col items-center justify-center gap-4 animate-fade-in"
          : "min-h-screen w-full bg-gray-50 dark:bg-gray-950 flex flex-col items-center justify-center gap-4 animate-fade-in"
      }
      role="status"
      aria-live="polite"
    >
      <div className="p-5 rounded-3xl bg-[#0B101B]/95 border border-slate-800 shadow-2xl flex flex-col items-center gap-3.5 animate-scale-in">
        <CollabBroLogo size={size} animated logoStyle={logoStyle} />
        <div className="text-center">
          <div className="text-sm font-semibold tracking-wide text-slate-100">
            Colab Bro
          </div>
          <div className="text-xs text-slate-400 mt-0.5 flex items-center justify-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 animate-ping" />
            <span>{label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
