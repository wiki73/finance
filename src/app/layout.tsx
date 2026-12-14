import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Траты — личный учёт расходов",
  description:
    "Простой и аккуратный учёт личных расходов: быстрые записи, сводка за месяц и структура трат по категориям.",
};

export const viewport: Viewport = {
  themeColor: "#f2f7f2",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
