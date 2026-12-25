import { demoAction } from "./instagram";
import { lengthOf, type Item } from "./studio";
// Fictional locations. A real post belongs to one verified location.
export const googleLocations = ["harbor_tampa", "harbor_orlando"] as const;
export const googleAction = demoAction(googleLocations);
export function googleProblem(item: Item) {
  if (item.channel !== "Google Business")
    return "Choose a Google Business draft.";
  if (item.graphic && !item.graphic.alt.trim()) return "Add image alt text.";
  if (lengthOf(item) > 1500) return "Shorten the text to 1,500 characters.";
}
