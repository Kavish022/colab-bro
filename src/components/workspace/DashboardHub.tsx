"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Compass,
  FileText,
  Globe,
  Hash,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLogoLoader } from "@/context/LogoLoaderContext";
import { Button, Input } from "@/components/ui";
import { CreateWorkspaceModal } from "@/components/workspace/Modals";
import NetworkPanel, {
  type ConnectionRecord,
  type DirectoryUser,
  type DmThreadSummary,
} from "@/components/workspace/NetworkPanel";
import type { UserBrief, WorkspaceSummary } from "@/types/workspace";

export interface PublicWorkspaceCard {
  id: string;
  slug: string;
  name: string;
  description: string;
  joinPolicy?: "APPROVAL_REQUIRED" | "OPEN";
  owner?: { id: string; name: string; color: string };
  counts?: { members: number; clusters?: number; channels?: number };
  requestStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
}

interface DashboardHubProps {
  currentUser: UserBrief;
  workspaces: WorkspaceSummary[];
  publicWorkspaces: PublicWorkspaceCard[];
  recentDocs: Array<{
    id: string;
    title: string;
    workspaceId: string | null;
    updatedAt: string;
    workspace: { name: string } | null;
  }>;
  initialDirectory: {
    users: DirectoryUser[];
    connections: ConnectionRecord[];
  };
  initialDmThreads: DmThreadSummary[];
}

export default function DashboardHub({
  currentUser,
  workspaces,
  publicWorkspaces: initialPublic,
  recentDocs,
  initialDirectory,
  initialDmThreads,
}: DashboardHubProps) {
  const router = useRouter();
  const { renderLogo, showLoader } = useLogoLoader();
  const [createOpen, setCreateOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [publicWorkspaces, setPublicWorkspaces] =
    useState<PublicWorkspaceCard[]>(initialPublic);
  const [publicQuery, setPublicQuery] = useState("");
  const [searchingPublic, setSearchingPublic] = useState(false);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [requestNoteById, setRequestNoteById] = useState<
    Record<string, string>
  >({});

  const hasWorkspaces = workspaces.length > 0;

  const handleOpenWorkspace = (id: string) => {
    setOpeningId(id);
    showLoader("Opening workspace...");
    router.push(`/workspaces/${id}`);
  };

  const handleSearchPublic = async (q: string) => {
    setPublicQuery(q);
    setSearchingPublic(true);
    try {
      const res = await fetch(
        `/api/workspaces/discover${q ? `?q=${encodeURIComponent(q)}` : ""}`
      );
      if (res.ok) {
        const data = await res.json();
        setPublicWorkspaces(data.workspaces ?? []);
      }
    } finally {
      setSearchingPublic(false);
    }
  };

  const handleRequestJoin = async (ws: PublicWorkspaceCard) => {
    setRequestingId(ws.id);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: requestNoteById[ws.id] ?? "",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.joined) {
          showLoader(`Entering ${ws.name}...`);
          router.push(`/workspaces/${ws.id}`);
          router.refresh();
          return;
        }
        setPublicWorkspaces((prev) =>
          prev.map((item) =>
            item.id === ws.id ? { ...item, requestStatus: "PENDING" } : item
          )
        );
      }
    } finally {
      setRequestingId(null);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40 dark:from-gray-950 dark:via-gray-900 dark:to-slate-900 text-gray-900 dark:text-gray-100">
      {/* Top Navbar */}
      <header className="h-16 border-b border-gray-200/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md sticky top-0 z-20 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {renderLogo({
            size: 38,
            showWordmark: true,
            subtitle: "Workspace Dashboard",
          })}
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center text-white font-bold text-[11px]"
              style={{ backgroundColor: currentUser.color }}
            >
              {currentUser.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="font-medium">{currentUser.name}</span>
          </div>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs"
          >
            <Plus size={15} /> New Workspace
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign out"
            className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 hover:text-red-500 transition-colors"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 sm:p-8 space-y-8 animate-fade-in-up">
        {/* Conditional Hero Banner: Zero Workspaces vs Existing Member */}
        {!hasWorkspaces ? (
          <section className="rounded-2xl bg-white dark:bg-gray-800/95 border border-blue-200/80 dark:border-blue-900/50 p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex items-start justify-between flex-wrap gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 mb-3">
                  <Sparkles size={12} /> Getting Started
                </span>
                <h1 className="text-2xl font-bold tracking-tight">
                  Welcome to Colab Bro, {currentUser.name}
                </h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">
                  You don&apos;t belong to any workspace yet. Create your own workspace, browse public workspaces below to request access, or connect and message people directly.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition-all"
                >
                  <Plus size={16} /> Create Your First Workspace
                </button>
                <a href="#public-workspaces" className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline">Browse workspaces to join</a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2">
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/70 border border-gray-200/70 dark:border-gray-700">
                <div className="font-bold text-gray-900 dark:text-white mb-1">
                  1. Create a Workspace
                </div>
                <p className="text-gray-500 dark:text-gray-400">
                  Launch a Private (invite-only) or Public workspace with channels, clusters, docs, and calls.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/70 border border-gray-200/70 dark:border-gray-700">
                <div className="font-bold text-gray-900 dark:text-white mb-1">
                  2. Browse Public Workspaces
                </div>
                <p className="text-gray-500 dark:text-gray-400">
                  Only Public workspaces appear in discovery—send a join request to collaborate with other teams.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/70 border border-gray-200/70 dark:border-gray-700">
                <div className="font-bold text-gray-900 dark:text-white mb-1">
                  3. Network & Direct Message
                </div>
                <p className="text-gray-500 dark:text-gray-400">
                  Send connection requests or direct message any user immediately—no workspace required.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Welcome Banner for Existing Workspace Members */}
            <section className="rounded-2xl bg-white dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700 p-6 sm:p-8 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Welcome back, {currentUser.name}
                </h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Open one of your workspaces, explore public teams, or message your network.
                </p>
              </div>
              <button
                type="button"
                disabled={openingId === workspaces[0].id}
                onClick={() => handleOpenWorkspace(workspaces[0].id)}
                className="px-4 py-2.5 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-all disabled:opacity-60"
              >
                {openingId === workspaces[0].id ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ArrowRight size={14} />
                )}
                Resume Recent Workspace
              </button>
            </section>

            {/* Your Workspaces Grid */}
            <section className="space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Your Workspaces ({workspaces.length})
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {workspaces.map((ws) => {
                  const isOpening = openingId === ws.id;
                  return (
                    <div
                      key={ws.id}
                      onClick={() => handleOpenWorkspace(ws.id)}
                      className="group cursor-pointer rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-5 hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-base text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors">
                            {ws.name}
                          </h3>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 shrink-0">
                            {ws.visibility === "PUBLIC" ? (
                              <Globe size={10} />
                            ) : (
                              <Lock size={10} />
                            )}
                            {ws.role}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5 line-clamp-2">
                          {ws.description || `Workspace ID: ${ws.slug}`}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-gray-700/70 text-xs text-gray-500">
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-1">
                            <Users size={13} /> {ws.counts?.members ?? 1}
                          </span>
                          <span className="flex items-center gap-1">
                            <Layers size={13} /> {ws.counts?.clusters ?? 0}
                          </span>
                          <span className="flex items-center gap-1">
                            <Hash size={13} /> {ws.counts?.channels ?? 0}
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold">
                          {isOpening ? (
                            <>
                              <Loader2 size={13} className="animate-spin" /> Opening...
                            </>
                          ) : (
                            <>
                              Open <ArrowRight size={13} />
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 p-5 flex flex-col items-center justify-center gap-2 text-gray-500 hover:text-blue-600 hover:border-blue-400 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 transition-all min-h-[150px]"
                >
                  <Plus size={22} />
                  <span className="text-sm font-semibold">Create New Workspace</span>
                </button>
              </div>
            </section>
          </>
        )}

        {/* Public Workspaces Browser (Private workspaces never listed) */}
        <section id="public-workspaces" className="rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <Compass size={14} className="text-emerald-600" />
                Browse Public Workspaces
              </h2>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Only Public workspaces appear here. Private workspaces require a direct invitation.
              </p>
            </div>

            <div className="w-56">
              <Input
                inputSize="xs"
                value={publicQuery}
                onChange={(e) => void handleSearchPublic(e.target.value)}
                placeholder="Search public workspaces..."
                leftIcon={
                  searchingPublic ? (
                    <Loader2 size={13} className="animate-spin text-emerald-600" />
                  ) : (
                    <Search size={13} />
                  )
                }
              />
            </div>
          </div>

          {publicWorkspaces.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">
              No public workspaces match your search right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {publicWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold text-gray-900 dark:text-white truncate">
                        {ws.name}
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold shrink-0">
                        {ws.joinPolicy === "OPEN" ? "Open Join" : "Approval Required"}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                      {ws.description || `Slug: ${ws.slug}`}
                    </p>
                    <div className="text-[11px] text-gray-400 mt-1.5">
                      {ws.owner ? `Owner: ${ws.owner.name} • ` : ""}
                      {ws.counts?.members ?? 1} members
                    </div>
                  </div>

                  {ws.requestStatus === "PENDING" ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 rounded-lg w-fit">
                      <Clock size={13} /> Request Pending Approval
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {ws.joinPolicy !== "OPEN" && (
                        <div className="flex-1 min-w-0">
                          <Input
                            inputSize="xs"
                            value={requestNoteById[ws.id] ?? ""}
                            onChange={(e) =>
                              setRequestNoteById((prev) => ({
                                ...prev,
                                [ws.id]: e.target.value,
                              }))
                            }
                            placeholder="Optional intro note..."
                          />
                        </div>
                      )}
                      <Button
                        type="button"
                        variant="emerald"
                        size="xs"
                        loading={requestingId === ws.id}
                        onClick={() => void handleRequestJoin(ws)}
                        className="shrink-0"
                      >
                        {ws.joinPolicy === "OPEN" ? "Join Workspace" : "Request to Join"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* People Network & Direct Messages (Available even with 0 workspaces) */}
        <NetworkPanel
          currentUserId={currentUser.id}
          initialDirectory={initialDirectory}
          initialThreads={initialDmThreads}
        />

        {/* Recent Documents (shown when user has docs) */}
        {recentDocs.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
              <FileText size={14} className="text-blue-600" />
              Recent Collaborative Documents
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {recentDocs.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/docs/${doc.id}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-gray-100 dark:border-gray-700/70 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-gray-700/40 transition-all"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {doc.title}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {doc.workspace?.name ?? "Personal"} • Updated{" "}
                      {new Date(doc.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <ArrowRight size={14} className="text-gray-400 shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      {createOpen && (
        <CreateWorkspaceModal onClose={() => setCreateOpen(false)} />
      )}
    </div>
  );
}
