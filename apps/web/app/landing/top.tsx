"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Navigation } from "lucide-react";
import { en } from "../en";
import type { Install } from "../install";
import { Start } from "../start";
import css from "./landing.module.css";
// Clear over the harbor, solid once the page moves.
export function Top({ site }: { site: Install }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const check = () => setSolid(scrollY > 30);
    check();
    addEventListener("scroll", check, { passive: true });
    return () => removeEventListener("scroll", check);
  }, []);
  const t = en.home,
    // The button itself says Sign in when nobody can register.
    closed = site.live && site.invite && !site.support;
  return (
    <header className={css.top} data-solid={solid || undefined}>
      <a className={css.skip} href="#content">
        {t.skip}
      </a>
      <div>
        <Link
          href="/"
          className={"brandmark " + css.brand}
          aria-label="GrowthPilot home"
        >
          <span>
            <Navigation aria-hidden size={18} fill="currentColor" />
          </span>
          <b>GrowthPilot</b>
        </Link>
        <nav aria-label="Main">
          <a href="#how">{t.how}</a>
          <a href="#channels">{t.sites}</a>
          <Link href="/pricing">{en.menu.pricing}</Link>
          <Link href="/support">{en.menu.support}</Link>
          {!closed && (
            <Link href="/account" className={css.sign}>
              {en.menu.account}
            </Link>
          )}
        </nav>
        <Start site={site} className={css.small!} label={t.start} />
      </div>
    </header>
  );
}
