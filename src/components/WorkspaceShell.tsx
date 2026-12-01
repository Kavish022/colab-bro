"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as Y from "yjs";
import { Edit3, Eye, Mail, MessageSquare } from "lucide-react";
import { Button, Input, ModalShell, Select } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import {
  SupabaseYjsProvider,
  type PresenceUser,
} from "@/lib/yjs/supabase-provider";
import Header from "@/components/Header";
import Sidebar, { type DocSummary } from "@/components/Sidebar";
import Editor from "@/components/Editor";
import Chat, { type ChatMessage } from "@/components/Chat";
import VersionHistory, { type VersionItem } from "@/components/VersionHistory";

interface WorkspaceShellProps {
  document: {
    id: string;
    title: string;
    workspaceId?: string | null;
    role: "OWNER" | "EDITOR" | "COMMENTER" | "VIEWER";
  };
  currentUser: {
    id: string;
    name: string;
    color: string;
  };
  documents: DocSummary[];
  initialMessages: ChatMessage[];
  initialVersions: VersionItem[];
}

export default function WorkspaceShell({
  document: initialDoc,
  currentUser,
  documents,
  initialMessages,
  initialVersions,
}: WorkspaceShellProps) {
  const router = useRouter();
  const [title, setTitle] = useState(initialDoc.title);
  const [darkMode, setDarkMode] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">(
    "saved"
  );
  const [activeUsers, setActiveUsers] = useState<PresenceUser[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [versions, setVersions] = useState<VersionItem[]>(initialVersions);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState("");
  const [shareRole, setShareRole] = useState<"EDITOR" | "COMMENTER" | "VIEWER">(
    "EDITOR"
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const canEdit =
    initialDoc.role === "OWNER" || initialDoc.role === "EDITOR";
  const canComment = canEdit || initialDoc.role === "COMMENTER";
  const isOwner = initialDoc.role === "OWNER";

  const ydoc = useMemo(() => new Y.Doc(), []);
  const getHtmlRef = useRef<() => string>(() => "");
  const titleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dark mode sync
  useEffect(() => {
    const html = window.document.documentElement;
    if (darkMode) {
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
    }
  }, [darkMode]);

  // Connect Yjs + Supabase Realtime
  useEffect(() => {
    const initials = currentUser.name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

    const provider = new SupabaseYjsProvider({
      documentId: initialDoc.id,
      ydoc,
      user: {
        id: currentUser.id,
        name: currentUser.name,
        color: currentUser.color,
        avatar: initials || "U",
        status: canEdit ? "editing" : "viewing",
      },
      canEdit,
      onPresenceChange: setActiveUsers,
      onSaveStatusChange: setSaveStatus,
      getHtml: () => getHtmlRef.current(),
    });

    void provider.connect();
    return () => {
      provider.destroy();
      ydoc.destroy();
    };
  }, [initialDoc.id, ydoc, currentUser, canEdit]);

  // Real-time document-scoped chat subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`chat:${initialDoc.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `document_id=eq.${initialDoc.id}`,
        },
        async () => {
          const res = await fetch(`/api/docs/${initialDoc.id}/messages`);
          if (res.ok) {
            const data = await res.json();
            setMessages(data.messages);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [initialDoc.id]);

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    if (!canEdit) return;
    setSaveStatus("saving");

    if (titleTimerRef.current) clearTimeout(titleTimerRef.current);
    titleTimerRef.current = setTimeout(async () => {
      const res = await fetch(`/api/docs/${initialDoc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle.trim() || "Untitled Document" }),
      });
      setSaveStatus(res.ok ? "saved" : "error");
      if (res.ok) router.refresh();
    }, 600);
  };

  const handleSendMessage = async (text: string) => {
    const res = await fetch(`/api/docs/${initialDoc.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      const { message } = await res.json();
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message]
      );
    }
  };

  const handleCreateSnapshot = async () => {
    const res = await fetch(`/api/docs/${initialDoc.id}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summary: "Manual snapshot" }),
    });
    if (res.ok) {
      const { version } = await res.json();
      setVersions((prev) => [version, ...prev]);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    const res = await fetch(
      `/api/docs/${initialDoc.id}/versions/${versionId}/restore`,
      { method: "POST" }
    );
    if (res.ok) {
      window.location.reload();
    }
  };

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareFeedback(null);
    const res = await fetch(`/api/docs/${initialDoc.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: shareEmail, role: shareRole }),
    });
    const data = await res.json();
    if (res.ok) {
      setShareFeedback(`Shared with ${data.user.email} as ${shareRole}`);
      setShareEmail("");
    } else {
      setShareFeedback(data.error ?? "Failed to share document");
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const backHref = initialDoc.workspaceId
    ? `/workspaces/${initialDoc.workspaceId}`
    : "/dashboard";
  const backLabel = initialDoc.workspaceId
    ? "Back to Workspace"
    : "Dashboard";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  return (
    <div className="h-screen w-full flex flex-col bg-gray-50 dark:bg-gray-900 overflow-hidden">
      <Header
        title={title}
        backHref={backHref}
        backLabel={backLabel}
        canEdit={canEdit}
        isOwner={isOwner}
        isFullscreen={isFullscreen}
        saveStatus={saveStatus}
        activeUsers={activeUsers}
        darkMode={darkMode}
        onTitleChange={handleTitleChange}
        onToggleFullscreen={() => setIsFullscreen((f) => !f)}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onOpenShare={() => setShareOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 flex overflow-hidden">
        {!isFullscreen && (
          <Sidebar documents={documents} currentDocId={initialDoc.id} />
        )}

        <main className="flex-1 p-6 sm:p-8 overflow-y-auto transition-all duration-200">
          <div className={isFullscreen ? "max-w-5xl mx-auto" : "max-w-4xl mx-auto"}>
            <Editor
              ydoc={ydoc}
              documentId={initialDoc.id}
              canEdit={canEdit}
              onEditorReady={(getter) => {
                getHtmlRef.current = getter;
              }}
            />
          </div>
        </main>

        {!isFullscreen && (
          <aside className="w-80 shrink-0 flex flex-col border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <Chat
              messages={messages}
              canComment={canComment}
              onSendMessage={handleSendMessage}
            />
            <VersionHistory
              versions={versions}
              canEdit={canEdit}
              onCreateSnapshot={handleCreateSnapshot}
              onRestoreVersion={handleRestoreVersion}
            />
          </aside>
        )}
      </div>

      {shareOpen && (
        <ModalShell
          title="Share Document"
          subtitle="Invite collaborators directly with granular permissions"
          maxWidthClassName="max-w-md"
          onClose={() => setShareOpen(false)}
        >
          <form onSubmit={handleShare} className="space-y-4">
            <Input
              label="Collaborator Email"
              type="email"
              required
              leftIcon={<Mail size={15} />}
              value={shareEmail}
              onChange={(e) => setShareEmail(e.target.value)}
              placeholder="collaborator@example.com"
            />
            <Select
              label="Document Role"
              value={shareRole}
              onChange={setShareRole}
              options={[
                {
                  value: "EDITOR",
                  label: "Editor",
                  description: "Can edit document content & save snapshots",
                  icon: <Edit3 size={14} />,
                },
                {
                  value: "COMMENTER",
                  label: "Commenter",
                  description: "Can chat and add inline comments",
                  icon: <MessageSquare size={14} />,
                },
                {
                  value: "VIEWER",
                  label: "Viewer",
                  description: "Read-only access to this document",
                  icon: <Eye size={14} />,
                },
              ]}
            />

            {shareFeedback && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                {shareFeedback}
              </p>
            )}

            <Button type="submit" fullWidth>
              Invite Collaborator
            </Button>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
