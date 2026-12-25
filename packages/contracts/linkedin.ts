import { demoAction } from "./instagram";
import { lengthOf, type Item } from "./studio";
export const linkedInProfiles = ["alex_demo", "harbor_company"] as const;
export const linkedInAction = demoAction(linkedInProfiles);
export function linkedInProblem(item: Item) {
  if (item.channel !== "LinkedIn") return "Choose a LinkedIn draft.";
  if (item.graphic && !item.graphic.alt.trim()) return "Add image alt text.";
  if (lengthOf(item) > 3000)
    return "Shorten the text and tracked link to 3,000 characters.";
}
