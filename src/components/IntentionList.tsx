"use client";

import React, { useRef, useState } from "react";
import { Edit3, GripVertical, Plus, Trash2 } from "lucide-react";
import type { IntentionItem } from "@/lib/types";

export function IntentionList({
  items,
  selectedText,
  onSelect,
  onChangeItems,
  onAfterEditSelected,
  addButtonLabel = "Add",
}: {
  items: IntentionItem[];
  selectedText: string;
  onSelect: (item: IntentionItem) => void | Promise<void>;
  onChangeItems: (next: IntentionItem[]) => void;
  onAfterEditSelected?: (updated: IntentionItem) => void | Promise<void>;
  addButtonLabel?: string;
}) {
  const [newText, setNewText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Pointer-based grab & drag reorder state (works cleanly on Samsung touch + desktop mouse)
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragStateRef = useRef<{
    id: string;
    startY: number;
    currentOrder: IntentionItem[];
    orderChanged: boolean;
  } | null>(null);

  const persistOrder = async (ordered: IntentionItem[]) => {
    await fetch("/api/intentions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: ordered.map((i) => i.id) }),
    }).catch(() => {});
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    id: string
  ) => {
    if (editingId) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id,
      startY: e.clientY,
      currentOrder: items,
      orderChanged: false,
    };
    setDragId(id);
    setDragOffsetY(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    const deltaY = e.clientY - state.startY;
    const currentIdx = state.currentOrder.findIndex((i) => i.id === state.id);
    if (currentIdx === -1) return;

    // Check swap with previous item
    if (currentIdx > 0) {
      const prevItem = state.currentOrder[currentIdx - 1];
      const prevEl = rowRefs.current.get(prevItem.id);
      if (prevEl) {
        const rect = prevEl.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          const nextOrder = [...state.currentOrder];
          const [moved] = nextOrder.splice(currentIdx, 1);
          nextOrder.splice(currentIdx - 1, 0, moved);
          state.currentOrder = nextOrder;
          state.startY = e.clientY;
          state.orderChanged = true;
          onChangeItems(nextOrder);
          setDragOffsetY(0);
          return;
        }
      }
    }

    // Check swap with next item
    if (currentIdx < state.currentOrder.length - 1) {
      const nextItem = state.currentOrder[currentIdx + 1];
      const nextEl = rowRefs.current.get(nextItem.id);
      if (nextEl) {
        const rect = nextEl.getBoundingClientRect();
        if (e.clientY > rect.top + rect.height / 2) {
          const nextOrder = [...state.currentOrder];
          const [moved] = nextOrder.splice(currentIdx, 1);
          nextOrder.splice(currentIdx + 1, 0, moved);
          state.currentOrder = nextOrder;
          state.startY = e.clientY;
          state.orderChanged = true;
          onChangeItems(nextOrder);
          setDragOffsetY(0);
          return;
        }
      }
    }

    setDragOffsetY(deltaY);
  };

  const finishDrag = async () => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    setDragId(null);
    setDragOffsetY(0);
    if (state?.orderChanged) {
      await persistOrder(state.currentOrder);
    }
  };

  const handleGripKeyDown = async (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const target = e.key === "ArrowUp" ? idx - 1 : idx + 1;
    if (target < 0 || target >= items.length) return;
    const nextOrder = [...items];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(target, 0, moved);
    onChangeItems(nextOrder);
    await persistOrder(nextOrder);
  };

  const handleSaveEdit = async (item: IntentionItem) => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    setSavingId(item.id);
    try {
      const res = await fetch("/api/intentions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, text: trimmed }),
      });
      const json = await res.json();
      if (res.ok && json.intention) {
        const updated = json.intention as IntentionItem;
        onChangeItems(items.map((it) => (it.id === item.id ? updated : it)));
        setEditingId(null);
        if (selectedText === item.text && onAfterEditSelected) {
          await onAfterEditSelected(updated);
        }
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const next = items.filter((it) => it.id !== id);
    onChangeItems(next);
    await fetch(`/api/intentions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    setAdding(true);
    try {
      const res = await fetch("/api/intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const json = await res.json();
      if (res.ok && json.intention) {
        const created = json.intention as IntentionItem;
        onChangeItems([...items, created]);
        setNewText("");
        await onSelect(created);
      }
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        {items.map((item, idx) => {
          const selected = item.text === selectedText;
          const isDragging = dragId === item.id;
          return (
            <div
              key={item.id}
              ref={(el) => {
                if (el) rowRefs.current.set(item.id, el);
                else rowRefs.current.delete(item.id);
              }}
              style={
                isDragging
                  ? {
                      transform: `translateY(${dragOffsetY}px)`,
                    }
                  : undefined
              }
              className={`rounded-xl border p-3 transition-shadow ${
                selected
                  ? "border-[var(--accent)] bg-[var(--accent-dim)]"
                  : "border-[var(--border)] bg-[var(--bg)]"
              } ${
                isDragging
                  ? "relative z-20 ring-1 ring-[var(--accent)] shadow-lg opacity-95"
                  : ""
              }`}
            >
              {editingId === item.id ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    className="input-field text-sm min-h-[72px]"
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={savingId === item.id || !editDraft.trim()}
                      onClick={() => handleSaveEdit(item)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {savingId === item.id ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="btn-quiet text-xs py-1.5 px-2.5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, item.id)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishDrag}
                    onPointerCancel={finishDrag}
                    onKeyDown={(e) => handleGripKeyDown(e, idx)}
                    className="btn-quiet p-1 mt-0.5 touch-none cursor-grab active:cursor-grabbing text-[var(--muted)] shrink-0"
                    aria-label="Drag to reorder intention"
                    title="Drag to reorder (or use arrow keys)"
                  >
                    <GripVertical className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className="text-left flex-1 cursor-pointer py-0.5"
                  >
                    <span
                      className={`text-sm leading-relaxed ${
                        selected
                          ? "text-[var(--text)] font-medium"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {selected ? "● " : "○ "}
                      {item.text}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditDraft(item.text);
                      }}
                      className="btn-quiet p-1.5"
                      aria-label="Edit intention"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="btn-quiet p-1.5 hover:text-[var(--danger)]"
                      aria-label="Delete intention"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2 pt-1">
        <input
          type="text"
          className="input-field flex-1 text-sm"
          placeholder="When I notice [cue], I will [action]..."
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
        />
        <button
          type="submit"
          disabled={adding || !newText.trim()}
          className="btn-secondary whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {adding ? "Adding..." : addButtonLabel}
        </button>
      </form>
    </div>
  );
}
