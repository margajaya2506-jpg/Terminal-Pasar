import type { Metadata, Viewport } from "next";
import { APP_CONFIG } from "@/config/app.config";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_CONFIG.name, template: `%s · ${APP_CONFIG.name}` },
  description: APP_CONFIG.description,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d12" },
    { media: "(prefers-color-scheme: light)", color: "#f4f6f9" },
  ],
};

/** Terapkan tema tersimpan sebelum paint pertama (tanpa kedip). Default: dark. */
const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  APP_CONFIG.storageKeys.theme,
)});var d=t!=="light";var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";}catch(_){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="dark" style={{ colorScheme: "dark" }} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="overflow-hidden">{children}</body>
    </html>
  );
}
