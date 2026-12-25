import { demoAction } from "./instagram";
import { lengthOf, limits, type Item } from "./studio";
export const threadsProfiles = ["harbor_threads", "studio_threads"] as const;
export const threadsAction = demoAction(threadsProfiles);
export function threadsProblem(item: Item) {
  if (item.channel !== "Threads") return "Choose a Threads draft.";
  if (item.graphic && !item.graphic.alt.trim()) return "Add image alt text.";
  if (lengthOf(item) > limits.Threads)
    return "Shorten the text and tracked link to 500 characters. An emoji counts as several.";
}
