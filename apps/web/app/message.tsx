import type { ReactNode } from "react";
import { Navigation } from "lucide-react";
export function Message({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="page grid min-h-[70svh] place-content-center justify-items-center gap-4 text-center">
      <span className="avatar" aria-hidden>
        <Navigation fill="currentColor" size={18} />
      </span>
      <h1>{title}</h1>
      {children}
    </main>
  );
}
