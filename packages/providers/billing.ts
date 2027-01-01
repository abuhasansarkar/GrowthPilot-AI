import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { ConflictException } from "@nestjs/common";
import {
  type Event,
  type State,
  type Action,
  type Checkout,
  plans,
  dayMs,
  trialDays,
  price,
  expired,
} from "../contracts/billing";
export function sign(raw: Buffer, key: string) {
  return createHmac("sha256", key).update(raw).digest("hex");
}
export function authentic(raw: Buffer, sig: string, key: string) {
  return (
    /^[a-f0-9]{64}$/.test(sig) &&
    timingSafeEqual(Buffer.from(sig), Buffer.from(sign(raw, key)))
  );
}
export function trial(created: number): State {
  return {
    plan: "trial",
    start: created,
    end: created + trialDays * dayMs,
    offset: 0,
    next: null,
    status: "trial",
    sequence: 0,
    cycle: "trial",
  };
}
// A workspace of an account whose trial is used. It is read-only until a plan starts.
export const noTrial = (now: number): State => ({ ...trial(now), end: now });
export function quote(s: State, to: "solo" | "agency", now: number): Checkout {
  if (
    !expired(s, now) &&
    s.plan !== "trial" &&
    !(s.plan === "solo" && to === "agency" && s.status === "active")
  )
    throw new ConflictException("Use the renewal or downgrade controls.");
  return {
    id: randomUUID(),
    plan: to,
    amount: price(s, to, now),
    expires: now + 600000,
    sequence: s.sequence,
  };
}
export function transition(
  workspace: string,
  previous: State,
  input: Action,
  checkout: Checkout | null,
  now = Date.now(),
): Event {
  const state = { ...previous, sequence: previous.sequence + 1 };
  const at = now + state.offset;
  let amount: number | null = null;
  const id = randomUUID();
  const invalid = () =>
    new ConflictException(
      "Plan changed or action unavailable. Refresh billing.",
    );
  function cycle(plan: "agency" | "solo", start: number) {
    state.start = start;
    state.end = start + 30 * dayMs;
    state.plan = plan;
    state.next = null;
    state.cycle = id;
    state.status = "active";
  }
  if (input.sequence !== previous.sequence) throw invalid();
  switch (input.action) {
    case "confirm": {
      if (
        !checkout ||
        checkout.id !== input.checkout ||
        checkout.expires <= now ||
        checkout.sequence !== previous.sequence
      )
        throw invalid();
      const upgrade = previous.plan === "solo" && !expired(previous, now);
      if (checkout.amount < price(previous, checkout.plan, now))
        throw invalid();
      amount = checkout.amount;
      if (upgrade) state.plan = "agency";
      else cycle(checkout.plan, at);
      break;
    }
    case "renew": {
      if (
        state.plan === "trial" ||
        state.status === "refunded" ||
        state.status === "cancelled"
      )
        throw invalid();
      const plan = state.next ?? state.plan;
      if (plan === "trial") throw invalid();
      const start = state.status === "grace" ? at : Math.max(at, state.end);
      state.offset = start - now;
      cycle(plan, start);
      amount = plans[plan].price;
      break;
    }
    case "downgrade":
      if (
        state.plan !== "agency" ||
        state.status !== "active" ||
        expired(state, now)
      )
        throw invalid();
      state.next = "solo";
      break;
    case "cancel":
      if (!["active", "grace"].includes(state.status)) throw invalid();
      state.next = null;
      state.status = "cancelled";
      break;
    case "fail":
      if (state.status !== "active" || expired(state, now)) throw invalid();
      state.status = "grace";
      state.offset = state.end - now;
      state.end += 3 * dayMs;
      break;
    case "expire":
      if (!["trial", "grace", "cancelled"].includes(state.status))
        throw invalid();
      state.offset = state.end - now;
      break;
    case "refund":
      if (state.plan === "trial" || state.status === "refunded")
        throw invalid();
      state.status = "refunded";
      state.next = null;
      break;
    default:
      throw invalid();
  }
  return {
    workspace,
    id,
    state,
    action: input.action,
    invoice:
      amount === null
        ? null
        : {
            number: "SIM-" + state.sequence,
            amount,
            at: state.start === previous.start ? at : state.start,
            description: state.plan + " " + input.action,
          },
  };
}
