import { QuoteScreen } from "./screen";
// The address is private to the business and its visitors, not a search result.
export const metadata = {
  title: "Ask for a quote",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ key }, query] = await Promise.all([params, searchParams]);
  return <QuoteScreen form={key} framed={query.embed === "1"} />;
}
