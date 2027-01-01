import { en as t } from "./en";
import { install } from "./install";
import { Landing } from "./landing";
export const metadata = {
  title: { absolute: "GrowthPilot: " + t.headline },
  description: t.intro,
  openGraph: { title: t.headline, description: t.intro, type: "website" },
};
export default function Page() {
  return <Landing site={install()} />;
}
