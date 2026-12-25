import { ConflictException } from "@nestjs/common";
import { pinterestProblem } from "../contracts/pinterest";
import { body, type Item } from "../contracts/studio";
import { photo } from "./photo";
// A Pin has its own title and link fields, so the link stays out of the text.
export async function preparePinterest(item: Item, png?: Uint8Array) {
  const problem = pinterestProblem(item);
  if (problem) throw new ConflictException(problem);
  return {
    title: item.title,
    caption: body(item),
    url: item.cta,
    ...(await photo(item, png)),
  };
}
