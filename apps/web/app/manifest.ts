import type { MetadataRoute } from "next";
// Lets an owner put GrowthPilot on the home screen of a phone.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GrowthPilot",
    short_name: "GrowthPilot",
    description: "Plan, approve and measure marketing in one place.",
    start_url: "/workspace",
    display: "standalone",
    background_color: "#f3f6f5",
    theme_color: "#123033",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
