"use client";

import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card } from "./ui";

/** Data lives only in this browser, so offer a file backup. */
export function DataBackup() {
  const importData = useAppStore((s) => s.importData);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  const exportFile = () => {
    const { players, sessions } = useAppStore.getState();
    const blob = new Blob([JSON.stringify({ players, sessions }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `badminton-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (!confirm("นำเข้าข้อมูลนี้แทนข้อมูลปัจจุบันทั้งหมด?")) return;
      importData(data);
      setMessage("นำเข้าข้อมูลเรียบร้อย");
    } catch {
      setMessage("อ่านไฟล์ไม่ได้ — ต้องเป็นไฟล์ที่ส่งออกจากแอปนี้");
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="font-semibold text-slate-700">สำรองข้อมูล</h2>
      <Card className="space-y-2">
        <p className="text-sm text-slate-500">
          ข้อมูลเก็บไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น ส่งออกเป็นไฟล์ไว้เพื่อย้ายเครื่องหรือกันข้อมูลหาย
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportFile}>
            ส่งออกไฟล์
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            นำเข้าไฟล์
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </div>
        {message && <p className="text-sm text-emerald-700">{message}</p>}
      </Card>
    </section>
  );
}
