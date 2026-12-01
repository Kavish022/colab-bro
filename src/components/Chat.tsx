"use client";

import { useState, useRef, useEffect } from "react";
import { MessageSquare, Send } from "lucide-react";

export interface ChatMessage {
  id: string;
  text: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    color: string;
  };
}

interface ChatProps {
  messages: ChatMessage[];
  canComment: boolean;
  onSendMessage: (text: string) => Promise<void>;
}

export default function Chat({
  messages,
  canComment,
  onSendMessage,
}: ChatProps) {
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || !canComment) return;
    setInput("");
    await onSendMessage(trimmed);
  };

  return (
    <div className="flex flex-col h-1/2 border-b border-gray-200 dark:border-gray-700">
      <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex items-center gap-2">
        <MessageSquare size={16} className="text-blue-600" />
        <span className="font-bold text-sm dark:text-white">Document Chat</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((msg) => (
          <div key={msg.id} className="text-sm leading-snug">
            <span
              className="font-semibold mr-1.5"
              style={{ color: msg.user.color }}
            >
              {msg.user.name}:
            </span>
            <span className="text-gray-700 dark:text-gray-300">{msg.text}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {canComment && (
        <div className="p-2.5 bg-gray-50 dark:bg-gray-900 flex gap-2 border-t border-gray-200 dark:border-gray-700">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSend();
            }}
            className="flex-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded px-2.5 py-1.5 text-sm dark:text-white outline-none"
            placeholder="Message..."
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            className="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded transition-colors"
          >
            <Send size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
