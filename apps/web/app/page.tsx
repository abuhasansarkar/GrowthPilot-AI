import type { Metadata } from "next";
import { en as t } from "./en";
import { install } from "./install";
import { Landing } from "./landing";
export function generateMetadata(): Metadata {
  const title = t.headline,
    description = t.intro,
    address = process.env.APP_URL;
  return {
    // A link that somebody shares needs the full address of the picture.
    ...(address && { metadataBase: new URL(address) }),
    title: { absolute: "GrowthPilot: " + title },
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "GrowthPilot",
      images: [
        { url: "/share.jpg", width: 1200, height: 630, alt: t.home.scene },
      ],
    },
    twitter: { card: "summary_large_image" },
  };
}
export default function Page() {
  return <Landing site={install()} />;
}
