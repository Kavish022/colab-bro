"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCheck,
  Edit2,
  Loader2,
  MessageSquare,
  Paperclip,
  Pin,
  Send,
  ShieldCheck,
  SmilePlus,
  Trash2,
  X,
} from "lucide-react";
import type { Socket } from "socket.io-client";
import { Button, Input } from "@/components/ui";
import { ChannelGovernanceModal } from "@/components/workspace/ChannelModals";
import type {
  ChannelItem,
  ChannelPermissionMap,
  ChatMessageItem,
  RoleKey,
  UserBrief,
  WorkspaceMemberItem,
} from "@/types/workspace";

const QUICK_EMOJIS = ["👍", "❤️", "🚀", "👀", "🎉", "🔥"];

interface ChannelChatProps {
  workspaceId: string;
  channel: ChannelItem;
  currentUser: UserBrief;
  myRole: RoleKey;
  members: WorkspaceMemberItem[];
  socket: Socket | null;
}

export default function ChannelChat({
  workspaceId,
  channel,
  currentUser,
  myRole,
  members,
  socket,
}: ChannelChatProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingAttachmentIds, setPendingAttachmentIds] = useState<string[]>([]);
  const [pendingFileNames, setPendingFileNames] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [threadParent, setThreadParent] = useState<ChatMessageItem | null>(
    null
  );
  const [threadReplies, setThreadReplies] = useState<ChatMessageItem[]>([]);
  const [threadInput, setThreadInput] = useState("");
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [emojiMenuFor, setEmojiMenuFor] = useState<string | null>(null);
  const [governanceOpen, setGovernanceOpen] = useState(false);
  const [effectivePermissions, setEffectivePermissions] =
    useState<ChannelPermissionMap>({
      "message:send": true,
      "call:join": true,
      "screen:share": myRole !== "GUEST",
      "member:invite": myRole === "OWNER" || myRole === "ADMIN" || myRole === "MODERATOR",
      "channel:manage": myRole === "OWNER" || myRole === "ADMIN" || myRole === "MODERATOR",
      "message:moderate": myRole === "OWNER" || myRole === "ADMIN" || myRole === "MODERATOR",
    });

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxSeqRef = useRef<number>(0);

  const canSend = effectivePermissions["message:send"];
  const canModerate = effectivePermissions["message:moderate"];
  const canManageChannel =
    myRole === "OWNER" ||
    myRole === "ADMIN" ||
    effectivePermissions["channel:manage"];

  const mergeAuthoritativeMessages = (
    prev: ChatMessageItem[],
    incoming: ChatMessageItem[]
  ) => {
    const byId = new Map<string, ChatMessageItem>();
    for (const item of prev) {
      if (!item.optimistic) byId.set(item.id, item);
    }
    for (const inc of incoming) {
      byId.set(inc.id, inc);
      if ((inc.sequence ?? 0) > maxSeqRef.current) {
        maxSeqRef.current = inc.sequence ?? 0;
      }
    }
    const optimisticOnly = prev.filter(
      (p) =>
        p.optimistic &&
        !incoming.some((i) => i.clientMessageId === p.clientMessageId)
    );
    return [...Array.from(byId.values()), ...optimisticOnly].sort(
      (a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER)
    );
  };

  // Load initial channel messages and effective scoped permissions
  useEffect(() => {
    let active = true;
    setLoading(true);
    setThreadParent(null);
    maxSeqRef.current = 0;

    fetch(`/api/channels/${channel.id}/messages`)
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((data) => {
        if (!active) return;
        const list = (data.messages ?? []) as ChatMessageItem[];
        if (data.effectivePermissions) {
          setEffectivePermissions(data.effectivePermissions);
        }
        maxSeqRef.current = list.reduce(
          (acc, m) => Math.max(acc, m.sequence ?? 0),
          0
        );
        setMessages(list);
        setLoading(false);

        const unreadIds = list
          .filter((m) => m.user.id !== currentUser.id)
          .slice(-20)
          .map((m) => m.id);
        if (unreadIds.length > 0) {
          void fetch(`/api/channels/${channel.id}/receipts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messageIds: unreadIds }),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [channel.id, currentUser.id]);

  // Join channel Socket.IO room, handle reconnect catchup & real-time events
  useEffect(() => {
    if (!socket) return;

    const joinRoom = () => {
      socket.emit(
        "channel:join",
        { channelId: channel.id },
        (res: { ok: boolean; permissions?: ChannelPermissionMap }) => {
          if (res?.permissions) {
            setEffectivePermissions(res.permissions);
          }
        }
      );
      if (maxSeqRef.current > 0) {
        void fetch(
          `/api/channels/${channel.id}/messages?afterSeq=${maxSeqRef.current}`
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.messages?.length) {
              setMessages((prev) =>
                mergeAuthoritativeMessages(prev, data.messages)
              );
            }
          });
      }
    };

    joinRoom();

    const onNewMessage = (payload: {
      channelId: string;
      message: ChatMessageItem;
    }) => {
      if (payload.channelId !== channel.id) return;
      if (payload.message.parentId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.message.parentId
              ? { ...m, _count: { replies: (m._count?.replies ?? 0) + 1 } }
              : m
          )
        );
        if (threadParent?.id === payload.message.parentId) {
          setThreadReplies((prev) =>
            prev.some((r) => r.id === payload.message.id)
              ? prev
              : [...prev, payload.message]
          );
        }
        return;
      }

      setMessages((prev) => mergeAuthoritativeMessages(prev, [payload.message]));

      if (payload.message.user.id !== currentUser.id) {
        socket.emit("message:delivered", {
          channelId: channel.id,
          messageId: payload.message.id,
        });
        void fetch(`/api/channels/${channel.id}/receipts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageIds: [payload.message.id] }),
        });
      }
    };

    const onUpdatedMessage = (payload: {
      channelId: string;
      message: ChatMessageItem;
    }) => {
      if (payload.channelId !== channel.id) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.message.id ? payload.message : m))
      );
      setThreadReplies((prev) =>
        prev.map((m) => (m.id === payload.message.id ? payload.message : m))
      );
    };

    const onDeletedMessage = (payload: {
      channelId: string;
      messageId: string;
    }) => {
      if (payload.channelId !== channel.id) return;
      setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
      setThreadReplies((prev) => prev.filter((m) => m.id !== payload.messageId));
    };

    const onTyping = (payload: {
      channelId: string;
      userId: string;
      name: string;
      isTyping: boolean;
    }) => {
      if (payload.channelId !== channel.id || payload.userId === currentUser.id)
        return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (payload.isTyping) {
          next[payload.userId] = payload.name;
        } else {
          delete next[payload.userId];
        }
        return next;
      });
    };

    const onRead = (payload: {
      channelId: string;
      userId: string;
      messageIds: string[];
      readAt: string;
    }) => {
      if (payload.channelId !== channel.id) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (!payload.messageIds.includes(m.id)) return m;
          const others = m.receipts.filter((r) => r.userId !== payload.userId);
          return {
            ...m,
            receipts: [
              ...others,
              { userId: payload.userId, status: "READ", readAt: payload.readAt },
            ],
          };
        })
      );
    };

    const onPermsUpdated = (payload: {
      channelId: string;
      permissions: ChannelPermissionMap;
    }) => {
      if (payload.channelId === channel.id) {
        setEffectivePermissions(payload.permissions);
      }
    };

    socket.on("connect", joinRoom);
    socket.on("message:new", onNewMessage);
    socket.on("message:updated", onUpdatedMessage);
    socket.on("message:deleted", onDeletedMessage);
    socket.on("typing:update", onTyping);
    socket.on("message:read", onRead);
    socket.on("channel:permissions-updated", onPermsUpdated);

    return () => {
      socket.emit("channel:leave", { channelId: channel.id });
      socket.off("connect", joinRoom);
      socket.off("message:new", onNewMessage);
      socket.off("message:updated", onUpdatedMessage);
      socket.off("message:deleted", onDeletedMessage);
      socket.off("typing:update", onTyping);
      socket.off("message:read", onRead);
      socket.off("channel:permissions-updated", onPermsUpdated);
    };
  }, [socket, channel.id, currentUser.id, threadParent?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const extractMentions = (text: string): string[] => {
    const ids: string[] = [];
    for (const m of members) {
      const handle = m.user.name.toLowerCase().replace(/\s+/g, "");
      if (
        text.toLowerCase().includes(`@${handle}`) ||
        text.toLowerCase().includes(`@${m.user.name.toLowerCase()}`)
      ) {
        ids.push(m.userId);
      }
    }
    return Array.from(new Set(ids));
  };

  const handleTyping = (value: string) => {
    setInput(value);
    if (!socket || !canSend) return;
    socket.emit("typing:start", { channelId: channel.id });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("typing:stop", { channelId: channel.id });
    }, 1500);
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
          channelId: channel.id,
        }),
      });
      if (!res.ok) return;
      const { attachment, signedUrl } = await res.json();
      const putRes = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (putRes.ok) {
        setPendingAttachmentIds((prev) => [...prev, attachment.id]);
        setPendingFileNames((prev) => [...prev, file.name]);
      }
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSend = async (parentId?: string) => {
    if (!canSend) return;
    const rawText = (parentId ? threadInput : input).trim();
    if (!rawText && (!pendingAttachmentIds.length || parentId)) return;

    const text = rawText || "Shared an attachment";
    const clientMessageId = crypto.randomUUID();
    const mentions = extractMentions(text);
    const attachmentIds = parentId ? undefined : pendingAttachmentIds;

    if (!parentId) {
      // Optimistic message immediately appears in UI before server confirmation
      const optimisticMsg: ChatMessageItem = {
        id: `opt-${clientMessageId}`,
        workspaceId,
        channelId: channel.id,
        parentId: null,
        clientMessageId,
        optimistic: true,
        text,
        mentions,
        isPinned: false,
        editedAt: null,
        createdAt: new Date().toISOString(),
        user: currentUser,
        reactions: [],
        receipts: [],
        attachments: [],
        _count: { replies: 0 },
      };
      setMessages((prev) => [...prev, optimisticMsg]);
      setInput("");
      setPendingAttachmentIds([]);
      setPendingFileNames([]);
      socket?.emit("typing:stop", { channelId: channel.id });
    } else {
      setThreadInput("");
    }

    setSending(true);
    try {
      if (socket?.connected) {
        await new Promise<void>((resolve) => {
          socket.emit(
            "message:send",
            {
              channelId: channel.id,
              text,
              parentId,
              clientMessageId,
              mentions,
              attachmentIds,
            },
            (res: { ok: boolean; message?: ChatMessageItem }) => {
              if (res?.ok && res.message) {
                if (parentId) {
                  setThreadReplies((prev) =>
                    prev.some((r) => r.id === res.message!.id)
                      ? prev
                      : [...prev, res.message!]
                  );
                } else {
                  setMessages((prev) =>
                    mergeAuthoritativeMessages(prev, [res.message!])
                  );
                }
              }
              resolve();
            }
          );
        });
      } else {
        const res = await fetch(`/api/channels/${channel.id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            ...(parentId ? { parentId } : {}),
            clientMessageId,
            mentions,
            attachmentIds,
          }),
        });
        if (res.ok) {
          const { message } = await res.json();
          if (parentId) {
            setThreadReplies((prev) =>
              prev.some((r) => r.id === message.id) ? prev : [...prev, message]
            );
          } else {
            setMessages((prev) => mergeAuthoritativeMessages(prev, [message]));
          }
        }
      }
    } finally {
      setSending(false);
    }
  };

  const openThread = async (msg: ChatMessageItem) => {
    setThreadParent(msg);
    const res = await fetch(
      `/api/channels/${channel.id}/messages?parentId=${msg.id}`
    );
    if (res.ok) {
      const data = await res.json();
      setThreadReplies(data.messages ?? []);
    }
  };

  const handleEditSave = async (messageId: string) => {
    if (!editDraft.trim()) return;
    const res = await fetch(`/api/messages/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: editDraft.trim() }),
    });
    if (res.ok) {
      const { message } = await res.json();
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? message : m))
      );
      setEditingId(null);
    }
  };

  const handleDelete = async (messageId: string) => {
    const res = await fetch(`/api/messages/${messageId}`, { method: "DELETE" });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    setEmojiMenuFor(null);
    const res = await fetch(`/api/messages/${messageId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (res.ok) {
      const { message } = await res.json();
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? message : m))
      );
    }
  };

  const handlePin = async (msg: ChatMessageItem) => {
    const res = await fetch(`/api/messages/${msg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: !msg.isPinned }),
    });
    if (res.ok) {
      const { message } = await res.json();
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? message : m))
      );
    }
  };

  const typingNames = Object.values(typingUsers);

  return (
    <div className="flex h-full overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Channel Header */}
        <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/80 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
              <span className="text-blue-600">#</span>
              {channel.name}
            </h2>
            {channel.topic && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {channel.topic}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canManageChannel && channel.type !== "DIRECT" && (
              <button
                type="button"
                onClick={() => setGovernanceOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-medium transition-colors"
              >
                <ShieldCheck size={13} className="text-blue-600" />
                Permissions
              </button>
            )}
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
              {channel.type}
            </span>
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="space-y-4 animate-fade-in">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-start gap-3 animate-pulse">
                  <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-28 rounded bg-gray-200 dark:bg-gray-700" />
                    <div className="h-4 w-3/4 rounded bg-gray-100 dark:bg-gray-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-12 text-sm text-gray-400">
              No messages in #{channel.name} yet. Start the conversation below!
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.user.id === currentUser.id;
              const readCount = msg.receipts.filter(
                (r) => r.status === "READ" && r.userId !== msg.user.id
              ).length;

              const reactionMap = new Map<
                string,
                { count: number; mine: boolean }
              >();
              for (const r of msg.reactions) {
                const prev = reactionMap.get(r.emoji) ?? {
                  count: 0,
                  mine: false,
                };
                reactionMap.set(r.emoji, {
                  count: prev.count + 1,
                  mine: prev.mine || r.userId === currentUser.id,
                });
              }

              return (
                <div
                  key={msg.id}
                  className={`group relative rounded-xl p-3 transition-all animate-fade-in-up ${
                    msg.optimistic ? "opacity-65" : ""
                  } ${
                    msg.isPinned
                      ? "bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40"
                      : "hover:bg-gray-100/70 dark:hover:bg-gray-800/60"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: msg.user.color }}
                    >
                      {msg.user.name.slice(0, 2).toUpperCase()}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white">
                          {msg.user.name}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {msg.optimistic
                            ? "Sending..."
                            : new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                        </span>
                        {msg.sequence ? (
                          <span className="text-[10px] text-gray-400/70">
                            #{msg.sequence}
                          </span>
                        ) : null}
                        {msg.editedAt && (
                          <span className="text-[10px] text-gray-400 italic">
                            (edited)
                          </span>
                        )}
                        {msg.isPinned && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                            <Pin size={10} /> Pinned
                          </span>
                        )}
                        {isMine && !msg.optimistic && (
                          <span
                            title={
                              readCount > 0
                                ? `Read by ${readCount}`
                                : "Delivered"
                            }
                            className="text-gray-400"
                          >
                            {readCount > 0 ? (
                              <CheckCheck size={13} className="text-blue-500" />
                            ) : (
                              <Check size={13} />
                            )}
                          </span>
                        )}
                      </div>

                      {editingId === msg.id ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <Input
                              inputSize="xs"
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter")
                                  void handleEditSave(msg.id);
                              }}
                            />
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => void handleEditSave(msg.id)}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm text-gray-800 dark:text-gray-200 mt-0.5 whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                      )}

                      {msg.attachments?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {msg.attachments.map((att) =>
                            att.mimeType.startsWith("image/") ? (
                              <a
                                key={att.id}
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block"
                              >
                                <img
                                  src={att.url}
                                  alt={att.fileName}
                                  className="max-h-48 rounded-lg border border-gray-200 dark:border-gray-700"
                                />
                              </a>
                            ) : (
                              <a
                                key={att.id}
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs text-blue-600 dark:text-blue-400"
                              >
                                <Paperclip size={12} />
                                {att.fileName}
                              </a>
                            )
                          )}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                        {Array.from(reactionMap.entries()).map(
                          ([emoji, info]) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReaction(msg.id, emoji)}
                              className={`px-2 py-0.5 rounded-full text-xs border transition-colors ${
                                info.mine
                                  ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-900/40 dark:border-blue-700 dark:text-blue-300"
                                  : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300"
                              }`}
                            >
                              {emoji} {info.count}
                            </button>
                          )
                        )}
                        {(msg._count?.replies ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => void openThread(msg)}
                            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline ml-1"
                          >
                            {msg._count.replies}{" "}
                            {msg._count.replies === 1 ? "reply" : "replies"}
                          </button>
                        )}
                      </div>
                    </div>

                    {!msg.optimistic && (
                      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1 shadow-xs transition-opacity">
                        <button
                          type="button"
                          title="React"
                          onClick={() =>
                            setEmojiMenuFor(
                              emojiMenuFor === msg.id ? null : msg.id
                            )
                          }
                          className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-500"
                        >
                          <SmilePlus size={14} />
                        </button>
                        <button
                          type="button"
                          title="Reply in thread"
                          onClick={() => void openThread(msg)}
                          className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-500"
                        >
                          <MessageSquare size={14} />
                        </button>
                        {canModerate && (
                          <button
                            type="button"
                            title={msg.isPinned ? "Unpin" : "Pin message"}
                            onClick={() => void handlePin(msg)}
                            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-500"
                          >
                            <Pin size={14} />
                          </button>
                        )}
                        {isMine && (
                          <button
                            type="button"
                            title="Edit"
                            onClick={() => {
                              setEditingId(msg.id);
                              setEditDraft(msg.text);
                            }}
                            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-500"
                          >
                            <Edit2 size={14} />
                          </button>
                        )}
                        {(isMine || canModerate) && (
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => void handleDelete(msg.id)}
                            className="p-1 hover:bg-red-50 dark:hover:bg-red-900/30 rounded text-red-500"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {emojiMenuFor === msg.id && (
                    <div className="mt-1 flex gap-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1.5 shadow-md w-fit">
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleReaction(msg.id, emoji)}
                          className="px-1.5 py-0.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-sm"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Typing indicator + Composer */}
        <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
          {typingNames.length > 0 && (
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1.5 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-typing-dot" />
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-typing-dot [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-typing-dot [animation-delay:300ms]" />
              </span>
              <span>
                {typingNames.join(", ")}{" "}
                {typingNames.length === 1 ? "is" : "are"} typing...
              </span>
            </div>
          )}

          {pendingFileNames.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {pendingFileNames.map((name, idx) => (
                <span
                  key={`${name}-${idx}`}
                  className="text-xs px-2 py-1 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300"
                >
                  📎 {name}
                </span>
              ))}
            </div>
          )}

          {!canSend ? (
            <div className="text-xs text-amber-600 dark:text-amber-400 py-2 text-center bg-amber-50 dark:bg-amber-950/20 rounded-xl">
              You do not have permission to send messages in this channel.
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                title="Attach file or media"
                className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 transition-colors"
              >
                {uploading ? (
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                ) : (
                  <Paperclip size={16} />
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={handleAttachFile}
              />
              <div className="flex-1 min-w-0">
                <Input
                  value={input}
                  onChange={(e) => handleTyping(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Message #${channel.name} (use @name to mention)`}
                />
              </div>
              <Button
                type="button"
                loading={sending}
                onClick={() => void handleSend()}
                leftIcon={!sending ? <Send size={15} /> : undefined}
              >
                Send
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Threaded Reply Drawer */}
      {threadParent && (
        <div className="w-80 border-l border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex flex-col">
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
              Thread
            </span>
            <button
              type="button"
              onClick={() => setThreadParent(null)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X size={15} />
            </button>
          </div>

          <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50">
            <div className="text-xs font-semibold text-gray-900 dark:text-white">
              {threadParent.user.name}
            </div>
            <p className="text-xs text-gray-700 dark:text-gray-300 mt-1">
              {threadParent.text}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {threadReplies.map((reply) => (
              <div key={reply.id} className="text-xs">
                <span className="font-semibold text-gray-900 dark:text-white mr-1.5">
                  {reply.user.name}
                </span>
                <span className="text-[10px] text-gray-400">
                  {new Date(reply.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <p className="text-gray-700 dark:text-gray-300 mt-0.5">
                  {reply.text}
                </p>
              </div>
            ))}
          </div>

          {canSend && (
            <div className="p-3 border-t border-gray-200 dark:border-gray-700 flex items-center gap-1.5">
              <div className="flex-1 min-w-0">
                <Input
                  inputSize="xs"
                  value={threadInput}
                  onChange={(e) => setThreadInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSend(threadParent.id);
                  }}
                  placeholder="Reply in thread..."
                />
              </div>
              <Button
                type="button"
                size="xs"
                onClick={() => void handleSend(threadParent.id)}
              >
                Reply
              </Button>
            </div>
          )}
        </div>
      )}

      {governanceOpen && (
        <ChannelGovernanceModal
          channelId={channel.id}
          channelName={channel.name}
          onClose={() => setGovernanceOpen(false)}
        />
      )}
    </div>
  );
}
