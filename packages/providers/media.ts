import { settings } from ".";
import { lock, tokenKeys, unlock } from "./keys";
// Some platforms fetch an image instead of taking the file. They get an address
// that cannot be guessed, works for one approved image and stops working soon.
const context = "media";
const minutes = 45;
type Ticket = {
  workspace: string;
  review: string;
  hash: string;
  until: number;
};
export function mediaLink(
  workspace: string,
  review: { id: string; hash: string },
  now = Date.now(),
) {
  // Outside platforms cannot reach a computer on a desk.
  const origin = process.env.APP_URL ?? "";
  if (settings().APP_ENV === "local" || !origin.startsWith("https://"))
    return null;
  const ticket: Ticket = {
    workspace,
    review: review.id,
    hash: review.hash,
    until: now + minutes * 60000,
  };
  const token = Buffer.from(
    lock(ticket, context, tokenKeys("TOKEN_KEY")),
    "base64",
  ).toString("base64url");
  return origin + "/v1/media/" + token + "/image.jpg";
}
export function mediaTicket(token: string, now = Date.now()): Ticket | null {
  try {
    const ticket = unlock<Ticket>(
      Buffer.from(token, "base64url").toString("base64"),
      context,
      tokenKeys("TOKEN_KEY"),
    );
    return ticket.until > now ? ticket : null;
  } catch {
    return null;
  }
}
