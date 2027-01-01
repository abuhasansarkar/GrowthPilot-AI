export const en = {
  headline: "A month of marketing, cleared for takeoff",
  intro:
    "GrowthPilot plans and drafts four weeks of posts for a local service business. Nothing goes out without your yes, and you hear about it at once when somebody asks for a quote.",
  demo: "Demo workspace",
  home: {
    how: "How it works",
    win: "Win customers",
    inside: "Look inside",
    start: "Start free",
    trial: "No card needed, nothing to cancel",
    logos: "Plans posts for",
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
      turn: "Now with your own posts:",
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
      title: "See your first month",
      text: "Type what you do and where. Your first four weeks take shape while you type.",
      service: "What do you do?",
      city: "Where?",
      // Shown until the visitor types something.
      example: { service: "Driveway cleaning", city: "Tampa" },
      result: "The first four weeks",
      week: "Week",
      days: ["Tue", "Thu"],
      // {Service} starts a sentence, {service} stands inside one and {in} is " in Tampa" or nothing.
      weeks: [
        [
          ["Facebook", "Before you book {service}"],
          ["WordPress", "{Service}{in}: how it works"],
        ],
        [
          ["Instagram", "{Service}, step by step"],
          ["Facebook", "How to get ready for {service}"],
        ],
        [
          ["Google Business", "Three questions about {service}"],
          ["Instagram", "Two photos for a clear quote"],
        ],
        [
          ["WordPress", "A checklist for {service}"],
          ["LinkedIn", "{Service} for businesses{in}"],
        ],
      ],
      note: "A sample made from your words. In the app every draft is built from facts that you have confirmed.",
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
    customers: {
      title: "Somebody asks for a quote. Now it counts.",
      text: "Likes do not pay the bills. GrowthPilot stays with the request, from the first question to the Google review.",
      note: "An example with a fictional business.",
      steps: [
        {
          id: "ask",
          when: "Monday, 6:42 PM",
          title: "The request comes in",
          text: "Through your own form, as a link, a button or inside your website. With a photo and the answer to “How did you find us?”.",
        },
        {
          id: "alert",
          when: "A moment later",
          title: "You know about it",
          text: "You get an alert, then up to three reminders while nobody has answered.",
        },
        {
          id: "won",
          when: "Friday",
          title: "You win the job",
          text: "Note the value once. You see which post and which channel brought it.",
        },
        {
          id: "review",
          when: "After the job",
          title: "You ask for the review",
          text: "The message is ready, and you send it from your own phone. Nobody with a finished job is forgotten.",
        },
        {
          id: "return",
          when: "Next spring",
          title: "You bring them back",
          text: "An email to past customers who agreed to it. Each one has a link that stops them.",
        },
      ],
      ask: {
        rows: [
          ["What", "Driveway cleaning"],
          ["Where", "Tampa, 2 cars wide"],
        ],
        photo: "1 photo",
        found: "Found you on Facebook",
      },
      alert: {
        title: "New quote request",
        text: "Driveway cleaning in Tampa",
        label: "Reminders after",
        after: ["1 hour", "1 day", "3 days"],
      },
      won: {
        state: "Won",
        value: "$480",
        from: "Before you book driveway cleaning",
      },
      review: {
        text: "Hi Anna, thank you for choosing Harbor Wash. Would you share your experience in a Google review?",
        action: "Open in my messages",
      },
      return: {
        subject: "Your driveway after the winter",
        text: "If something needs attention, answer this email. A photo helps.",
        stop: "Stop these emails",
      },
      proof: {
        value: "47%",
        text: "of US consumers will not use a business that has fewer than 20 reviews.",
        source: "BrightLocal, 2026",
        url: "https://www.brightlocal.com/research/local-consumer-review-survey/",
      },
    },
    board: {
      websites: "Your website can run on",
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
      title: "Look inside before you sign up",
      text: "These are real screens with demo data.",
      choose: "Show it for",
      for: [
        {
          name: "My business",
          tabs: [
            [
              "requests",
              "Quote requests",
              "Every request in one list, with the photo and how long it has been waiting.",
            ],
            [
              "photo",
              "Photo to post",
              "One or two photos from the job become a draft for each channel.",
            ],
            [
              "reviews",
              "Google reviews",
              "Everybody with a finished job is on the list. You send the message from your own phone.",
            ],
            [
              "sources",
              "Where customers came from",
              "One page a month: sources, won jobs, costs and at most three next steps.",
            ],
          ],
        },
        {
          name: "My clients",
          tabs: [
            [
              "portfolio",
              "Portfolio",
              "Every client on one page. Workspaces with a risk come first.",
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
              "desk",
              "CMO desk",
              "Risks, results and the plan for the next seven days.",
            ],
          ],
        },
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
    included: {
      title: "Every tool is in every plan",
      text: "The free week has all of them too. Plans differ only in how much you publish.",
      groups: [
        [
          "Plan and write",
          [
            "Website scan with an SEO check",
            "Four-week campaign planner",
            "Idea board",
            "Photo to post",
            "A text made for each channel",
            "Facts that link to their source",
          ],
        ],
        [
          "Approve and publish",
          [
            "Client portal with comments",
            "Approval of the exact version",
            "Reminder and a second approver",
            "Calendar in each client's time zone",
            "Pause all with one button",
            "A record of every delivery",
          ],
        ],
        [
          "Win customers",
          [
            "Quote form for any website",
            "Alerts and reminders",
            "Google review requests",
            "Emails to past customers",
            "Sales pipeline",
            "Workflow builder",
          ],
        ],
        [
          "Know what works",
          [
            "A tracked link for every post",
            "Where customers came from",
            "Reports with your logo",
            "Weekly email to your client",
            "Ad costs and profit",
            "CMO desk with next steps",
          ],
        ],
      ],
    },
    plans: "Try everything for 7 days. Then pick one of two plans.",
    per: "a month for one workspace",
    // {posts} is the number of credits that are left after one plan.
    credits:
      "{credits} credits: one four-week plan and up to {posts} drafts a month",
    free: {
      title: "7 days free",
      items: [
        "No card needed",
        "One workspace with every tool and 12 credits",
        "Afterwards it becomes read-only. Nothing is deleted",
        "Export your work at any time",
      ],
    },
    worth: {
      title: "What is one job worth to you?",
      label: "Value of one job",
      // {months} is a number of months.
      months: "pays for {months} of Solo.",
      one: "One extra job",
      note: "Nobody can promise you that job. Here you can see whether a post brought it.",
    },
    compare: "Compare plans and read how credits work",
    soon: "Planned work. None of it is part of a plan today.",
    faq: "Before you start",
    last: "Your first four weeks could be planned today",
    // Used when the visitor has typed a business on this page.
    lastOwn: "Four weeks for {business} could be planned today",
    lastText:
      "Create a workspace, confirm what is true about the business and describe the campaign. You decide what goes out.",
    kept: "We fill in what you typed above.",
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
      "How much work is it for me?",
      "You confirm what is true about your business once. Then you describe a campaign in a sentence, read the drafts and approve them. You can change every text.",
    ],
    [
      "What happens after the 7 days?",
      "The workspace becomes read-only. You can still open it, export it or choose a plan. Nothing is deleted, and nothing is charged unless you chose a plan.",
    ],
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
