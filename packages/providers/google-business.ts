import { ConflictException } from "@nestjs/common";
import { googleProblem } from "../contracts/google";
import { body, type Item } from "../contracts/studio";
import { photo } from "./photo";
// A standard post. The tracked link sits in the button, not in the text.
export async function prepareGoogle(item: Item, png?: Uint8Array) {
  const problem = googleProblem(item);
  if (problem) throw new ConflictException(problem);
  const text = {
    caption: body(item),
    button: "LEARN_MORE",
    url: item.cta,
  };
  return { ...text, ...(await photo(item, png)) };
}
