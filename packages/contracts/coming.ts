// Planned work. Nothing here can be clicked, bought or connected yet.
export const coming: readonly {
  group: string;
  items: readonly (readonly [name: string, text: string])[];
}[] = [
  {
    group: "More websites",
    items: [
      [
        "Squarespace",
        "It has no public interface for blog posts. Until it does, export the approved HTML and paste it.",
      ],
      ["HubSpot CMS", "Blog drafts and publishing."],
      ["Joomla and Drupal", "Article drafts and publishing."],
      ["GoHighLevel", "Blog drafts and lead stages for agencies."],
    ],
  },
  {
    group: "More channels",
    items: [
      ["Short video", "TikTok, Instagram Reels and YouTube Shorts."],
      ["Email campaigns", "Newsletters to contacts who agreed to them."],
      ["WhatsApp and SMS", "Replies and reminders after written consent."],
      ["Google reviews", "Review requests and approved replies."],
    ],
  },
  {
    group: "Better measurement",
    items: [
      ["Google Analytics 4", "Visits and conversions next to your leads."],
      ["Ad costs", "Daily costs from Google Ads and Meta Ads without a file."],
      ["AI search", "How often AI answers mention the business."],
      ["Bookings", "Appointments as a result of a post."],
      ["More currencies", "Plans and reports outside US dollars."],
    ],
  },
];
