"use client";

import * as Y from "yjs";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export interface PresenceUser {
  id: string;
  name: string;
  color: string;
  avatar: string;
  status: "editing" | "viewing";
}

interface ProviderOptions {
  documentId: string;
  ydoc: Y.Doc;
  user: PresenceUser;
  canEdit: boolean;
  onPresenceChange: (users: PresenceUser[]) => void;
  onSaveStatusChange: (status: "saved" | "saving" | "error") => void;
  getHtml: () => string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class SupabaseYjsProvider {
  private channel: RealtimeChannel | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private dirty = false;

  constructor(private options: ProviderOptions) {}

  async connect() {
    const { documentId, ydoc, user, onPresenceChange } = this.options;

    // 1. Hydrate initial Yjs state from PostgreSQL
    try {
      const res = await fetch(`/api/docs/${documentId}/ydoc`, {
        cache: "no-store",
      });
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength > 0) {
          Y.applyUpdate(ydoc, new Uint8Array(buffer), "remote");
        }
      }
    } catch (err) {
      console.error("[Yjs] Failed to hydrate initial state:", err);
    }

    if (this.destroyed) return;

    // 2. Connect to Supabase Realtime Broadcast + Presence
    const supabase = createClient();
    const channel = supabase.channel(`doc:${documentId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: user.id },
      },
    });

    channel
      .on("broadcast", { event: "yjs-update" }, ({ payload }) => {
        if (!payload?.update) return;
        const bytes = base64ToUint8(payload.update as string);
        Y.applyUpdate(ydoc, bytes, "remote");
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<PresenceUser>();
        const users: PresenceUser[] = [];
        for (const entries of Object.values(state)) {
          if (entries.length > 0) {
            users.push(entries[0]);
          }
        }
        onPresenceChange(users);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track(user);
        }
      });

    this.channel = channel;

    // 3. Broadcast local Yjs updates & schedule debounced DB persistence
    ydoc.on("update", this.handleLocalUpdate);
    window.addEventListener("beforeunload", this.flushSave);
  }

  private handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === "remote" || !this.options.canEdit) return;

    if (this.channel) {
      this.channel.send({
        type: "broadcast",
        event: "yjs-update",
        payload: { update: uint8ToBase64(update) },
      });
    }

    this.dirty = true;
    this.options.onSaveStatusChange("saving");

    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      void this.flushSave();
    }, 2000);
  };

  flushSave = async () => {
    if (!this.dirty || !this.options.canEdit) return;
    this.dirty = false;

    const { documentId, ydoc, getHtml, onSaveStatusChange } = this.options;
    const encoded = Y.encodeStateAsUpdate(ydoc);

    try {
      const res = await fetch(`/api/docs/${documentId}/ydoc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stateBase64: uint8ToBase64(encoded),
          contentHtml: getHtml(),
        }),
        keepalive: true,
      });

      onSaveStatusChange(res.ok ? "saved" : "error");
    } catch {
      onSaveStatusChange("error");
    }
  };

  destroy() {
    this.destroyed = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    void this.flushSave();
    this.options.ydoc.off("update", this.handleLocalUpdate);
    window.removeEventListener("beforeunload", this.flushSave);

    if (this.channel) {
      const supabase = createClient();
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
