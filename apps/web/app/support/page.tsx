import Link from "next/link";
import { install, texts } from "../install";
import { Questions, Site } from "../site";
export const metadata = { title: "Help" };
export default function Support() {
  const t = texts(install());
  return (
    <Site title={t.help.title} intro={t.help.intro}>
      <div className="grid gap-9">
        {t.help.topics.map(({ title, items }) => (
          <section key={title}>
            <h2 className="mb-3 text-xl!">{title}</h2>
            <Questions items={items} />
          </section>
        ))}
        <section className="card stack tight">
          <h2>{t.help.contact}</h2>
          <p>
            {t.help.contactText}{" "}
            <Link href="/status" className="link">
              See the system status
            </Link>
            .
          </p>
        </section>
      </div>
    </Site>
  );
}
