import type { Metadata, Viewport } from "next";
import { StoreHydration } from "@/components/StoreHydration";
import "./globals.css";

export const metadata: Metadata = {
  title: "จับคู่แบด",
  description: "จัดคู่ตีแบดมินตันกับเพื่อนให้ซ้ำหน้าน้อยที่สุด",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#059669",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <StoreHydration>{children}</StoreHydration>
      </body>
    </html>
  );
}
