export const en = {
  headline: "A month of marketing, cleared for takeoff",
  intro:
    "GrowthPilot plans four weeks of posts and articles from facts your client has confirmed. Nothing leaves until the right person approves that exact version.",
  demo: "Demo workspace",
  home: {
    how: "How it works",
    sites: "Channels",
    see: "See how it works",
    start: "Start free",
    trial: "7-day trial, no card needed",
    skip: "Skip to the content",
    scene:
      "A lighthouse harbor at dawn. Paper planes wait on a pier for approval, and each island in the bay is a channel.",
    // The card that a visitor can approve. The business is fictional.
    sample: {
      title: "Sample post for Harbor Wash",
      hint: "Try it. Approve the post and it leaves the pier.",
      waiting: "Waiting for approval",
      approved: "Approved",
      held: "Held",
      approve: "Approve",
      change: "Ask for changes",
      next: "Next post",
      again: "Start over",
      version: "Version",
      // {when} is the planned time.
      left: "Approved and on its way. In the app it would leave on {when}.",
      done: "All three are out. Nothing left without your approval.",
      // {old} and {new} are version numbers.
      redo: "Version {old} can no longer go out. Version {new} is waiting.",
      posts: [
        {
          channel: "Facebook",
          version: 3,
          when: "Tuesday at 10:00",
          text: "Planning a driveway clean? Start at the street, walk up to the garage and note any cracks or loose edges.",
          revised:
            "Before you ask for a driveway quote, walk from the street to the garage. Note every crack and loose edge.",
        },
        {
          channel: "WordPress",
          version: 2,
          when: "Thursday at 10:00",
          text: "How to prepare for a driveway cleaning quote: the surface, the edges and two useful photos.",
          revised:
            "Your driveway quote, step by step: what to measure, what to photograph and what to ask.",
        },
        {
          channel: "Instagram",
          version: 1,
          when: "Tuesday at 10:00",
          text: "One photo from the street. One close-up of the stains. That is all you need to ask for a quote.",
          revised:
            "Two photos are enough for a quote: the whole driveway from the street, then the worst stain up close.",
        },
      ],
    },
    plan: {
      title: "Describe the campaign once",
      text: "Write it the way you would tell a colleague. You get four weeks of dated posts, built only from services and offers your client has confirmed.",
      label: "Your brief",
      brief:
        "Four weeks for Harbor Wash. Two articles and six posts about driveway cleaning. Tuesdays and Thursdays at 10.",
      result: "Your four weeks",
      week: "Week",
      days: ["Tuesday", "Thursday"],
      weeks: [
        [
          ["Facebook", "Before you ask"],
          ["WordPress", "Quote guide"],
        ],
        [
          ["Instagram", "Two photos"],
          ["Facebook", "Know your surface"],
        ],
        [
          ["Google Business", "Book a visit"],
          ["Instagram", "Mark the edges"],
        ],
        [
          ["WordPress", "Stain checklist"],
          ["LinkedIn", "For site managers"],
        ],
      ],
    },
    approve: {
      title: "The client signs off on the exact version",
      text: "Reviewers comment, ask for changes or approve in their own portal. Change one word afterwards and the approval is gone until someone looks again.",
      label: "Change a word in this approved post",
      post: "Planning a driveway clean? Start at the street, walk up to the garage and note any cracks or loose edges.",
      approved: "Version {v} is approved. This exact text may go out.",
      lost: "The text changed, so the approval is gone. Version {v} has to be approved.",
      button: "Approve version {v}",
    },
    schedule: {
      title: "Set the times once",
      text: "Only approved posts can be scheduled, each in the client's own time zone. If something looks wrong, one button holds everything that has not left.",
      next: "Next departures",
      pause: "Pause all",
      resume: "Resume",
      ready: "Scheduled",
      paused: "Paused",
      running: "Posts leave at their time.",
      stopped: "Nothing leaves until you resume.",
      items: [
        ["Facebook", "Before you ask", "Tue 10:00"],
        ["WordPress", "Quote guide", "Thu 10:00"],
        ["Facebook", "Know your surface", "Thu 10:00"],
      ],
    },
    measure: {
      title: "See which post brought the quote request",
      text: "Links in your posts are tracked. You see visits and quote requests for each post next to your Google Search results, and your client gets a report they can open.",
      caption: "Quote requests by post",
      note: "Sample data",
      columns: ["Post", "Visits", "Quote requests"],
      rows: [
        ["WordPress", "Quote guide", 214, 9],
        ["Facebook", "Before you ask", 131, 5],
        ["Google Business", "Book a visit", 88, 4],
        ["Instagram", "Two photos", 97, 2],
      ],
    },
    record: {
      title: "Stop hunting for the yes",
      text: "The draft is in a document, the feedback is in an email and the approval was a reply in a chat. GrowthPilot keeps every version, comment and approval on the post itself.",
      scraps: [
        ["Document", "October posts FINAL v7"],
        ["Email", "Re: Re: Re: which version?"],
        ["Chat", "looks good to me!"],
        ["Screenshot", "IMG_2041.png"],
      ],
      post: "Before you ask for a driveway quote",
      history: [
        ["Version 1", "Drafted from the confirmed service page"],
        ["Comment", "Please leave out the price"],
        ["Version 2", "Changes made, sent for review"],
        ["Approved", "Version 2, by the client"],
      ],
    },
    board: {
      columns: ["Channel", "What it gets", "Status"],
      gets: {
        WordPress: "Article",
        Facebook: "Post with a link or photo",
        Instagram: "Image and caption",
        LinkedIn: "Member or company post",
        "Google Business": "Update with a button",
        Threads: "Short post",
        Pinterest: "Pin with a link",
      },
    },
    screens: {
      title: "A separate workspace for every client",
      text: "Each client has its own team, facts, calendar and results. You see all of them in one portfolio. These are real screens with demo data.",
      tabs: [
        [
          "desk",
          "CMO desk",
          "Risks, results and the plan for the next seven days.",
        ],
        [
          "calendar",
          "Calendar",
          "Drag a post to another day, or hold everything at once.",
        ],
        [
          "report",
          "Client report",
          "Your logo and colors, and a link that ends when you choose.",
        ],
        [
          "portfolio",
          "Portfolio",
          "Every client on one page. Workspaces with a risk come first.",
        ],
      ],
    },
    rules: {
      title: "What GrowthPilot will not do",
      text: "These are limits in the product, not settings that someone can forget.",
      items: [
        [
          "Send a version nobody approved",
          "An approval belongs to one version and one account. Change either and it has to be approved again.",
        ],
        [
          "Make up a claim",
          "Drafts link to the fact they came from. No invented prices, reviews or guarantees.",
        ],
        [
          "Post the same thing twice",
          "If a channel does not confirm a delivery, a person checks it first. It is never repeated blindly.",
        ],
        [
          "Mix up your clients",
          "Facts, drafts, files and results stay inside the workspace they belong to.",
        ],
      ],
    },
    plans: "Start free, then pay by how much you publish",
    compare: "Compare plans and read how credits work",
    soon: "Planned work. None of it is part of a plan today.",
    faq: "Common questions",
    last: "Your first four weeks could be planned today",
    lastText:
      "Add a website, confirm what is true and describe the campaign. You decide what leaves.",
  },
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
  services: [
    "Website and app",
    "Database",
    "Sign-in and queue",
    "Background work",
  ],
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
      "What happens when somebody asks for a quote?",
      'The request from your form arrives in GrowthPilot with a photo and the answer to "How did you find us?". You get an alert, and a reminder while nobody has answered. After the job you ask for a Google review from your own phone. Only you see names and numbers.',
    ],
    [
      "Do my clients need an account?",
      "Yes, a free one. They open the client portal from an email invitation and see only the posts assigned to them.",
    ],
    [
      "Does this version post to my real accounts?",
      "Not by default. Every channel runs as a preview or a simulation. The owner of an installation can connect a website and one Facebook test Page.",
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
      "Quote form with an alert on every request",
      "Google reviews and emails to past customers",
      "Insights and where your customers came from",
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
        "How many workspaces can I have?",
        "One during the free trial. As soon as you pay for a plan you can add more, each with its own plan. Every account gets one free trial.",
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
      "Protects sign-in and lines up the work",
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
