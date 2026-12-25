import { notFound } from "next/navigation";
import { en } from "../en";
const pages = {
  privacy:
    "The public demo contains fictional profiles. The private workspace stores test account details, password hashes, sessions and team actions in local PostgreSQL. Anyone with local inbox access can read test links. Use a fictional email and a unique test password. Connecting a Facebook Page also stores the Page name and ID, granted scopes, expiry and encrypted access tokens in the same database. Connecting Search Console stores the property, an encrypted read-only grant and daily search totals. Website events store the time, the consent choice and the matching link, never form answers. With consent, a hashed random visitor ID is kept for about eight days.",
  disconnect:
    "In the Approval queue, Disconnect Page deletes the encrypted Facebook tokens held for that workspace. The Page name and ID remain in the connection and review records. Revoke Facebook access withdraws this app from the entire Facebook account, including other Pages. WordPress Application Passwords are never saved. Revoke them in your WordPress profile. In Insights, Disconnect search deletes the encrypted Search Console grant and keeps imported totals. Remove the app in your Google Account to withdraw access at Google.",
  deletion:
    "Records live in the local PostgreSQL volume, including Facebook Page details, encrypted tokens and delivery receipts if you connected a Page. Disconnect the Page first to delete its tokens. Contact the local project owner to request removal before sharing this environment.",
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
