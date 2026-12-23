"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { IntentionList } from "@/components/IntentionList";
import type { IntentionItem } from "@/lib/types";

export default function IntentionsPage() {
  const [items, setItems] = useState<IntentionItem[]>([]);
  const [activeText, setActiveText] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/intentions").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/daily-state").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([intRes, dailyRes]) => {
        if (intRes?.intentions) setItems(intRes.intentions);
        if (dailyRes?.dailyIntentionText) setActiveText(dailyRes.dailyIntentionText);
      })
      .finally(() => setLoading(false));
  }, []);

  const selectActive = async (item: IntentionItem) => {
    setActiveText(item.text);
    await fetch("/api/daily-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dailyIntentionId: item.id,
        dailyIntentionText: item.text,
      }),
    });
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <Link href="/" className="btn-quiet text-xs pl-0">
            <ArrowLeft className="w-3.5 h-3.5" />
            Today
          </Link>
        </div>

        <section className="surface-card space-y-5">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              Daily intentions
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              Grab the handle to reorder, tap the pencil to edit, and select one for today. Synced across your tablet, phone, and widget.
            </p>
          </div>

          {loading ? (
            <p className="text-sm text-[var(--muted)] py-6 text-center">
              Loading intentions...
            </p>
          ) : (
            <IntentionList
              items={items}
              selectedText={activeText}
              onSelect={selectActive}
              onChangeItems={setItems}
              onAfterEditSelected={selectActive}
              addButtonLabel="Add intention"
            />
          )}
        </section>
      </div>
    </AppShell>
  );
}
