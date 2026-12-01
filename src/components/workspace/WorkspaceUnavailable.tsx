"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, Building2, Check, Compass, Copy, LayoutGrid, LockKeyhole, Mail } from "lucide-react";
import { CollabBroLogo } from "@/components/brand/CollabBroLogo";
import { loginPath } from "@/lib/auth/navigation";
import styles from "./WorkspaceUnavailable.module.css";

export default function WorkspaceUnavailable() {
  const pathname = usePathname();
  const [returnPath, setReturnPath] = useState(pathname);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  useEffect(() => {
    setReturnPath(`${window.location.pathname}${window.location.search}${window.location.hash}`);
  }, [pathname]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setCopyError("");
    } catch {
      setCopyError("Copy the page address from your browser and share it with the workspace owner.");
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/dashboard" className={styles.brand} aria-label="Colab Bro workspaces">
          <CollabBroLogo size={36} showWordmark />
        </Link>
        <Link href="/dashboard" className={styles.backLink}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>My workspaces</span>
        </Link>
      </header>

      <main className={styles.main}>
        <section aria-labelledby="workspace-unavailable-title" className={styles.card}>
          <div className={styles.content}>
            <div className={styles.intro}>
              <div aria-hidden="true" className={styles.iconTile}>
                <Building2 size={28} strokeWidth={1.5} />
                <span className={styles.iconBadge}>
                  <LockKeyhole size={12} strokeWidth={1.8} />
                </span>
              </div>
              <p className={styles.eyebrow}><span aria-hidden="true" className={styles.statusDot} />Workspace access</p>
            </div>

            <h1 id="workspace-unavailable-title" className={styles.title}>Workspace unavailable</h1>
            <p className={styles.description}>
              This workspace may be archived, or your access may have changed. Let&apos;s get you back to your team.
            </p>

            <div className={styles.actions}>
              <Link href="/dashboard" className={styles.primary}>
                <LayoutGrid size={15} aria-hidden="true" />
                View my workspaces
                <ArrowRight size={15} aria-hidden="true" className={styles.actionArrow} />
              </Link>
              <Link href="/dashboard#public-workspaces" className={styles.secondary}>
                <Compass size={15} aria-hidden="true" />
                Explore workspaces
              </Link>
            </div>

            <div className={styles.support}>
              <span aria-hidden="true" className={styles.supportIcon}><Mail size={15} /></span>
              <div className="min-w-0">
                <h2 className={styles.supportTitle}>Expecting to have access?</h2>
                <p className={styles.supportText}>Ask the owner for a new invitation. Share this link to help them find the workspace.</p>
                <button type="button" onClick={() => void copyLink()} className={styles.copyButton}>
                  {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copied ? "Link copied" : "Copy workspace link"}
                </button>
                <p role="status" className={copyError ? styles.copyError : "sr-only"}>{copyError || (copied ? "Ready to share with the workspace owner." : "")}</p>
              </div>
            </div>
          </div>

          <footer className={styles.footer}>
            Using a different email?{" "}
            <Link
              href={loginPath(returnPath)}
              className={styles.switchLink}
            >
              Switch account
            </Link>
          </footer>
        </section>
      </main>
    </div>
  );
}
