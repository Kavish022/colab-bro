"use client";

import { useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Collaboration from "@tiptap/extension-collaboration";
import Image from "@tiptap/extension-image";
import * as Y from "yjs";
import {
  Bold,
  Italic,
  List,
  Heading1,
  Quote,
  ImageIcon,
  Loader2,
} from "lucide-react";

interface EditorProps {
  ydoc: Y.Doc;
  documentId: string;
  canEdit: boolean;
  onEditorReady?: (getHtml: () => string) => void;
}

export default function Editor({
  ydoc,
  documentId,
  canEdit,
  onEditorReady,
}: EditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: canEdit,
      extensions: [
        StarterKit.configure({
          undoRedo: false,
        }),
        Placeholder.configure({
          placeholder: "Start typing your collaborative document here...",
        }),
        Collaboration.configure({
          document: ydoc,
        }),
        Image.configure({
          HTMLAttributes: {
            class: "rounded-lg max-w-full h-auto my-4",
          },
        }),
      ],
      onCreate: ({ editor: instance }) => {
        onEditorReady?.(() => instance.getHTML());
      },
      editorProps: {
        attributes: {
          class:
            "prose dark:prose-invert focus:outline-none max-w-none min-h-[500px] p-8 text-gray-800 dark:text-gray-200 leading-relaxed",
        },
      },
    },
    [ydoc, canEdit]
  );

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;

    setUploading(true);
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
        }),
      });

      if (!res.ok) throw new Error("Failed to get upload URL");
      const { signedUrl, publicUrl } = await res.json();

      const uploadRes = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });

      if (!uploadRes.ok) throw new Error("Upload to storage failed");
      editor.chain().focus().setImage({ src: publicUrl }).run();
    } catch (err) {
      console.error("[Image Upload]", err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  if (!editor) {
    return (
      <div className="p-8 text-gray-400 animate-pulse">Loading editor...</div>
    );
  }

  return (
    <div className="w-full bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden flex flex-col">
      {canEdit && (
        <div className="flex items-center gap-1 p-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 sticky top-0 z-10">
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBold().run()}
            isActive={editor.isActive("bold")}
            label="Bold"
          >
            <Bold size={18} />
          </ToolbarButton>

          <ToolbarButton
            onClick={() => editor.chain().focus().toggleItalic().run()}
            isActive={editor.isActive("italic")}
            label="Italic"
          >
            <Italic size={18} />
          </ToolbarButton>

          <ToolbarButton
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 1 }).run()
            }
            isActive={editor.isActive("heading", { level: 1 })}
            label="Heading 1"
          >
            <Heading1 size={18} />
          </ToolbarButton>

          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            isActive={editor.isActive("bulletList")}
            label="Bullet List"
          >
            <List size={18} />
          </ToolbarButton>

          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            isActive={editor.isActive("blockquote")}
            label="Blockquote"
          >
            <Quote size={18} />
          </ToolbarButton>

          <div className="h-5 w-px bg-gray-200 dark:bg-gray-700 mx-1" />

          <ToolbarButton
            onClick={() => fileInputRef.current?.click()}
            isActive={false}
            label="Insert Image"
          >
            {uploading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <ImageIcon size={18} />
            )}
          </ToolbarButton>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={handleImageUpload}
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto bg-white dark:bg-gray-800 cursor-text">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function ToolbarButton({
  onClick,
  isActive,
  label,
  children,
}: {
  onClick: () => void;
  isActive: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors ${
        isActive
          ? "bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300"
          : "text-gray-600 dark:text-gray-400"
      }`}
    >
      {children}
    </button>
  );
}
