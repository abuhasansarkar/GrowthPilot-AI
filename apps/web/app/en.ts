export const en = {
  headline: "Marketing your clients can sign off on",
  intro:
    "Plan four weeks from facts you have verified, get every post approved, schedule it once and see which posts bring quote requests.",
  demo: "Demo workspace",
  loop: "From one brief to a measured result",
  loopText:
    "Every step happens in the same workspace, so nobody chases files, screenshots or approvals.",
  steps: [
    [
      "Plan",
      "Describe the campaign in a sentence. You get four weeks of dated posts from your approved services.",
    ],
    [
      "Approve",
      "Reviewers comment, ask for changes or approve the exact version that will be sent.",
    ],
    [
      "Schedule",
      "Only approved posts can be scheduled. Pause everything at once if something looks wrong.",
    ],
    [
      "Measure",
      "See visits and quote requests for each post, along with your Google Search results.",
    ],
  ],
  profile: "Business profile",
  status: "System status",
  channels: "Seven channels, one approval",
  channelsText:
    "Write once from the same source, then adjust each post for the channel it goes to. In this local demo, every channel is a preview.",
  plansText:
    "Prices from the local billing demo. No card is asked for and nothing is charged.",
  retry: "Try again",
  disabled: "Live publishing is disabled",
  unavailable: "Workspace unavailable",
  refresh: "Refresh status",
  empty: "Not set",
  services: ["API", "PostgreSQL", "Redis", "Queue worker"],
  fields: ["Service", "Location", "Call to action", "Time zone", "Locale"],
  menu: {
    pricing: "Pricing",
    support: "Help",
    status: "Status",
    account: "Sign in",
  },
  more: {
    pricing: "Pricing",
    support: "Help",
    status: "Status",
    terms: "Terms",
  },
  questions: [
    [
      "Who is it for?",
      "Small businesses and agencies that run marketing for local service companies. Each client gets a separate workspace with its own team, facts and content.",
    ],
    [
      "Where does the content come from?",
      "From your own website and the facts you approve. Drafts follow a fixed structure and link to their source, so a reviewer can check every statement.",
    ],
    [
      "Can something go out without my approval?",
      "No. A post is sent only after its reviewer approves that exact version. Editing it later needs a new approval.",
    ],
    [
      "Do my clients need an account?",
      "Yes, a free one. They open the client portal from an email invitation and see only the posts assigned to them.",
    ],
    [
      "Does this version post to my real accounts?",
      "Not by default. Every channel runs as a preview or a simulation. The owner of an installation can connect a WordPress staging site and one Facebook test Page.",
    ],
  ],
  pricing: {
    title: "Pick a plan by how much you publish",
    intro:
      "Every plan has every feature. A larger plan gives you more credits for plans and drafts.",
    same: "The plans differ only in price and credits.",
    fits: {
      trial: "Enough to plan a campaign and write its first drafts.",
      solo: "For one business that posts a few times each week.",
      agency: "For steady work with several campaigns a month.",
    },
    included: [
      "Website scan and SEO audit",
      "Campaign planner and Ideas",
      "Approvals and client portal",
      "Calendar and automation",
      "Insights and lead tracking",
      "Workspace export",
    ],
    questions: [
      [
        "What uses a credit?",
        "Building a plan uses one credit, and so does regenerating a week. Writing the drafts uses one credit for each post. Editing, reviewing, scheduling and measuring are free.",
      ],
      [
        "Does each workspace need its own plan?",
        "Yes. Credits and billing belong to one workspace.",
      ],
      [
        "What happens after the trial?",
        "The workspace becomes read-only. You can still open it, export it or choose a plan. Nothing is deleted.",
      ],
      [
        "Can I change plans later?",
        "Yes. When you upgrade you pay the difference for the days that are left. A downgrade starts with the next billing period.",
      ],
      [
        "Do unused credits carry over?",
        "No. Each billing period starts with the full number of credits.",
      ],
      [
        "Will I be charged now?",
        "No. Billing is a local simulation in this version. It never asks for a card.",
      ],
    ],
  },
  help: {
    title: "Help",
    intro: "Short answers for the steps where people get stuck.",
    contact: "Still stuck?",
    contactText:
      "This local preview has no support inbox. Ask the person who runs this installation.",
    topics: [
      {
        title: "Getting started",
        items: [
          [
            "How do I set up a workspace?",
            "Create the workspace, add your website in Brand Hub and prove that you own it with a file or a DNS record. Run a scan, then approve at least one offer and one call to action. The planner uses only approved facts.",
          ],
          [
            "How do I plan a campaign?",
            "Open the planner and describe the campaign in a sentence, or press Ctrl K anywhere and type it there. Check the brief, choose the posting days and compile the plan.",
          ],
          [
            "How do I invite a client or a teammate?",
            "Open Settings and send an invitation. An editor plans and writes, a reviewer approves assigned posts and a viewer only reads.",
          ],
        ],
      },
      {
        title: "Approvals and delivery",
        items: [
          [
            "Why can I not schedule a post?",
            "The post needs an approval for its current version, and its channel must be connected to the approved account. Instagram, LinkedIn, Google Business, Threads and Pinterest can be simulated from Approvals but not scheduled yet.",
          ],
          [
            "A delivery says Check result. What now?",
            "The channel did not confirm whether the post went out. Look for it on the channel, then record what you found in Approvals. GrowthPilot never sends it twice by itself.",
          ],
          [
            "How do I stop everything?",
            "The owner can choose Pause all in the calendar. Nothing is sent until deliveries are resumed.",
          ],
        ],
      },
      {
        title: "Account and data",
        items: [
          [
            "Why am I asked for two-factor authentication?",
            "Owners must turn it on within seven days of signing up. Until then the owner pages stay locked.",
          ],
          [
            "How do I export or delete my data?",
            "The owner can export the workspace and request deletion in Billing. The workspace is erased seven days later, and the request can be withdrawn until then. To remove your own sign-in, use Delete account in Settings.",
          ],
          [
            "How do I leave a workspace?",
            "Open Settings and choose Leave workspace. An owner has to transfer ownership first.",
          ],
        ],
      },
    ],
  },
  statusPage: {
    intro: "A live check of this installation, repeated every five seconds.",
    parts: [
      "Answers every screen",
      "Keeps your data",
      "Holds the queue and sign-in limits",
      "Scans websites and sends scheduled posts",
    ],
    history: "Past incidents are not recorded in this version.",
  },
  links: {
    privacy: "Privacy",
    disconnect: "Disconnect",
    deletion: "Data deletion",
  },
};
