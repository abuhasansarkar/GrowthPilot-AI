// Fills a running local app with three demo businesses through its own API.
import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { day, type Brief, type Library } from "../packages/contracts/planner";
import type { QueueData, Review } from "../packages/contracts/review";
import type { Studio } from "../packages/contracts/studio";
import type { Hub } from "../packages/contracts/hub";
import type { Summary } from "../packages/contracts/access";
import type { Idea, Stage } from "../packages/contracts/tools";
import { customers } from "./demo-customers";
import { growth } from "./demo-growth";

const app = process.env.APP_URL ?? "";
if (
  process.env.APP_ENV !== "local" ||
  process.env.DEMO_ENABLED !== "true" ||
  process.env.LIVE_PUBLISH_ENABLED !== "false" ||
  new URL(app).hostname !== "127.0.0.1"
)
  throw Error("Demo data needs the local app with DEMO_ENABLED=true");
const inbox = "http://127.0.0.1:58025/api/v1/";
const file = ".local/demo-accounts.json";
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Login = { role: string; email: string; password: string };
class Person {
  private jar = new Map<string, string>();
  constructor(
    readonly email: string,
    readonly password: string,
  ) {}
  async send(path: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await fetch(new URL(path, app), {
        ...init,
        redirect: "manual",
        headers: {
          origin: app,
          cookie: [...this.jar].map(([k, v]) => k + "=" + v).join("; "),
          ...init.headers,
        },
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const at = pair.indexOf("=");
        this.jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      if (res.status !== 429) return res;
      await pause((Number(res.headers.get("retry-after")) || 10) * 1000 + 500);
    }
    throw Error("Rate limit persisted at " + path);
  }
  async get<T>(path: string) {
    return this.read<T>("GET " + path, await this.send(path));
  }
  async post<T = { id: string }>(path: string, body: object) {
    return this.write<T>("POST", path, body);
  }
  async write<T>(method: string, path: string, body: object, headers = {}) {
    const res = await this.send(path, {
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    });
    return this.read<T>(method + " " + path, res);
  }
  private async read<T>(name: string, res: Response) {
    const text = await res.text();
    if (!res.ok) throw Error(name + " " + res.status + " " + text);
    return (text ? JSON.parse(text) : null) as T;
  }
  async signIn() {
    const { email, password } = this;
    await this.post("/api/auth/sign-in/email", { email, password });
  }
  async signUp(name: string) {
    const { email, password } = this;
    await this.post("/api/auth/sign-up/email", { name, email, password });
    await this.send(await link(email, "Verify"));
    await this.signIn();
  }
}
// The newest matching message in the local inbox.
async function link(address: string, subject: string) {
  for (let i = 0; i < 40; i++) {
    const { messages } = (await (
      await fetch(inbox + "messages?limit=50")
    ).json()) as {
      messages: { ID: string; Subject: string; To: { Address: string }[] }[];
    };
    const found = messages.find(
      (m) => m.To[0]?.Address === address && m.Subject.includes(subject),
    );
    if (found) {
      const { Text } = (await (
        await fetch(inbox + "message/" + found.ID)
      ).json()) as { Text: string };
      const url = Text.match(/http:\/\/127\.0\.0\.1:\d+\/\S+/)?.[0];
      if (url) return url;
    }
    await pause(300);
  }
  throw Error("No mail for " + address);
}
async function until(check: () => Promise<boolean>, name: string) {
  for (let i = 0; i < 90; i++) {
    if (await check()) return;
    await pause(700);
  }
  throw Error(name + " did not finish");
}
async function upgrade(owner: Person, w: string, plan = "agency") {
  const path = "/v1/workspaces/" + w + "/billing";
  type Bill = { state: { sequence: number }; checkout: { id: string } | null };
  const at = async () => owner.get<Bill>(path);
  let bill = await at();
  await owner.post(path, {
    action: "checkout",
    plan,
    sequence: bill.state.sequence,
  });
  bill = await at();
  await owner.post(path, {
    action: "confirm",
    checkout: bill.checkout!.id,
    sequence: bill.state.sequence,
  });
}
async function website(owner: Person, w: string, service?: string) {
  const base = "/v1/workspaces/" + w;
  const { id } = await owner.post(base + "/sites", {
    url: "https://harbor-wash.test/",
    locale: "en-US",
  });
  await owner.post(base + "/sites/" + id + "/verify", {});
  await owner.post(base + "/scans", { siteId: id, consent: true });
  const read = () => owner.get<Hub>(base + "/brand");
  await until(
    async () =>
      (await read()).runs.every(
        (r) => !["queued", "running"].includes(r.status),
      ),
    "Website scan",
  );
  const revise = (id: string, revision: number, body: object) =>
    owner.write<{ revision: number }>("PATCH", base + "/facts/" + id, body, {
      "if-match": '"' + revision + '"',
    });
  for (const fact of (await read()).facts) {
    let { revision } = fact;
    if (service && fact.field === "offer")
      ({ revision } = await revise(fact.id, revision, {
        action: "edit",
        value: service,
      }));
    await revise(fact.id, revision, { action: "approve" });
  }
}
async function plan(
  owner: Person,
  w: string,
  input: Pick<Brief, "command" | "goal" | "time" | "timezone" | "frequency"> &
    Partial<Brief>,
) {
  const path = "/v1/workspaces/" + w + "/campaigns";
  const library = await owner.get<Library>(path);
  const counts = {
    WordPress: 0,
    Facebook: 0,
    Instagram: 0,
    LinkedIn: 0,
    "Google Business": 0,
    Threads: 0,
    Pinterest: 0,
  };
  const { id } = await owner.post(path, {
    action: "compile",
    brief: {
      ...counts,
      audience: library.audience || "Homeowners",
      source: library.sources[0]!.id,
      start: day(new Date().toISOString().slice(0, 10), 1),
      cta: "/quote",
      budget: 8,
      blackouts: "",
      ...input,
    },
  });
  return id;
}
async function drafts(owner: Person, w: string, campaign: string) {
  const path = "/v1/workspaces/" + w + "/campaigns/" + campaign + "/studio";
  await owner.post(path, { revision: 0, campaignRevision: 1 });
  return path;
}
// A drawn driveway, so no real photo or place is implied.
const picture = () =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe3f2"/><stop offset="1" stop-color="#eef8f4"/></linearGradient></defs>
<rect width="1600" height="1600" fill="url(#s)"/><circle cx="1290" cy="270" r="110" fill="#ffd27a"/>
<rect y="900" width="1600" height="700" fill="#7fb77e"/>
<rect x="380" y="520" width="840" height="420" fill="#f7f1e5"/><path d="M320 540 800 230l480 310z" fill="#35556b"/>
<rect x="640" y="640" width="320" height="300" fill="#dfe7ea"/><path d="M640 700h320M640 760h320M640 820h320M640 880h320" stroke="#b5c4ca" stroke-width="8"/>
<rect x="450" y="640" width="120" height="120" fill="#8fc7dd"/><rect x="1030" y="640" width="120" height="120" fill="#8fc7dd"/>
<path d="M640 940h320l330 660H310z" fill="#c9c5bb"/><path d="M800 940h160l330 660H800z" fill="#e9e6de"/>
</svg>`),
  )
    .png()
    .toBuffer();
async function graphics(
  owner: Person,
  path: string,
  slots: [number, string][],
) {
  const form = new FormData();
  form.append("rights", "true");
  form.append(
    "image",
    new Blob([new Uint8Array(await picture())], { type: "image/png" }),
    "driveway.png",
  );
  const res = await owner.send(path + "/assets", {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw Error("Upload " + res.status + " " + (await res.text()));
  const { id: photo } = (await res.json()) as { id: string };
  const { versions } = await owner.get<Studio>(path);
  const { snapshot, revision, campaign_revision } = versions[0]!;
  for (const [slot, layout] of slots) {
    const item = snapshot.items[slot]!;
    item.assetIds = [photo];
    item.graphic = {
      photo,
      logo: null,
      color: "#0f766e",
      alt: "Drawing of a house with a half-cleaned driveway",
      x: 50,
      y: 60,
      zoom: 1,
      layout: layout as "square",
    };
  }
  await owner.post(path, {
    revision,
    campaignRevision: campaign_revision,
    snapshot,
  });
}

async function harbor(owner: Person, client: Person, w: string) {
  const base = "/v1/workspaces/" + w,
    reviews = base + "/reviews";
  await upgrade(owner, w);
  await website(owner, w);
  const facebook = "/v1/facebook/" + w;
  const start = await owner.post<{ url: string }>(facebook + "/start", {
    simulated: true,
  });
  await owner.send(start.url);
  await owner.post(facebook, { action: "select", page: "demo-0", revision: 0 });
  for (const [network, handle] of [
    ["instagram", "harbor_demo"],
    ["linkedin", "harbor_company"],
    ["google", "harbor_tampa"],
    ["threads", "harbor_threads"],
    ["pinterest", "driveway_ideas"],
  ])
    await owner.post(reviews + "/" + network, {
      action: "connect",
      handle,
      revision: 0,
    });

  const campaign = await plan(owner, w, {
    command:
      "Plan four weeks for Harbor Wash. One website article, three Facebook posts, one Instagram caption, one LinkedIn post, one Google Business update and one Threads post. Send traffic to /quote. Avoid price claims.",
    goal: "Quote requests",
    time: "10:00",
    timezone: "America/New_York",
    frequency: 2,
    WordPress: 1,
    Facebook: 3,
    Instagram: 1,
    LinkedIn: 1,
    "Google Business": 1,
    Threads: 1,
  });
  const studio = await drafts(owner, w, campaign);
  const list = async () => (await owner.get<Studio>(studio)).versions[0]!;
  const { items } = (await list()).snapshot;
  const slots = (channel: string) =>
    items.flatMap((item, i) => (item.channel === channel ? [i] : []));
  await graphics(owner, studio, [
    [slots("Instagram")[0]!, "square"],
    [slots("Facebook")[0]!, "wide"],
    [slots("LinkedIn")[0]!, "wide"],
  ]);
  const { revision } = await list();
  const queue = () => owner.get<QueueData>(reviews);
  const { membership, reviewers } = await queue();
  const guest = reviewers.find((r) => r.email === client.email)!.id;
  const submit = async (slot: number, reviewer: string, extra: object) =>
    (
      await owner.post(reviews + "/submit", {
        campaign,
        revision,
        slot,
        reviewer,
        target: null,
        ...extra,
      })
    ).id;
  const row = async (id: string): Promise<Review> =>
    (await queue()).rows.find((r) => r.id === id)!;
  const act = async (by: Person, id: string, action: string, extra = {}) =>
    by.post(reviews, {
      id,
      version: (await row(id)).version,
      action,
      ...extra,
    });
  const page = {
    facebook: {
      id: "demo-0",
      name: "Harbor Wash (simulated)",
      simulated: true,
    },
  };
  const [post, later, waiting] = slots("Facebook") as [number, number, number];
  const calendar = async (id: string) =>
    owner.post(base + "/calendar", {
      action: "schedule",
      items: [{ id, revision: (await row(id)).version }],
    });

  // Published in the simulator, with receipts.
  const sent = await submit(post, membership, page);
  await act(owner, sent, "approve");
  await owner.post(reviews + "/facebook", {
    id: sent,
    version: (await row(sent)).version,
    page: "demo-0",
  });
  const picture = await submit(slots("Instagram")[0]!, membership, {
    instagram: "harbor_demo",
  });
  await act(owner, picture, "approve");
  await owner.post(reviews + "/instagram", {
    action: "publish",
    id: picture,
    version: (await row(picture)).version,
    revision: 1,
  });

  // An article draft and a post on the calendar.
  const auth = { mode: "demo", user: "", password: "" };
  const site = await owner.post<{
    site: string;
    author: object;
    categories: object[];
    tags: object[];
  }>(reviews + "/connect", auth);
  const article = await submit(slots("WordPress")[0]!, membership, {
    target: {
      site: site.site,
      author: site.author,
      category: site.categories[0] ?? null,
      tag: site.tags[0] ?? null,
    },
  });
  await act(owner, article, "approve");
  await act(owner, article, "draft", { auth });
  await calendar(article);
  const next = await submit(later, membership, page);
  await act(owner, next, "approve");
  await calendar(next);

  // Work that waits for a person.
  const question = await submit(slots("LinkedIn")[0]!, guest, {
    linkedin: "harbor_company",
  });
  await act(client, question, "comment", {
    text: "Can we mention that quotes are free of obligation? Please check with the office first.",
  });
  const fix = await submit(slots("Google Business")[0]!, guest, {
    google: "harbor_tampa",
  });
  await act(client, fix, "changes_requested", {
    text: "Please open with the city name.",
  });
  await submit(waiting, guest, page);

  await plan(owner, w, {
    command:
      "Plan four weeks for Harbor Wash. One website article, two Facebook posts and one Pinterest pin. Send traffic to /quote.",
    goal: "Spring bookings",
    time: "14:30",
    timezone: "America/New_York",
    frequency: 1,
    start: day(new Date().toISOString().slice(0, 10), 36),
    WordPress: 1,
    Facebook: 2,
    Pinterest: 1,
  });
  await owner.post(base + "/automation", {
    action: "reviewer",
    reviewer: guest,
  });

  // Search data and today's website events, all marked as simulated.
  const search = "/v1/google-search/" + w;
  const grant = await owner.post<{ url: string }>(search + "/start", {
    simulated: true,
  });
  await owner.send(grant.url);
  await owner.post(search, {
    action: "select",
    property: "https://harbor-wash.test/",
    revision: 0,
  });
  const now = () => new Date().toISOString();
  const events = base + "/insights/demo";
  for (const [i, id] of [sent, sent, sent, picture, picture].entries()) {
    const { utm_source, utm_medium, utm_campaign, utm_content } = (
      await row(id)
    ).snapshot.tracking!;
    const visitor = randomUUID();
    await owner.post(events, {
      type: "click",
      id: "click-" + randomUUID(),
      at: now(),
      consent: true,
      visitor,
      utm: {
        source: utm_source,
        medium: utm_medium,
        campaign: utm_campaign,
        content: utm_content,
      },
    });
    if (i % 2 === 0)
      await owner.post(events, {
        type: "form_success",
        id: "form-" + randomUUID(),
        at: now(),
        consent: true,
        visitor,
      });
  }
  await owner.post(events, {
    type: "form_success",
    id: "form-" + randomUUID(),
    at: now(),
    consent: false,
  });
}
async function north(owner: Person, w: string) {
  const base = "/v1/workspaces/" + w;
  await website(owner, w, "Patio and path cleaning");
  const campaign = await plan(owner, w, {
    command:
      "Plan four weeks for North Studio. One website article, two Facebook posts and one LinkedIn post. Send traffic to /quote.",
    goal: "New quote requests",
    time: "09:30",
    timezone: "Europe/London",
    frequency: 1,
    WordPress: 1,
    Facebook: 2,
    LinkedIn: 1,
  });
  await drafts(owner, w, campaign);
  const { membership } = await owner.get<QueueData>(base + "/reviews");
  for (const slot of [0, 1])
    await owner.post(base + "/reviews/submit", {
      campaign,
      revision: 1,
      slot,
      reviewer: membership,
      target: null,
    });
}
// Earlier demo data has no ideas, so a second run only fills an empty board.
async function ideas(owner: Person, w: string) {
  const path = "/v1/workspaces/" + w + "/ideas";
  if ((await owner.get<Idea[]>(path)).length) return;
  const list: [string, string, string[], Stage][] = [
    [
      "How to book a driveway cleaning",
      "Show the three steps from the quote form to the visit.",
      ["driveway", "how to"],
      "done",
    ],
    [
      "Before and after photos of one driveway",
      "Ask a customer for permission and take both photos from the same spot.",
      ["driveway", "photos"],
      "planned",
    ],
    [
      "What to move before the team arrives",
      "Cars, plant pots, toys and doormats.",
      ["how to", "facebook"],
      "new",
    ],
    ["Questions people ask on the phone", "", ["faq"], "new"],
    [
      "A spring reminder for returning customers",
      "No price or discount, only the link to the quote form.",
      ["spring", "facebook"],
      "new",
    ],
  ];
  for (const [title, note, tags, stage] of list) {
    const { id } = await owner.post(path, {
      action: "create",
      title,
      note,
      tags,
    });
    if (stage !== "new")
      await owner.post(path, { action: "move", id, revision: 1, stage });
  }
}
async function invite(owner: Person, guest: Person, w: string, role: string) {
  const path = "/v1/workspaces/" + w + "/access";
  await owner.post(path, { action: "invite", email: guest.email, role });
  const url = await link(guest.email, "Join");
  const token = url.split("#invite=" + w + ".")[1];
  if (!token) throw Error("Invitation mail for another workspace");
  await guest.post(path, { action: "accept", token });
}
async function main() {
  if (existsSync(file)) {
    const { accounts } = JSON.parse(readFileSync(file, "utf8")) as {
      accounts: Login[];
    };
    const login = accounts[0]!;
    const owner = new Person(login.email, login.password);
    await owner.signIn();
    const list = await owner.get<Summary[]>("/v1/workspaces");
    const first = list.find((w) => w.name.startsWith("Harbor Wash"));
    if (first) {
      await ideas(owner, first.id);
      if (await growth(owner, first.id))
        console.log("Added sales, costs and CMO desk examples to Harbor Wash");
      if (await customers(owner, first.id, await picture()))
        console.log("Added quote requests and a review link to Harbor Wash");
    }
    console.log("Demo data already exists. Accounts in " + file);
    console.table(accounts, ["role", "email"]);
    return;
  }
  const ready = await fetch(process.env.API_URL + "/ready").catch(() => null);
  if (!ready?.ok) throw Error("Start the app first and wait until it is ready");
  const suffix = randomBytes(2).toString("hex");
  const account = (role: string) =>
    new Person(
      "demo-" + role + "-" + suffix + "@growthpilot.test",
      randomBytes(9).toString("base64url") + "7Aa",
    );
  const owner = account("owner"),
    editor = account("editor"),
    client = account("client");
  const accounts: Login[] = [
    ["Owner, full access to all three businesses", owner] as const,
    ["Editor in Harbor Wash", editor] as const,
    ["Client reviewer in Harbor Wash", client] as const,
  ].map(([role, p]) => ({ role, email: p.email, password: p.password }));
  await owner.signUp("Demo Owner");
  await editor.signUp("Demo Editor");
  await client.signUp("Demo Client");
  // The trial covers the first workspace. The others start with a plan, which
  // costs nothing in the local sandbox.
  const create = async (body: object, plan?: string) => {
    const { id } = await owner.post("/v1/workspaces", body);
    if (plan) await upgrade(owner, id, plan);
    return id;
  };
  const first = await create({
    name: "Harbor Wash",
    city: "Tampa",
    service: "Driveway cleaning",
    cta: "/quote",
    timezone: "America/New_York",
    locale: "en-US",
  });
  await invite(owner, editor, first, "editor");
  await invite(owner, client, first, "reviewer");
  await harbor(owner, client, first);
  await ideas(owner, first);
  await growth(owner, first);
  await customers(owner, first, await picture());
  console.log("Harbor Wash ready");
  await north(
    owner,
    await create(
      {
        name: "North Studio",
        city: "London",
        service: "Patio and path cleaning",
        cta: "/quote",
        timezone: "Europe/London",
        locale: "en-GB",
      },
      "solo",
    ),
  );
  console.log("North Studio ready");
  await create(
    {
      name: "Green Leaf Gardens",
      city: "Austin",
      service: "Garden care",
      cta: "/quote",
      timezone: "America/Chicago",
      locale: "en-US",
    },
    "solo",
  );
  mkdirSync(".local", { recursive: true });
  writeFileSync(file, JSON.stringify({ app, accounts }, null, 2), {
    mode: 0o600,
  });
  console.log("Green Leaf Gardens ready. Accounts saved in " + file);
}
main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
