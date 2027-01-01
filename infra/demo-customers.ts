// Fictional quote requests, jobs and a review link for the first demo business.
import { randomUUID } from "node:crypto";
import { day } from "../packages/contracts/planner";
import {
  firstSetup,
  type Desk,
  type PublicForm,
  type Source,
  type State,
  type Submission,
} from "../packages/contracts/leads";
import {
  firstMessage,
  type Desk as Reviews,
} from "../packages/contracts/reputation";
import type { Letter } from "../packages/contracts/customer-mail";
type Owner = {
  get<T>(path: string): Promise<T>;
  post<T = { id: string }>(path: string, body: object): Promise<T>;
};
const phone = (n: number) => "(813) 555-01" + n;
const mail = (name: string) =>
  name.toLowerCase().replace(" ", ".") + "@example.test";
export async function customers(owner: Owner, wid: string, photo: Buffer) {
  const base = "/v1/workspaces/" + wid;
  const leads = base + "/leads";
  // A second run leaves an existing form alone.
  if ((await owner.get<Desk>(leads)).form.revision) return false;
  // Before the form, because only a business that writes emails asks for a yes.
  const letters = base + "/customer-mail";
  await owner.post(letters, {
    action: "setup",
    revision: 0,
    setup: {
      name: "Harbor Wash",
      reply: "hello@harbor-wash.test",
      address: "Harbor Wash\n100 Example Street\nTampa, FL 33602",
    },
  });
  const { form } = await owner.post<Desk>(leads, {
    action: "form",
    revision: 0,
    active: true,
    setup: {
      ...firstSetup(),
      services: [
        "Driveway cleaning",
        "Patio cleaning",
        "Car park cleaning",
        "Something else",
      ],
      call: phone(99),
    },
  });
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format();
  const calls: [
    name: string,
    days: number,
    service: string,
    area: string,
    heard: Source,
    message: string,
    state: State,
    value: number | null,
  ][] = [
    [
      "Nora Field",
      27,
      "Driveway cleaning",
      "33606",
      "google",
      "Two cars wide, oil marks near the garage.",
      "won",
      22500,
    ],
    [
      "Omar Lane",
      22,
      "Patio cleaning",
      "33611",
      "friend",
      "Pavers behind the house, green on the north side.",
      "won",
      31000,
    ],
    [
      "Priya Stone",
      17,
      "Driveway cleaning",
      "33629",
      "social",
      "Wants it done before the family visits.",
      "won",
      18900,
    ],
    [
      "Ben Harper",
      12,
      "Driveway cleaning",
      "33610",
      "google",
      "Asked for the price of a long driveway.",
      "lost",
      null,
    ],
    [
      "Lucia Marsh",
      6,
      "Car park cleaning",
      "33607",
      "seen",
      "Twelve spaces behind a dental office. Early mornings only.",
      "answered",
      null,
    ],
  ];
  for (const [i, call] of calls.entries()) {
    const [name, days, service, area, heard, message, state, value] = call;
    await owner.post(leads, {
      action: "add",
      day: day(today, -days),
      name,
      phone: phone(10 + i),
      email: mail(name),
      service,
      area,
      message,
      heard,
    });
    if (state === "answered") continue;
    const { items } = await owner.get<Desk>(leads + "?state=answered");
    const { id, revision } = items.find((x) => x.name === name)!;
    await owner.post(leads, { action: "move", id, revision, state, value });
    if (state === "won")
      await owner.post(leads, {
        action: "customer",
        id,
        revision: revision + 1,
        segment: "B2C",
      });
  }
  // Sent through the public page, the way a visitor does it.
  const open = "/v1/quote/" + form.url!.split("/").at(-1);
  const { token } = await owner.get<PublicForm>(open);
  // Programs send a form at once. People need some seconds.
  await new Promise((done) => setTimeout(done, 3000));
  const visitors: Partial<Submission>[] = [
    {
      name: "Grace Holt",
      service: "Driveway cleaning",
      area: "33609",
      heard: "google",
      message:
        "The driveway has dark marks from leaves. Is a visit next week possible?",
      photo: photo.toString("base64"),
      news: true,
    },
    {
      name: "Sam Rivers",
      service: "Patio cleaning",
      area: "33616",
      heard: "friend",
      message: "A small patio and the path to the gate.",
    },
  ];
  for (const [i, visitor] of visitors.entries())
    await owner.post(open, {
      token,
      email: mail(visitor.name!),
      phone: phone(20 + i),
      photo: null,
      news: false,
      company_site: "",
      utm: null,
      ...visitor,
    });
  const reviews = base + "/reputation";
  await owner.post(reviews, {
    action: "setup",
    revision: 0,
    link: "https://g.page/r/harbor-wash-example/review",
    message: firstMessage,
  });
  const { people } = await owner.get<Reviews>(reviews);
  const asked = people.find((p) => p.name === "Nora Field");
  if (asked)
    await owner.post(reviews, {
      action: "ask",
      request: asked.request,
      customer: asked.customer,
      refused: false,
    });
  for (const { customer, name } of people)
    if (customer && ["Nora Field", "Omar Lane"].includes(name))
      await owner.post(letters, { action: "agree", customer, how: "phone" });
  // A draft. Nothing is sent from the demo.
  const letter: Letter = {
    kind: "season",
    audience: "all",
    subject: "Is your driveway ready for spring?",
    body: "Hi {name},\n\nLeaves and rain leave dark marks on a driveway over the winter. Spring is a good time to have it cleaned.\n\nReply to this email and we will find a day that suits you.",
    button: null,
  };
  await owner.post(letters, {
    action: "save",
    id: randomUUID(),
    revision: 0,
    letter,
  });
  return true;
}
