import { ConflictException } from "@nestjs/common";
import { threadsProblem } from "../contracts/threads";
import { body, type Item } from "../contracts/studio";
import { photo } from "./photo";
// The link stays in the text. Threads has no separate link field for image posts.
export async function prepareThreads(item: Item, png?: Uint8Array) {
  const problem = threadsProblem(item);
  if (problem) throw new ConflictException(problem);
  return {
    caption: body(item) + "\n\n" + item.cta,
    ...(await photo(item, png)),
  };
}
