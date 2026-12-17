import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Pulse Hub — Curated AI Models, Tooling & Research Radar",
  description:
    "Personal and small-team AI intelligence hub tracking model releases, MCP servers, trending repositories, and engineering guides with a 60-day rolling lifecycle.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
