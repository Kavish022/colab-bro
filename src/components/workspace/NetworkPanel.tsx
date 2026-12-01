"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Loader2,
  MessageCircle,
  Search,
  Send,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { getColabSocket } from "@/lib/socket/client";
import { Button, Input } from "@/components/ui";
import type { UserBrief } from "@/types/workspace";

export interface DirectoryUser extends UserBrief {
  connectionId: string | null;
  connectionStatus: "PENDING" | "ACCEPTED" | "DECLINED" | null;
  connectionDirection: "sent" | "received" | null;
}

export interface ConnectionRecord {
  id: string;
  requesterId: string;
  addresseeId: string;
  note: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED";
  requester: UserBrief;
  addressee: UserBrief;
}

export interface DmThreadSummary {
  id: string;
  peer: UserBrief;
  lastMessage: {
    id: string;
    text: string;
    senderId: string;
    createdAt: string;
  } | null;
  lastMessageAt: string;
}

interface DirectMsg {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  sender: UserBrief;
}

export default function NetworkPanel({
  currentUserId,
  initialDirectory,
  initialThreads,
}: {
  currentUserId: string;
  initialDirectory: {
    users: DirectoryUser[];
    connections: ConnectionRecord[];
  };
  initialThreads: DmThreadSummary[];
}) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DirectoryUser[]>(initialDirectory.users);
  const [connections, setConnections] = useState<ConnectionRecord[]>(
    initialDirectory.connections
  );
  const [threads, setThreads] = useState<DmThreadSummary[]>(initialThreads);
  const [searching, setSearching] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const queryRef = useRef("");
  const directoryRequestRef = useRef(0);

  // Active Direct Chat Drawer State
  const [activePeer, setActivePeer] = useState<UserBrief | null>(null);
  const [dmMessages, setDmMessages] = useState<DirectMsg[]>([]);
  const [loadingDm, setLoadingDm] = useState(false);
  const [dmInput, setDmInput] = useState("");
  const [sendingDm, setSendingDm] = useState(false);
  const dmBottomRef = useRef<HTMLDivElement>(null);

  const refreshDirectory = useCallback(async (q = queryRef.current) => {
    const requestId = ++directoryRequestRef.current;
    const res = await fetch(
      `/api/network/users${q ? `?q=${encodeURIComponent(q)}` : ""}`
    );
    if (res.ok) {
      const data = await res.json();
      if (requestId !== directoryRequestRef.current) return;
      setUsers(data.users ?? []);
      setConnections(data.connections ?? []);
    }
  }, []);

  const refreshThreads = async () => {
    const res = await fetch("/api/dm");
    if (res.ok) {
      const data = await res.json();
      setThreads(data.threads ?? []);
    }
  };

  useEffect(() => {
    const sock = getColabSocket();

    const onNetworkUpdated = () => {
      void refreshDirectory();
    };

    const onDmNew = (payload: { peerId: string; message: DirectMsg }) => {
      void refreshThreads();
      if (activePeer?.id === payload.peerId) {
        setDmMessages((prev) =>
          prev.some((m) => m.id === payload.message.id)
            ? prev
            : [...prev, payload.message]
        );
      }
    };

    sock.on("network:updated", onNetworkUpdated);
    sock.on("dm:new", onDmNew);

    return () => {
      sock.off("network:updated", onNetworkUpdated);
      sock.off("dm:new", onDmNew);
    };
  }, [activePeer?.id, refreshDirectory]);

  useEffect(() => {
    dmBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [dmMessages.length]);

  const handleSearch = async (val: string) => {
    setQuery(val);
    queryRef.current = val;
    setSearching(true);
    try {
      await refreshDirectory(val);
    } finally {
      setSearching(false);
    }
  };

  const handleConnect = async (addresseeId: string) => {
    if (connectingId) return;
    setConnectingId(addresseeId);
    setConnectionError(null);
    try {
      const res = await fetch("/api/network/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addresseeId }),
      });
      const data: { connection?: ConnectionRecord; error?: string } = await res.json().catch(() => ({}));
      if (!res.ok || !data.connection) throw new Error(data.error ?? "Unable to send the connection request. Please try again.");
      const connection = data.connection;
      // Ignore directory responses started before this confirmed change.
      directoryRequestRef.current += 1;
      setUsers((previous) => previous.map((user) => user.id === addresseeId ? {
        ...user,
        connectionId: connection.id,
        connectionStatus: connection.status,
        connectionDirection: connection.requesterId === currentUserId ? "sent" : "received",
      } : user));
      setConnections((previous) => [connection, ...previous.filter((item) => item.id !== connection.id)]);
    } catch (error) {
      setConnectionError(error instanceof Error && !(error instanceof TypeError) ? error.message : "Unable to send the connection request. Check your connection and try again.");
    } finally {
      setConnectingId(null);
    }
  };

  const handleCancelRequest = async (user: DirectoryUser) => {
    if (connectingId || !user.connectionId) return;
    setConnectingId(user.id);
    setConnectionError(null);
    try {
      const res = await fetch("/api/network/connections", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: user.connectionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 404 || res.status === 409) await refreshDirectory();
        throw new Error(data.error ?? "Unable to cancel the request. Please try again.");
      }
      directoryRequestRef.current += 1;
      setUsers((previous) => previous.map((peer) => peer.id === user.id ? {
        ...peer, connectionId: null, connectionStatus: null, connectionDirection: null,
      } : peer));
      setConnections((previous) => previous.filter((connection) => connection.id !== user.connectionId));
    } catch (error) {
      setConnectionError(error instanceof Error && !(error instanceof TypeError) ? error.message : "Unable to cancel the request. Check your connection and try again.");
    } finally {
      setConnectingId(null);
    }
  };

  const handleRespond = async (
    connectionId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) => {
    const res = await fetch("/api/network/connections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionId, decision }),
    });
    if (res.ok) {
      await refreshDirectory();
    }
  };

  const openDirectChat = async (peer: UserBrief) => {
    setActivePeer(peer);
    setLoadingDm(true);
    try {
      const res = await fetch(`/api/dm/${peer.id}`);
      if (res.ok) {
        const data = await res.json();
        setDmMessages(data.messages ?? []);
      }
    } finally {
      setLoadingDm(false);
    }
  };

  const sendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !dmInput.trim()) return;
    const text = dmInput.trim();
    setDmInput("");
    setSendingDm(true);

    try {
      const sock = getColabSocket();
      if (sock.connected) {
        await new Promise<void>((resolve) => {
          sock.emit(
            "dm:send",
            { recipientId: activePeer.id, text },
            (res: { ok: boolean; message?: DirectMsg }) => {
              if (res?.ok && res.message) {
                setDmMessages((prev) =>
                  prev.some((m) => m.id === res.message!.id)
                    ? prev
                    : [...prev, res.message!]
                );
                void refreshThreads();
              }
              resolve();
            }
          );
        });
      } else {
        const res = await fetch(`/api/dm/${activePeer.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (res.ok) {
          const { message } = await res.json();
          setDmMessages((prev) =>
            prev.some((m) => m.id === message.id) ? prev : [...prev, message]
          );
          void refreshThreads();
        }
      }
    } finally {
      setSendingDm(false);
    }
  };

  const incomingRequests = connections.filter(
    (c) => c.addresseeId === currentUserId && c.status === "PENDING"
  );

  return (
    <section className="rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
            <Users size={14} className="text-indigo-600" />
            People Network & Direct Messages
          </h2>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Connect or message anyone directly—no workspace membership required.
          </p>
        </div>

        <div className="w-52">
          <Input
            inputSize="xs"
            value={query}
            onChange={(e) => void handleSearch(e.target.value)}
            placeholder="Find people by name/email..."
            leftIcon={
              searching ? (
                <Loader2 size={13} className="animate-spin text-blue-600" />
              ) : (
                <Search size={13} />
              )
            }
          />
        </div>
      </div>

      {/* Incoming Connection Requests */}
      {connectionError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{connectionError}</p>}
      {incomingRequests.length > 0 && (
        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/40 space-y-2">
          <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
            Incoming Connection Requests ({incomingRequests.length})
          </div>
          {incomingRequests.map((req) => (
            <div
              key={req.id}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-semibold">{req.requester.name}</span>
                <span className="text-gray-400 ml-1.5">{req.requester.email}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleRespond(req.id, "ACCEPTED")}
                  className="p-1.5 rounded-lg bg-emerald-600 text-white"
                  title="Accept"
                >
                  <Check size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRespond(req.id, "DECLINED")}
                  className="p-1.5 rounded-lg bg-red-600 text-white"
                  title="Decline"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* People Directory */}
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {users.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              No other users found.
            </p>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="p-2.5 rounded-xl border border-gray-100 dark:border-gray-700/70 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{ backgroundColor: u.color }}
                  >
                    {u.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{u.name}</div>
                    <div className="text-[11px] text-gray-400 truncate">
                      {u.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {u.connectionStatus === "ACCEPTED" ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                      <UserCheck size={12} /> Connected
                    </span>
                  ) : u.connectionStatus === "PENDING" && u.connectionDirection === "sent" && u.connectionId ? (
                    <button
                      type="button"
                      disabled={connectingId !== null}
                      onClick={() => void handleCancelRequest(u)}
                      aria-label={`Cancel request to ${u.name}`}
                      className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-red-950/30 dark:hover:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {connectingId === u.id ? <Loader2 size={11} className="animate-spin" /> : <X size={11} />}
                      {connectingId === u.id ? "Cancelling..." : "Cancel request"}
                    </button>
                  ) : u.connectionStatus === "PENDING" ? (
                    <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold">
                      {u.connectionDirection === "sent" ? "Requested" : "Pending"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={connectingId !== null}
                      aria-label={`Connect with ${u.name}`}
                      onClick={() => void handleConnect(u.id)}
                      className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-blue-400 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {connectingId === u.id ? (
                        <Loader2 size={11} className="animate-spin" />
                      ) : (
                        <UserPlus size={11} />
                      )}
                      {connectingId === u.id ? "Sending..." : "Connect"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void openDirectChat(u)}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <MessageCircle size={11} />
                    Message
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Active Direct Chat or Recent Threads */}
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900 flex flex-col h-72 overflow-hidden">
          {!activePeer ? (
            <div className="p-3 flex-1 overflow-y-auto space-y-2">
              <div className="text-[11px] font-bold uppercase text-gray-400">
                Recent Direct Chats ({threads.length})
              </div>
              {threads.length === 0 ? (
                <div className="text-xs text-gray-400 py-10 text-center">
                  Click <strong>Message</strong> on any user to start chatting immediately.
                </div>
              ) : (
                threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void openDirectChat(t.peer)}
                    className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 hover:border-blue-400 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{t.peer.name}</div>
                      <div className="text-[11px] text-gray-400 truncate">
                        {t.lastMessage?.text ?? "Open conversation"}
                      </div>
                    </div>
                    <MessageCircle size={14} className="text-blue-600 shrink-0" />
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold"
                    style={{ backgroundColor: activePeer.color }}
                  >
                    {activePeer.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="text-xs font-bold">{activePeer.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePeer(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {loadingDm ? (
                  <div className="flex items-center justify-center py-8 text-xs text-gray-400 gap-1.5">
                    <Loader2 size={14} className="animate-spin text-blue-600" />
                    Loading messages...
                  </div>
                ) : dmMessages.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-8">
                    Say hello to {activePeer.name}!
                  </p>
                ) : (
                  dmMessages.map((m) => {
                    const isMine = m.senderId === currentUserId;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${
                          isMine ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[80%] px-3 py-1.5 rounded-xl text-xs ${
                            isMine
                              ? "bg-blue-600 text-white"
                              : "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={dmBottomRef} />
              </div>

              <form
                onSubmit={sendDm}
                className="p-2 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center gap-1.5"
              >
                <div className="flex-1 min-w-0">
                  <Input
                    inputSize="xs"
                    value={dmInput}
                    onChange={(e) => setDmInput(e.target.value)}
                    placeholder={`Message ${activePeer.name}...`}
                  />
                </div>
                <Button
                  type="submit"
                  size="xs"
                  loading={sendingDm}
                  className="shrink-0"
                >
                  {!sendingDm && <Send size={12} />}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
