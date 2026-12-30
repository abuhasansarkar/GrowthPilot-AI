import "@fontsource-variable/figtree";
import "./globals.css";
import type { ReactNode } from "react";
import { connection } from "next/server";
export const metadata = {
  title: { default: "GrowthPilot", template: "%s · GrowthPilot" },
  description:
    "Plan, approve, schedule and measure marketing for every client in one place.",
};
export default async function Layout({ children }: { children: ReactNode }) {
  // The script nonce exists only while a request is answered, so no page is static.
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
