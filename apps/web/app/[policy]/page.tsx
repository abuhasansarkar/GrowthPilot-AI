import { notFound } from "next/navigation";
import { en } from "../en";
import { install } from "../install";
import { Site } from "../site";
import { policies } from "../policies";
const labels = { terms: en.more.terms, ...en.links };
export async function generateMetadata({
  params,
}: {
  params: Promise<{ policy: string }>;
}) {
  const { policy } = await params;
  return Object.hasOwn(labels, policy)
    ? { title: labels[policy as keyof typeof labels] }
    : {};
}
export default async function Policy({
  params,
}: {
  params: Promise<{ policy: string }>;
}) {
  const { policy } = await params;
  if (!Object.hasOwn(labels, policy)) notFound();
  const key = policy as keyof typeof labels;
  const site = install();
  const draft =
    site.live && !site.reviewed && ["terms", "privacy"].includes(key);
  return (
    <Site title={labels[key]}>
      {draft && (
        <p role="note" className="banner warn max-w-3xl">
          Draft. This text has not been checked by a lawyer yet.
        </p>
      )}
      <div className="card grid max-w-3xl gap-5">
        {policies(site)[key].map(([title, text]) => (
          <section key={title}>
            <h2 className="mb-1 text-[17px]!">{title}</h2>
            <p className="text-[15.5px]!">{text}</p>
          </section>
        ))}
      </div>
    </Site>
  );
}
