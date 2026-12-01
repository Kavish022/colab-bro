"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { recoveryLandingPath } from "@/lib/auth/recovery";

export default function RecoveryLinkRedirect() {
  const pathname = usePathname();
  useEffect(() => {
    // Home performs this check itself before choosing a normal login/workspace destination.
    if (pathname === "/") return;
    const forwardRecovery = () => {
      const target = recoveryLandingPath(new URL(window.location.href));
      // A full navigation keeps fragments out of Next's router requests and caches.
      if (target) window.location.replace(target);
    };
    forwardRecovery();
    window.addEventListener("hashchange", forwardRecovery);
    return () => window.removeEventListener("hashchange", forwardRecovery);
  }, [pathname]);
  return null;
}
