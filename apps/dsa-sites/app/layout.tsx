import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Daily Stock Analysis",
  description: "A 股、港股与美股的智能分析、组合管理和风险监控工作台。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
