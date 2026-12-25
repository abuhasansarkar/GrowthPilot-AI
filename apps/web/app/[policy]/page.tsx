import { notFound } from "next/navigation";
import { en } from "../en";
const pages = {
  privacy:
    "The public demo contains fictional profiles. The private workspace stores test account details, password hashes, sessions and team actions in local PostgreSQL. Anyone with local inbox access can read test links. Use a fictional email and a unique test password.",
  disconnect:
    "There are no live connections to revoke. This demo stores no WordPress or social access tokens.",
  deletion:
    "No provider data is collected in this preview. The demo records live in the local PostgreSQL volume. Contact the local project owner to request removal before sharing this environment.",
};
export default async function Policy({
  params,
}: {
  params: Promise<{ policy: string }>;
}) {
  const { policy } = await params;
  if (!Object.hasOwn(pages, policy)) notFound();
  const key = policy as keyof typeof pages;
  return (
    <main className="wrap py-12">
      <section className="panel">
        <h1>{en.links[key]}</h1>
        <p className="my-6">{pages[key]}</p>
        <a href="/">← Workspace overview</a>
      </section>
    </main>
  );
}
