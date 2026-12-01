import type { Metadata } from "next";
import { LogoLoaderProvider } from "@/context/LogoLoaderContext";
import { CallProvider } from "@/context/CallContext";
import FloatingCallWindow from "@/components/call/FloatingCallWindow";
import RecoveryLinkRedirect from "@/components/auth/RecoveryLinkRedirect";
import "./globals.css";

export const metadata: Metadata = {
  title: "Colab Bro — Real-Time Collaborative Workspace",
  description:
    "Real-time collaborative document editor with chat, version history, and RBAC.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100">
        <LogoLoaderProvider>
          <RecoveryLinkRedirect />
          <CallProvider>
            {children}
            <FloatingCallWindow />
          </CallProvider>
        </LogoLoaderProvider>
      </body>
    </html>
  );
}
