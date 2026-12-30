import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trackflix — The best series, checked off",
  description:
    "Discover and track great series across Netflix, Prime Video, HBO Max, Apple TV, Disney+ and Starz. Your marks and reviews, per user.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
