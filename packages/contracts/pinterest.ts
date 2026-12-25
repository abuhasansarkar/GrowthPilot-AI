import { demoAction } from "./instagram";
import { lengthOf, limits, type Item } from "./studio";
// Fictional boards. A real Pin belongs to one board.
export const pinterestBoards = ["driveway_ideas", "home_care_tips"] as const;
export const pinterestAction = demoAction(pinterestBoards);
export function pinterestProblem(item: Item) {
  if (item.channel !== "Pinterest" || item.graphic?.layout !== "tall")
    return "Attach a tall graphic in Studio for Pinterest simulation.";
  if (!item.graphic.alt.trim()) return "Add image alt text.";
  if (item.title.length > 100) return "Shorten the title to 100 characters.";
  if (lengthOf(item) > limits.Pinterest)
    return "Shorten the description to 800 characters.";
  if (item.cta.length > 2048) return "Use a shorter link.";
}
