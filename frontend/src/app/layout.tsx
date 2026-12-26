import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SlateSpeak — Interruptible AI Whiteboard Tutor",
  description:
    "Turn handwritten notes and PDFs into an interruptible, dual-board live whiteboard lesson.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
