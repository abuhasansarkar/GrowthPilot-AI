import type { ReactNode } from "react";
import Link from "next/link";
import { Navigation } from "lucide-react";
import { en as t } from "./en";
export function SiteHeader({ dark }: { dark?: boolean }) {
  return (
    <header className={dark ? "bg-[#0f3a38] text-white" : "site-head"}>
      <div className="wrap top">
        <Link
          href="/"
          className={"brandmark" + (dark ? " hero-mark" : "")}
          aria-label="GrowthPilot home"
        >
          <span>
            <Navigation aria-hidden size={18} fill="currentColor" />
          </span>
          <b>GrowthPilot</b>
        </Link>
        <nav aria-label="Main" className="site-nav">
          {Object.entries(t.menu).map(([url, label]) => (
            <Link key={url} href={"/" + url}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
export function SiteFooter() {
  return (
    <footer className="wrap site-foot">
      {Object.entries({ ...t.more, ...t.links }).map(([url, label]) => (
        <Link key={url} href={"/" + url}>
          {label}
        </Link>
      ))}
    </footer>
  );
}
export function Site({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <div className="public">
      <SiteHeader />
      <main className="wrap pt-10">
        <h1 className="big">{title}</h1>
        {intro ? <p className="sub">{intro}</p> : <div className="mb-6" />}
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
export function Questions({
  items,
}: {
  items: readonly (readonly string[])[];
}) {
  return (
    <div className="card faq">
      {items.map(([question, answer]) => (
        <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}
