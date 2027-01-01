import type { StopLink } from "../contracts/mail-stop";
// The page has a button, so a scanner that opens links stops nothing. Mail
// programs send a POST to the second address when somebody presses their own button.
export function stopLinks(link: StopLink) {
  const values = new URLSearchParams(link),
    base = process.env.APP_URL!;
  return {
    page: base + "/stop-emails#" + values,
    oneClick: base + "/v1/stop-emails?" + values,
  };
}
