"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CollabBroLogoLoader } from "@/components/brand/CollabBroLogo";
import { recoveryLandingPath } from "@/lib/auth/recovery";

export default function EntryRedirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    const recovery = recoveryLandingPath(new URL(window.location.href));
    if (recovery) window.location.replace(recovery);
    else router.replace(to);
  }, [router, to]);
  return <CollabBroLogoLoader label="Opening your workspace..." />;
}
