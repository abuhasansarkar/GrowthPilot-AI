import { ConflictException } from "@nestjs/common";
import { linkedInProblem } from "../contracts/linkedin";
import { body, type Item } from "../contracts/studio";
import { photo } from "./photo";
export async function prepareLinkedIn(item: Item, png?: Uint8Array) {
  const problem = linkedInProblem(item);
  if (problem) throw new ConflictException(problem);
  const caption = body(item) + "\n\n" + item.cta;
  return { caption, ...(await photo(item, png)) };
}
