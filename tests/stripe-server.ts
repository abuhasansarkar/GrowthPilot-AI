import { createHmac, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
// A small Stripe on this computer. It keeps customers, subscriptions and invoices
// like the real one, and lets a test move the time and refuse a card.
type Item = Record<string, unknown> & { id: string };
type Answer = { status: number; body: unknown };
const day = 86400;
const id = (kind: string) => kind + "_" + randomBytes(8).toString("hex");
class Refusal extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
const missing = (status = 404) => new Refusal(status, "resource_missing");
// a[b][0]=c becomes { a: { b: { 0: "c" } } }.
function nested(text: string) {
  const root: Record<string, unknown> = {};
  for (const [name, value] of new URLSearchParams(text)) {
    const keys = name.split(/\]\[|\[|\]/).filter(Boolean);
    let at = root;
    for (const key of keys.slice(0, -1))
      at = (at[key] ??= {}) as Record<string, unknown>;
    at[keys.at(-1)!] = value;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return root as any;
}
export class StripeServer {
  now = Math.floor(Date.now() / 1000);
  secret = "whsec_" + randomBytes(16).toString("hex");
  key = "sk_test_" + randomBytes(12).toString("hex");
  prices = {
    solo: this.price("solo", 4900),
    agency: this.price("agency", 14900),
  };
  customers = new Map<string, Item>();
  sessions = new Map<string, Item>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  subs = new Map<string, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  invoices = new Map<string, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  portals = new Map<string, any>();
  hooks: { url: string; status: string; enabled_events: string[] }[] = [];
  // Messages that wait to be delivered, the oldest first.
  outbox: { id: string; type: string }[] = [];
  requests: string[] = [];
  cardWorks = true;
  down = false;
  // Keeps the next answer about a subscription back, as it is at that moment.
  hold?: (send: () => void) => void;
  private answers = new Map<string, Answer>();
  private server?: Server;
  private count = 0;
  // Called for every message when a real server listens for them.
  deliver?: (body: string, signature: string) => void;
  private price(plan: string, unit_amount: number) {
    return {
      id: "price_" + plan,
      active: true,
      currency: "usd",
      unit_amount,
      product: "prod_" + plan,
      lookup_key: "",
      metadata: { plan } as Record<string, string>,
      recurring: { interval: "month", interval_count: 1 },
    };
  }
  get url() {
    return "http://127.0.0.1:" + (this.server!.address() as AddressInfo).port;
  }
  async start(port = 0) {
    this.server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on("data", (p) => parts.push(p));
      req.on("end", () => {
        const url = new URL(req.url!, "http://stripe");
        if (!url.pathname.startsWith("/v1/")) return this.page(url, res);
        if (this.down) return req.socket.destroy();
        const { status, body } = this.answer(
          req.method!,
          url,
          Buffer.concat(parts).toString(),
          req.headers,
        );
        const text = JSON.stringify(body);
        const send = () => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(text);
        };
        const { hold } = this;
        if (
          !hold ||
          req.method !== "GET" ||
          !/subscriptions\/\w/.test(url.pathname)
        )
          return send();
        this.hold = undefined;
        hold(send);
      });
    });
    await new Promise<void>((done) =>
      this.server!.listen(port, "127.0.0.1", done),
    );
    return this;
  }
  stop() {
    this.server?.closeAllConnections();
    this.server?.close();
  }
  // The page where the customer types the card. Opening ?pay=1 is the payment.
  private page(url: URL, res: import("node:http").ServerResponse) {
    const session = this.sessions.get(url.pathname.split("/")[2] ?? "");
    if (session && url.searchParams.has("pay")) {
      this.complete(session.id);
      res.writeHead(303, { Location: session.success_url as string });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(
      session
        ? `<h1>Test payment page</h1><p id="free">${(session.free as number) || 0} days free</p><a href="?pay=1">Subscribe</a>`
        : "<h1>Test customer page</h1>",
    );
  }
  private answer(
    method: string,
    url: URL,
    text: string,
    headers: NodeJS.Dict<string | string[]>,
  ): Answer {
    const once = method + " " + String(headers["idempotency-key"]);
    const old = method === "POST" && this.answers.get(once);
    if (old) return old;
    let answer: Answer;
    try {
      if (headers.authorization !== "Bearer " + this.key)
        throw new Refusal(401, "");
      if (!/^\d{4}-\d\d-\d\d\.\w+$/.test(String(headers["stripe-version"])))
        throw new Refusal(400, "no_version");
      const path = url.pathname.slice(4);
      this.requests.push(method + " " + path);
      const params = nested(method === "GET" ? url.search.slice(1) : text);
      answer = {
        status: 200,
        body: this.route(method, path.split("/"), params),
      };
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      answer = {
        status: e.status,
        body: { error: { type: "invalid_request_error", code: e.code } },
      };
    }
    if (method === "POST") this.answers.set(once, answer);
    return answer;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private route(method: string, path: string[], p: any): unknown {
    const [kind, name, action] = path;
    const mine = (all: Iterable<Item>) => {
      if (!this.customers.has(p.customer)) throw missing(400);
      return [...all].filter(
        (x) =>
          x.customer === p.customer &&
          (!p.status || p.status === "all" || x.status === p.status),
      );
    };
    const find = <T>(all: Map<string, T>) => {
      const found = all.get(name!);
      if (!found) throw missing();
      return found;
    };
    switch (method + " " + kind) {
      case "POST customers": {
        const customer = { id: id("cus"), ...p };
        this.customers.set(customer.id, customer);
        return customer;
      }
      case "GET checkout":
        return { data: mine(this.sessions.values()) };
      case "POST checkout": {
        if (action) {
          const s = this.sessions.get(action);
          if (s?.status !== "open") throw new Refusal(400, "session_not_open");
          s.status = "expired";
          return s;
        }
        if (!this.customers.has(p.customer)) throw missing(400);
        if (p.mode !== "subscription" || p.expires_at - this.now > day)
          throw new Refusal(400, "parameter_invalid");
        const session: Item = {
          id: id("cs_test"),
          status: "open",
          customer: p.customer,
          success_url: p.success_url,
          price: p.line_items[0].price,
          metadata: p.subscription_data.metadata,
          free: Number(p.subscription_data.trial_period_days ?? 0),
        };
        session.url = this.url + "/pay/" + session.id;
        this.sessions.set(session.id, session);
        return session;
      }
      case "GET subscriptions":
        if (name) return this.view(find(this.subs));
        return {
          data: mine(this.subs.values())
            .filter((s) => p.status === "all" || s.status !== "canceled")
            .map((s) => this.view(s)),
        };
      case "POST subscriptions": {
        const s = find(this.subs);
        if (s.status === "canceled") throw missing();
        if (p.trial_end === "now") {
          if (!this.cardWorks) throw new Refusal(402, "card_declined");
          this.renew(s.id);
          this.settle(s.id);
        }
        if (p.cancel_at_period_end) {
          if (s.schedule) throw new Refusal(400, "managed_by_schedule");
          s.cancel_at_period_end = p.cancel_at_period_end === "true";
          this.changed(s);
        }
        return this.view(s);
      }
      case "POST subscription_schedules":
        for (const s of this.subs.values())
          if (s.schedule === name) s.schedule = null;
        return { id: name };
      case "GET invoices":
        return find(this.invoices);
      case "GET invoice_payments":
        return {
          data: [...this.invoices.values()]
            .filter((i) => i.intent === p.payment.payment_intent)
            .map((i) => ({ invoice: i.id })),
        };
      case "GET prices": {
        const all = Object.values(this.prices);
        if (!name)
          return {
            data: all.filter((x) => x.lookup_key === p.lookup_keys[0]),
          };
        const found = all.find((x) => x.id === name);
        if (!found) throw missing();
        return found;
      }
      case "POST prices": {
        const plan = p.metadata.plan as "solo" | "agency",
          old = this.prices[plan];
        // Only one price can have the name.
        old.lookup_key = "";
        this.prices[plan] = {
          ...this.price(plan, Number(p.unit_amount)),
          id: id("price"),
          product: p.product ?? id("prod"),
          lookup_key: p.lookup_key,
        };
        return this.prices[plan];
      }
      case "GET webhook_endpoints":
        return { data: this.hooks };
      case "GET billing_portal":
        if (!action) return { data: [...this.portals.values()] };
        if (!this.portals.has(action)) throw missing();
        return this.portals.get(action);
      case "POST billing_portal":
        if (name === "configurations") {
          const page = { id: action ?? id("bpc"), active: true, ...p };
          this.portals.set(page.id, page);
          return page;
        }
        if (!this.customers.has(p.customer)) throw missing(400);
        return { url: this.url + "/portal/" + p.customer };
    }
    throw missing();
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private view(s: any) {
    return { ...s, latest_invoice: this.invoices.get(s.latest_invoice) };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  emit(type: string, object: any, previous_attributes?: object) {
    const event = {
      id: id("evt"),
      type,
      created: this.now,
      livemode: false,
      // The message keeps the state of its moment, also when it arrives late.
      data: structuredClone({ object, previous_attributes }),
    };
    this.outbox.push(event);
    const body = JSON.stringify(event);
    this.deliver?.(body, this.sign(body));
    return event;
  }
  sign(body: string, secret = this.secret, at = Math.floor(Date.now() / 1000)) {
    const mac = createHmac("sha256", secret)
      .update(at + "." + body)
      .digest("hex");
    return `t=${at},v1=${mac}`;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private changed(s: any) {
    this.emit("customer.subscription.updated", this.view(s));
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private bill(s: any, amount: number, billing_reason: string) {
    const invoice = {
      id: id("in"),
      number: "GP-" + String(++this.count).padStart(4, "0"),
      status: "draft",
      amount_paid: 0,
      due: amount,
      intent: id("pi"),
      billing_reason,
      created: this.now,
      status_transitions: { paid_at: null as number | null },
      parent: { subscription_details: { subscription: s.id } },
    };
    this.invoices.set(invoice.id, invoice);
    s.latest_invoice = invoice.id;
    return invoice;
  }
  complete(session: string) {
    const c = this.sessions.get(session)!;
    if (c.status !== "open") throw Error("This page is closed.");
    c.status = "complete";
    const free = c.free as number,
      end = this.now + (free || 30) * day;
    const s = {
      id: id("sub"),
      customer: c.customer,
      status: free ? "trialing" : "active",
      created: this.now,
      metadata: c.metadata,
      trial_end: free ? end : null,
      cancel_at: null,
      cancel_at_period_end: false,
      ended_at: null,
      schedule: null,
      items: {
        data: [
          {
            price: Object.values(this.prices).find((x) => x.id === c.price)!,
            current_period_start: this.now,
            current_period_end: end,
          },
        ],
      },
      latest_invoice: "",
    };
    this.subs.set(s.id, s);
    this.bill(
      s,
      free ? 0 : s.items.data[0]!.price.unit_amount,
      "subscription_create",
    );
    this.emit("customer.subscription.created", this.view(s));
    this.settle(s.id);
    return s.id;
  }
  // The next period begins. Its invoice is a draft for about an hour.
  renew(sub: string) {
    const s = this.subs.get(sub),
      item = s.items.data[0];
    const early = s.status === "trialing" && this.now < s.trial_end;
    if (!early) this.now = Math.max(this.now, item.current_period_end);
    if (early) s.trial_end = this.now;
    s.status = "active";
    item.current_period_start = this.now;
    item.current_period_end = this.now + 30 * day;
    this.bill(
      s,
      item.price.unit_amount,
      early ? "subscription_update" : "subscription_cycle",
    );
    this.changed(s);
  }
  // Takes the money for the last invoice, if the card works.
  settle(sub: string) {
    const s = this.subs.get(sub),
      invoice = this.invoices.get(s.latest_invoice);
    if (invoice.due && !this.cardWorks) {
      invoice.status = "open";
      s.status = "past_due";
      this.emit("invoice.payment_failed", invoice);
      this.changed(s);
      return;
    }
    Object.assign(invoice, { status: "paid", amount_paid: invoice.due });
    invoice.status_transitions.paid_at = this.now;
    this.emit("invoice.paid", invoice);
    if (s.status === "past_due") {
      s.status = "active";
      this.changed(s);
    }
  }
  change(sub: string, plan: "solo" | "agency") {
    const s = this.subs.get(sub),
      item = s.items.data[0];
    const more = this.prices[plan].unit_amount - item.price.unit_amount;
    item.price = this.prices[plan];
    if (more > 0 && s.status !== "trialing") {
      const part = item.current_period_end - this.now;
      this.bill(
        s,
        Math.round((more * part) / (30 * day)),
        "subscription_update",
      );
      this.settle(sub);
    }
    this.changed(s);
  }
  cancel(sub: string, atEnd = true) {
    const s = this.subs.get(sub);
    if (atEnd) {
      s.cancel_at = s.items.data[0].current_period_end;
      return this.changed(s);
    }
    Object.assign(s, { status: "canceled", ended_at: this.now });
    this.emit("customer.subscription.deleted", this.view(s));
  }
  refund(sub: string, amount?: number) {
    const s = this.subs.get(sub),
      invoice = this.invoices.get(s.latest_invoice);
    const before = invoice.refunded ?? 0;
    invoice.refunded = before + (amount ?? invoice.amount_paid - before);
    this.emit(
      "charge.refunded",
      {
        id: id("ch"),
        payment_intent: invoice.intent,
        amount_refunded: invoice.refunded,
        refunded: invoice.refunded === invoice.amount_paid,
      },
      { amount_refunded: before },
    );
  }
}
