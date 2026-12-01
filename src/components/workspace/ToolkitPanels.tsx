"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as Y from "yjs";
import {
  CheckSquare,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  FolderUp,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
} from "lucide-react";
import Editor from "@/components/Editor";
import { uploadFileToSignedUrl } from "@/lib/supabase/client";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { SupabaseYjsProvider } from "@/lib/yjs/supabase-provider";
import type {
  DocumentItem,
  MessageAttachmentItem,
  SnippetItem,
  TaskItem,
  UserBrief,
  WorkspaceMemberItem,
} from "@/types/workspace";

interface DocsPanelProps {
  workspaceId: string;
  documents: DocumentItem[];
  currentUser: UserBrief;
  canEdit: boolean;
  onCreated: (doc: DocumentItem) => void;
}

export function WorkspaceDocsPanel({
  workspaceId,
  documents,
  currentUser,
  canEdit,
  onCreated,
}: DocsPanelProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(
    documents[0]?.id ?? ""
  );
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">(
    "saved"
  );
  const ydoc = useMemo(() => new Y.Doc(), [selectedDocId]);
  const getHtmlRef = useRef<() => string>(() => "");

  const activeDoc = documents.find((d) => d.id === selectedDocId) ?? documents[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    if (!activeDoc) return;
    const provider = new SupabaseYjsProvider({
      documentId: activeDoc.id,
      ydoc,
      user: {
        id: currentUser.id,
        name: currentUser.name,
        color: currentUser.color,
        avatar: currentUser.name.slice(0, 2).toUpperCase(),
        status: canEdit ? "editing" : "viewing",
      },
      canEdit,
      onPresenceChange: () => {},
      onSaveStatusChange: setSaveStatus,
      getHtml: () => getHtmlRef.current(),
    });
    void provider.connect();
    return () => {
      provider.destroy();
      ydoc.destroy();
    };
  }, [activeDoc?.id, ydoc, currentUser, canEdit]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim() || "Untitled Collaborative Doc",
        }),
      });
      if (res.ok) {
        const { document } = await res.json();
        setNewTitle("");
        onCreated(document);
        setSelectedDocId(document.id);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-40 bg-gray-50 dark:bg-gray-900 flex flex-col p-6 gap-4 animate-fade-in"
          : "flex flex-col h-full p-5 gap-4 overflow-hidden animate-fade-in"
      }
    >
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <FileText size={18} className="text-blue-600 shrink-0" />
          <div className="min-w-[190px]">
            <Select
              size="sm"
              minMenuWidth={240}
              value={activeDoc?.id ?? ""}
              onChange={setSelectedDocId}
              placeholder="Select document..."
              options={documents.map((d) => ({
                value: d.id,
                label: d.title,
                icon: <FileText size={13} />,
              }))}
            />
          </div>

          {activeDoc && (
            <>
              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-semibold transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 size={13} /> Normal Size
                  </>
                ) : (
                  <>
                    <Maximize2 size={13} /> Fullscreen
                  </>
                )}
              </button>

              <Link
                href={`/docs/${activeDoc.id}`}
                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline px-2 py-1"
              >
                Doc Studio <ExternalLink size={12} />
              </Link>
            </>
          )}

          <span className="text-xs text-gray-400 inline-flex items-center gap-1">
            {saveStatus === "saving" ? (
              <>
                <Loader2 size={12} className="animate-spin text-amber-500" />
                Saving...
              </>
            ) : (
              "Synced"
            )}
          </span>
        </div>

        {canEdit && (
          <div className="flex items-center gap-1.5">
            <div className="w-48">
              <Input
                inputSize="xs"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="New document title..."
              />
            </div>
            <Button
              type="button"
              size="xs"
              loading={creating}
              onClick={() => void handleCreate()}
              leftIcon={!creating ? <Plus size={14} /> : undefined}
            >
              New Doc
            </Button>
          </div>
        )}
      </div>

      {!activeDoc ? (
        <div className="flex-1 flex items-center justify-center rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 text-sm text-gray-400">
          No documents in this workspace yet. Create one above!
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className={isFullscreen ? "max-w-5xl mx-auto" : "w-full"}>
            <Editor
              ydoc={ydoc}
              documentId={activeDoc.id}
              canEdit={canEdit}
              onEditorReady={(getter) => {
                getHtmlRef.current = getter;
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface TasksPanelProps {
  workspaceId: string;
  tasks: TaskItem[];
  members: WorkspaceMemberItem[];
  canEdit: boolean;
  onRefresh: () => void;
}

export function TasksPanel({
  workspaceId,
  tasks,
  members,
  canEdit,
  onRefresh,
}: TasksPanelProps) {
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">(
    "MEDIUM"
  );
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          assigneeId: assigneeId || null,
          priority,
        }),
      });
      if (res.ok) {
        setTitle("");
        onRefresh();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (
    taskId: string,
    status: TaskItem["status"]
  ) => {
    setUpdatingId(taskId);
    try {
      await fetch(`/api/workspaces/${workspaceId}/tasks`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, status }),
      });
      onRefresh();
    } finally {
      setUpdatingId(null);
    }
  };

  const columns: Array<{ key: TaskItem["status"]; label: string }> = [
    { key: "TODO", label: "To Do" },
    { key: "IN_PROGRESS", label: "In Progress" },
    { key: "IN_REVIEW", label: "In Review" },
    { key: "DONE", label: "Done" },
  ];

  return (
    <div className="flex flex-col h-full p-5 gap-4 overflow-hidden animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-sm font-bold flex items-center gap-2 text-gray-900 dark:text-white">
          <CheckSquare size={17} className="text-emerald-600" />
          Workspace Tasks
        </h2>

        {canEdit && (
          <form onSubmit={handleCreate} className="flex items-center gap-2 flex-wrap">
            <div className="w-48">
              <Input
                inputSize="xs"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="New task title..."
              />
            </div>
            <div className="w-36">
              <Select
                size="xs"
                minMenuWidth={200}
                value={assigneeId}
                onChange={setAssigneeId}
                placeholder="Unassigned"
                options={[
                  { value: "", label: "Unassigned" },
                  ...members.map((m) => ({
                    value: m.userId,
                    label: m.user.name,
                    description: m.user.email,
                  })),
                ]}
              />
            </div>
            <div className="w-28">
              <Select
                size="xs"
                minMenuWidth={150}
                value={priority}
                onChange={setPriority}
                options={[
                  { value: "LOW", label: "Low" },
                  { value: "MEDIUM", label: "Medium" },
                  { value: "HIGH", label: "High" },
                  { value: "URGENT", label: "Urgent" },
                ]}
              />
            </div>
            <Button
              type="submit"
              variant="emerald"
              size="xs"
              loading={creating}
              leftIcon={!creating ? <Plus size={14} /> : undefined}
            >
              Add Task
            </Button>
          </form>
        )}
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 overflow-y-auto">
        {columns.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col.key);
          return (
            <div
              key={col.key}
              className="rounded-xl bg-gray-100/70 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 p-3 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 dark:text-gray-300">
                <span>{col.label}</span>
                <span className="px-1.5 py-0.5 rounded bg-white dark:bg-gray-900">
                  {colTasks.length}
                </span>
              </div>

              {colTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 space-y-2 shadow-2xs animate-fade-in-up"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-gray-900 dark:text-white">
                      {task.title}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                      {task.priority}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-gray-500">
                    <span>
                      {task.assignee ? `@${task.assignee.name}` : "Unassigned"}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        {updatingId === task.id && (
                          <Loader2 size={11} className="animate-spin text-blue-500" />
                        )}
                        <div className="w-28">
                          <Select
                            size="xs"
                            align="right"
                            minMenuWidth={150}
                            disabled={updatingId === task.id}
                            value={task.status}
                            onChange={(nextStatus) =>
                              void handleStatusChange(task.id, nextStatus)
                            }
                            options={columns.map((c) => ({
                              value: c.key,
                              label: c.label,
                            }))}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SnippetsPanel({
  workspaceId,
  snippets,
  canEdit,
  onRefresh,
}: {
  workspaceId: string;
  snippets: SnippetItem[];
  canEdit: boolean;
  onRefresh: () => void;
}) {
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("typescript");
  const [code, setCode] = useState("");
  const [sharing, setSharing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !code.trim()) return;
    setSharing(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/snippets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), language, code }),
      });
      if (res.ok) {
        setTitle("");
        setCode("");
        onRefresh();
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="flex flex-col h-full p-5 gap-4 overflow-y-auto animate-fade-in">
      <div className="flex items-center gap-2">
        <Code2 size={18} className="text-indigo-600" />
        <h2 className="text-sm font-bold text-gray-900 dark:text-white">
          Shared Code Snippets
        </h2>
      </div>

      {canEdit && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 space-y-3"
        >
          <div className="flex gap-2 items-center">
            <div className="flex-1 min-w-0">
              <Input
                inputSize="sm"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Snippet title (e.g., Auth middleware helper)"
              />
            </div>
            <div className="w-36 shrink-0">
              <Select
                size="sm"
                align="right"
                value={language}
                onChange={setLanguage}
                options={[
                  { value: "typescript", label: "TypeScript" },
                  { value: "javascript", label: "JavaScript" },
                  { value: "python", label: "Python" },
                  { value: "sql", label: "SQL" },
                  { value: "bash", label: "Bash" },
                  { value: "json", label: "JSON" },
                ]}
              />
            </div>
          </div>
          <Textarea
            variant="code"
            inputSize="sm"
            rows={4}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste code snippet..."
          />
          <Button type="submit" variant="indigo" size="xs" loading={sharing}>
            Share Snippet
          </Button>
        </form>
      )}

      <div className="space-y-3">
        {snippets.map((snip) => (
          <div
            key={snip.id}
            className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden bg-slate-950 text-slate-100 animate-fade-in-up"
          >
            <div className="px-4 py-2 bg-slate-900 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold">{snip.title}</span>
                <span className="ml-2 px-2 py-0.5 rounded bg-slate-800 text-indigo-300">
                  {snip.language}
                </span>
                <span className="ml-2 text-slate-400">by {snip.author.name}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(snip.code);
                  setCopiedId(snip.id);
                  setTimeout(() => setCopiedId(null), 1500);
                }}
                className="flex items-center gap-1 text-slate-300 hover:text-white"
              >
                <Copy size={13} />
                {copiedId === snip.id ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed text-sky-200">
              <code>{snip.code}</code>
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FilesPanel({
  workspaceId,
  attachments,
  canEdit,
  onRefresh,
}: {
  workspaceId: string;
  attachments: Array<MessageAttachmentItem & { createdAt: string; uploader: UserBrief }>;
  canEdit: boolean;
  onRefresh: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/attachments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        }),
      });
      if (!res.ok) return;
      const { attachment, token } = await res.json();
      await uploadFileToSignedUrl(attachment.storageKey, token, file);
      onRefresh();
    } catch (err) {
      console.error("[File Upload Error]", err);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col h-full p-5 gap-4 overflow-y-auto animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold flex items-center gap-2 text-gray-900 dark:text-white">
          <FolderUp size={18} className="text-amber-600" />
          Shared Files & Media
        </h2>
        {canEdit && (
          <>
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {uploading && <Loader2 size={13} className="animate-spin" />}
              {uploading ? "Uploading..." : "Upload File"}
            </button>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              onChange={handleUpload}
            />
          </>
        )}
      </div>

      {attachments.length === 0 ? (
        <div className="text-sm text-gray-400 py-10 text-center">
          No shared files uploaded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {attachments.map((file) => (
            <a
              key={file.id}
              href={file.url}
              target="_blank"
              rel="noreferrer"
              className="p-3 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-between hover:border-blue-400 transition-all animate-fade-in-up"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-gray-900 dark:text-white truncate">
                  {file.fileName}
                </div>
                <div className="text-[11px] text-gray-400">
                  {Math.round(file.sizeBytes / 1024)} KB • {file.uploader.name}
                </div>
              </div>
              <ExternalLink size={14} className="text-gray-400 shrink-0" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
