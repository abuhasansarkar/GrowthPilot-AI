import {
  features,
  type Features,
} from "../../../../../packages/contracts/features";
// The API knows the switches of this server. The website never reads them, so a
// page and its data are always offered together.
export async function offers(part: keyof Features) {
  const response = await fetch(process.env.API_URL + "/v1/app", {
    cache: "no-store",
  });
  if (!response.ok) throw Error("Server settings temporarily unavailable");
  const list = features.safeParse((await response.json()).features);
  return list.success && list.data[part];
}
