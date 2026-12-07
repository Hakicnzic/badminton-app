import type { Metadata, Viewport } from "next";
import { StoreHydration } from "@/components/StoreHydration";
import "@fontsource-variable/noto-sans-thai";
import "./globals.css";

export const metadata: Metadata = {
  title: "จับคู่แบด",
  description: "จัดคู่ตีแบดมินตันกับเพื่อนให้ซ้ำหน้าน้อยที่สุด",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ec4899",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-sky-50 bg-fixed text-slate-900 antialiased">
        <StoreHydration>{children}</StoreHydration>
      </body>
    </html>
  );
}
