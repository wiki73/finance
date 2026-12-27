import type { Metadata, Viewport } from "next";

import { AppFrame } from "@/components/app-frame";

import "./globals.css";
import "./redesign.css";

const themeBootScript = `(function(){try{var t=window.localStorage.getItem("traty-theme");if(t!=="light"&&t!=="dark"){t="dark";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export const metadata: Metadata = {
  title: {
    default: "Траты — личные финансы",
    template: "%s · Траты",
  },
  description:
    "Личный финансовый трекер: доходы и расходы, чеки из Пятёрочки и накопления в одном приложении.",
  applicationName: "Траты",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Траты",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#070c09" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <AppFrame>{children}</AppFrame>
      </body>
    </html>
  );
}
