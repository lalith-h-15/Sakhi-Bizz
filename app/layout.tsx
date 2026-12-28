import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LanguageProvider } from "@/components/language";
import { isLanguage, LANGUAGE_COOKIE } from "@/lib/languages";
import "./globals.css";

export const metadata: Metadata = {
  title: "SakhiBiz",
  description: "Speak your orders, payments and expenses",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#14493f" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const saved = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  const language = isLanguage(saved) ? saved : null;
  return (
    <html lang={language ?? "kn"}>
      <body>
        <LanguageProvider initial={language}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
