"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Plus, Search, Trash2 } from "lucide-react";

export interface DocSummary {
  id: string;
  title: string;
  role: string;
  updatedAt: string;
}

interface SidebarProps {
  documents: DocSummary[];
  currentDocId: string;
}

export default function Sidebar({ documents, currentDocId }: SidebarProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const filtered = documents.filter((d) =>
    d.title.toLowerCase().includes(query.toLowerCase())
  );

  const handleCreate = async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Untitled Document" }),
      });
      if (res.ok) {
        const { document } = await res.json();
        router.push(`/docs/${document.id}`);
        router.refresh();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    const res = await fetch(`/api/docs/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (id === currentDocId) {
        router.push("/");
      } else {
        router.refresh();
      }
    }
  };

  return (
    <aside className="w-64 shrink-0 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col">
      <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          Documents
        </span>
        <button
          type="button"
          onClick={handleCreate}
          disabled={creating}
          title="New Document"
          className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors"
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="p-2 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-900">
          <Search size={14} className="text-gray-400 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search docs..."
            className="w-full bg-transparent text-xs text-gray-800 dark:text-gray-200 outline-none"
          />
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 space-y-1">
        {filtered.map((doc) => {
          const isActive = doc.id === currentDocId;
          return (
            <Link
              key={doc.id}
              href={`/docs/${doc.id}`}
              className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm transition-colors ${
                isActive
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-medium"
                  : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/60"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={15} className="shrink-0 opacity-70" />
                <span className="truncate">{doc.title}</span>
              </div>
              {doc.role === "OWNER" && (
                <button
                  type="button"
                  onClick={(e) => handleDelete(e, doc.id)}
                  title="Delete document"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40 text-red-500 transition-opacity"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
