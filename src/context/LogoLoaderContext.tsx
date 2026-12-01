"use client";

import React, {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CollabBroLogo,
  CollabBroLogoLoader,
  DEFAULT_LOGO_STYLE,
  type CollabLogoStyle,
} from "@/components/brand/CollabBroLogo";

interface LogoRenderOptions {
  size?: number;
  animated?: boolean;
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

interface LogoLoaderContextValue {
  isLoading: boolean;
  message: string;
  logoStyle: CollabLogoStyle;
  setLogoStyle: (next: Partial<CollabLogoStyle>) => void;
  showLoader: (message?: string) => void;
  hideLoader: () => void;
  withLoader: <T>(task: () => Promise<T>, message?: string) => Promise<T>;
  renderLogo: (options?: LogoRenderOptions) => React.ReactNode;
}

const LogoLoaderContext = createContext<LogoLoaderContextValue | null>(null);

function RouteChangeListener({ onRouteSettled }: { onRouteSettled: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    onRouteSettled();
  }, [pathname, searchParams, onRouteSettled]);

  return null;
}

export function LogoLoaderProvider({
  children,
  initialLogoStyle,
}: {
  children: React.ReactNode;
  initialLogoStyle?: Partial<CollabLogoStyle>;
}) {
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("Preparing workspace...");
  const [logoStyle, setLogoStyleState] = useState<CollabLogoStyle>({
    ...DEFAULT_LOGO_STYLE,
    ...initialLogoStyle,
  });

  // Initial app boot reveal
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 450);
    return () => clearTimeout(timer);
  }, []);

  const showLoader = useCallback((msg = "Loading...") => {
    setMessage(msg);
    setIsLoading(true);
  }, []);

  const hideLoader = useCallback(() => {
    setIsLoading(false);
  }, []);

  const setLogoStyle = useCallback((next: Partial<CollabLogoStyle>) => {
    setLogoStyleState((prev) => ({ ...prev, ...next }));
  }, []);

  const withLoader = useCallback(
    async <T,>(task: () => Promise<T>, msg = "Loading...") => {
      setMessage(msg);
      setIsLoading(true);
      try {
        return await task();
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const renderLogo = useCallback(
    (options?: LogoRenderOptions) => (
      <CollabBroLogo logoStyle={logoStyle} {...options} />
    ),
    [logoStyle]
  );

  const value = useMemo<LogoLoaderContextValue>(
    () => ({
      isLoading,
      message,
      logoStyle,
      setLogoStyle,
      showLoader,
      hideLoader,
      withLoader,
      renderLogo,
    }),
    [
      isLoading,
      message,
      logoStyle,
      setLogoStyle,
      showLoader,
      hideLoader,
      withLoader,
      renderLogo,
    ]
  );

  return (
    <LogoLoaderContext.Provider value={value}>
      <Suspense fallback={null}>
        <RouteChangeListener onRouteSettled={hideLoader} />
      </Suspense>
      {children}
      {isLoading && (
        <CollabBroLogoLoader fullscreen label={message} logoStyle={logoStyle} />
      )}
    </LogoLoaderContext.Provider>
  );
}

export function useLogoLoader() {
  const ctx = useContext(LogoLoaderContext);
  if (!ctx) {
    throw new Error("useLogoLoader must be used inside a LogoLoaderProvider");
  }
  return ctx;
}
