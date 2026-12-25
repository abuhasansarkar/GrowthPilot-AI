import "./globals.css";
import "./identity.css";
import type { ReactNode } from "react";
export const metadata = { title: "GrowthPilot · Workspace overview" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
