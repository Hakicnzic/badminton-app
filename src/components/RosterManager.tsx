"use client";

import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, splitNames } from "./ui";

/** The shared list of friends, reused for every session. */
export function RosterManager() {
  const players = useAppStore((s) => s.players);
  const addPlayer = useAppStore((s) => s.addPlayer);
  const renamePlayer = useAppStore((s) => s.renamePlayer);
  const archivePlayer = useAppStore((s) => s.archivePlayer);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const visible = players.filter((p) => !p.archived);

  const add = () => {
    for (const name of splitNames(text)) addPlayer(name);
    setText("");
  };

  return (
    <section className="space-y-3">
      <h2 className="font-semibold text-slate-700">รายชื่อเพื่อน ({visible.length})</h2>
      <Card className="space-y-3">
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            placeholder="ชื่อเพื่อน (ใส่หลายชื่อคั่นด้วย , ได้)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <Button onClick={add} disabled={!text.trim()}>
            เพิ่ม
          </Button>
        </div>
        {visible.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {visible.map((p) =>
              editing === p.id ? (
                <li key={p.id} className="flex gap-1">
                  <input
                    autoFocus
                    className="w-32 rounded-lg px-2 py-1 text-sm ring-1 ring-emerald-500 focus:outline-none"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        renamePlayer(p.id, editName);
                        setEditing(null);
                      }
                      if (e.key === "Escape") setEditing(null);
                    }}
                    onBlur={() => {
                      renamePlayer(p.id, editName);
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <li
                  key={p.id}
                  className="flex items-center gap-1 rounded-full bg-slate-100 py-1 pr-1 pl-3 text-sm"
                >
                  <button
                    type="button"
                    title="แก้ชื่อ"
                    onClick={() => {
                      setEditing(p.id);
                      setEditName(p.name);
                    }}
                  >
                    {p.name}
                  </button>
                  <button
                    type="button"
                    className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-rose-600"
                    title="ซ่อนจากรายชื่อ"
                    aria-label={`ซ่อน ${p.name}`}
                    onClick={() => archivePlayer(p.id, true)}
                  >
                    ×
                  </button>
                </li>
              ),
            )}
          </ul>
        )}
        <p className="text-xs text-slate-400">แตะชื่อเพื่อแก้ไข · ประวัติการจับคู่ในก๊วนเก่ายังอยู่แม้ซ่อนชื่อ</p>
      </Card>
    </section>
  );
}
