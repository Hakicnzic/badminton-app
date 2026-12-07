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
  const archivePlayers = useAppStore((s) => s.archivePlayers);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const visible = players.filter((p) => !p.archived);

  const togglePick = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };

  const add = () => {
    for (const name of splitNames(text)) addPlayer(name);
    setText("");
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-700">รายชื่อเพื่อน ({visible.length})</h2>
        {visible.length > 0 && !selecting && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setSelecting(true)}>
              เลือกเพื่อลบ
            </Button>
            {confirmAll ? (
              <>
                <Button
                  variant="danger"
                  className="!bg-rose-600 !text-white"
                  onClick={() => {
                    archivePlayers(visible.map((p) => p.id));
                    setConfirmAll(false);
                  }}
                >
                  ลบทั้ง {visible.length} ชื่อเลย
                </Button>
                <Button variant="ghost" onClick={() => setConfirmAll(false)}>
                  ยกเลิก
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setConfirmAll(true)}>
                ลบทุกชื่อ
              </Button>
            )}
          </div>
        )}
      </div>
      <Card className="space-y-3">
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none"
            placeholder="ชื่อเพื่อน (ใส่หลายชื่อคั่นด้วย , ได้)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <Button onClick={add} disabled={!text.trim()}>
            เพิ่ม
          </Button>
        </div>
        {selecting && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-2 text-sm">
            <span className="text-rose-900">เลือกแล้ว {picked.size} ชื่อ</span>
            <button
              type="button"
              className="text-rose-700 underline"
              onClick={() => setPicked(new Set(visible.map((p) => p.id)))}
            >
              เลือกทั้งหมด
            </button>
            <div className="ml-auto flex gap-2">
              <Button
                variant="danger"
                disabled={picked.size === 0}
                onClick={() => {
                  archivePlayers([...picked]);
                  stopSelecting();
                }}
              >
                ลบที่เลือก ({picked.size})
              </Button>
              <Button variant="ghost" onClick={stopSelecting}>
                เสร็จ
              </Button>
            </div>
          </div>
        )}
        {visible.length > 0 && selecting && (
          <ul className="flex flex-wrap gap-2">
            {visible.map((p) => {
              const on = picked.has(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePick(p.id)}
                    className={`rounded-full px-3 py-1.5 text-sm transition ${
                      on ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-rose-100"
                    }`}
                  >
                    {on ? "✓ " : ""}
                    {p.name}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {visible.length > 0 && !selecting && (
          <ul className="flex flex-wrap gap-2">
            {visible.map((p) =>
              editing === p.id ? (
                <li key={p.id} className="flex gap-1">
                  <input
                    autoFocus
                    className="w-32 rounded-lg px-2 py-1 text-sm ring-1 ring-pink-500 focus:outline-none"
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
        <p className="text-xs text-slate-400">แตะชื่อเพื่อแก้ไข · ลบแล้วประวัติการจับคู่ในก๊วนเก่ายังอยู่ เพิ่มชื่อเดิมกลับมาได้</p>
      </Card>
    </section>
  );
}
