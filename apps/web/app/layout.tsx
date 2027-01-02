import "@fontsource-variable/figtree";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
export function generateMetadata(): Metadata {
  const address = process.env.APP_URL;
  return {
    // A link that somebody shares needs the full address of its picture.
    ...(address && { metadataBase: new URL(address) }),
    title: { default: "GrowthPilot", template: "%s · GrowthPilot" },
    description:
      "Plan, approve, schedule and measure marketing for every client in one place.",
  };
}
export const viewport: Viewport = { themeColor: "#123033" };
export default async function Layout({ children }: { children: ReactNode }) {
  // The script nonce exists only while a request is answered, so no page is static.
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
