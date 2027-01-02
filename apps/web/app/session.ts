// Remembers on which page somebody has typed, and whether the sign-in has ended.
let typedOn = "",
  over = 0;
const changed = "sign-in-changed";
export const sessionOver = () => over > 0;
export function endSession() {
  if (over) return;
  over = performance.now();
  dispatchEvent(new Event(changed));
}
// An answer can still be on its way from before the end. Only a request that was
// sent later proves a new sign-in.
export function provenSession(sent: number) {
  if (!over || sent <= over) return;
  over = 0;
  dispatchEvent(new Event(changed));
}
// True while going to another page would lose what somebody has just written.
export const hasTyped = () =>
  typeof location !== "undefined" &&
  location.pathname.startsWith("/workspace") &&
  typedOn === location.pathname;
export function watchTyping() {
  const note = (e: Event) => {
    if (e.target instanceof Element && !e.target.matches("[type=search]"))
      typedOn = location.pathname;
  };
  addEventListener("input", note, true);
  return () => removeEventListener("input", note, true);
}
export function watchSession(run: () => void) {
  addEventListener(changed, run);
  return () => removeEventListener(changed, run);
}
