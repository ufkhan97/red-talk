import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Red Talk",
  description: "Voice call interface for OpenClaw AI assistants",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
