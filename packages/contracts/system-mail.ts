import { safe } from "./report-mail";
// Our own emails are written as plain text. This gives the same words a calm
// layout: a code in large type, and a button for an address that stands under
// its label or after a colon. The text goes along for programs without HTML.
// A mail service with link tracking puts its own address behind a button. The
// real one stands below it as text, so a password link can always be opened.
const para = (html: string) =>
  `<p style="margin:0 0 14px;white-space:pre-line">${html}</p>`;
// A business that writes through us stands on top with its own name.
export function systemEmail(text: string, name = "GrowthPilot") {
  const blocks = text.trim().split(/\n{2,}/);
  const html = blocks.map((block) => {
    const code = /^(.*\bcode is) (\d{6})$/.exec(block);
    if (code)
      return `${para(safe(code[1]!))}<p style="margin:0 0 18px;font-size:32px;font-weight:bold;letter-spacing:6px">${code[2]}</p>`;
    const link = /^([^\n]{1,60}):\s(https?:\/\/\S+)$/.exec(block);
    if (link)
      return `<p style="margin:20px 0"><a href="${safe(link[2]!)}" style="display:inline-block;background:#0b6b5f;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${safe(link[1]!)}</a></p><p style="margin:0 0 18px;font-size:13px;color:#52696b;word-break:break-all">Or copy this address into your browser:<br>${safe(link[2]!)}</p>`;
    // An address on a line of its own can be opened too.
    return para(
      safe(block).replace(
        /^https?:\/\/\S+$/gm,
        (url) =>
          `<a href="${url}" style="color:#0b6b5f;word-break:break-all">${url}</a>`,
      ),
    );
  });
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f3f6f5;font-family:Arial,Helvetica,sans-serif;color:#17312e"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:100%;background:#ffffff;border-radius:12px"><tr><td style="padding:26px;font-size:16px;line-height:1.55"><p style="margin:0 0 20px;font-size:18px;font-weight:bold;color:#0b6b5f">${safe(name)}</p>${html.join("")}</td></tr></table></td></tr></table></body></html>`;
}
// Anybody can name a workspace, and an invitation goes to any address. A name
// with a web address in it could send a stranger somewhere, so it stays out.
export const plainName = (name: string) =>
  /[/\\@]|www\.|\.[a-z]{2,}/i.test(name) ? "a workspace" : name;
