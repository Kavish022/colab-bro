"use client";

import { History as HistoryIcon, RotateCcw, Plus } from "lucide-react";

export interface VersionItem {
  id: string;
  summary: string;
  createdAt: string;
  author: {
    id: string;
    name: string;
  };
}

interface VersionHistoryProps {
  versions: VersionItem[];
  canEdit: boolean;
  onCreateSnapshot: () => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
}

export default function VersionHistory({
  versions,
  canEdit,
  onCreateSnapshot,
  onRestoreVersion,
}: VersionHistoryProps) {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HistoryIcon size={16} className="text-purple-600" />
          <span className="font-bold text-sm dark:text-white">History</span>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => void onCreateSnapshot()}
            title="Save snapshot"
            className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 hover:opacity-90"
          >
            <Plus size={12} />
            Snapshot
          </button>
        )}
      </div>

      <div className="p-3 overflow-y-auto space-y-3">
        {versions.length === 0 ? (
          <p className="text-xs text-gray-400">No snapshots saved yet.</p>
        ) : (
          versions.map((item) => (
            <div
              key={item.id}
              className="text-xs border-l-2 border-blue-500 pl-2.5 flex items-start justify-between gap-2"
            >
              <div>
                <div className="font-semibold text-gray-800 dark:text-gray-200">
                  {item.summary}
                </div>
                <div className="text-gray-400">
                  {item.author.name} •{" "}
                  {new Date(item.createdAt).toLocaleString()}
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void onRestoreVersion(item.id)}
                  title="Restore this version"
                  className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 hover:text-blue-600 shrink-0"
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
