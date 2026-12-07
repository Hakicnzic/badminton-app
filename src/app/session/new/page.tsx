"use client";

import Link from "next/link";
import { NewSessionForm } from "@/components/NewSessionForm";

export default function NewSessionPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
      <header className="flex items-center gap-3 pt-2">
        <Link href="/" className="text-slate-500 hover:text-slate-800" aria-label="กลับ">
          ←
        </Link>
        <h1 className="text-xl font-bold">สร้างก๊วนใหม่</h1>
      </header>
      <NewSessionForm />
    </main>
  );
}
