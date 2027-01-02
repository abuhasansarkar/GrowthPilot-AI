import {
  ApiBody,
  ApiResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  type SchemaObject,
} from "@nestjs/swagger";
import { z } from "zod";
// Lets the contract check find the rules behind a documented answer.
const contracts = new WeakMap<object, z.ZodType>();
export const contractOf = (schema?: object) => schema && contracts.get(schema);
// Describe what clients submit, before defaults and transformations.
export function inputSchema(contract: z.ZodType): SchemaObject {
  const doc = z.toJSONSchema(contract, { target: "openapi-3.0", io: "input" });
  delete doc.$schema;
  contracts.set(doc, contract);
  return doc as SchemaObject;
}
export function JsonBody(contract: z.ZodType) {
  return ApiBody({ required: true, schema: inputSchema(contract) });
}
export const Returns = (contract: z.ZodType) =>
  ApiOkResponse({ schema: inputSchema(contract) });
export const Creates = (contract: z.ZodType) =>
  ApiCreatedResponse({ schema: inputSchema(contract) });
export const Accepted = (contract: z.ZodType) =>
  ApiResponse({
    status: 202,
    description: "Scan queued. Read statusUrl for progress.",
    schema: inputSchema(contract),
  });
export const PageReturn = (description: string, location: string) =>
  ApiResponse({
    status: 303,
    description,
    headers: {
      Location: {
        description: location,
        schema: { type: "string", format: "uri" },
      },
    },
  });
export const BrowserReturn = () =>
  PageReturn(
    "Continue in the browser after provider authorization.",
    "Workspace settings URL",
  );
const attachment = {
  "Content-Disposition": {
    description: "Attachment filename",
    schema: { type: "string" as const },
  },
};
export const ArchiveReply = (contract: z.ZodType) =>
  ApiOkResponse({
    description: "Private JSON export",
    headers: attachment,
    schema: inputSchema(contract),
  });
type Mime = "image/jpeg" | "image/png" | "text/plain" | "text/csv";
export const FileReply = (mimes: Mime | Mime[], status: 200 | 201) => {
  const all = [mimes].flat(),
    image = all[0]!.startsWith("image/");
  return ApiResponse({
    status,
    description: image ? "Image bytes" : "UTF-8 text",
    headers: all.includes("text/csv") ? attachment : undefined,
    content: Object.fromEntries(
      all.map((mime) => [
        mime,
        {
          schema: {
            type: "string",
            ...(image ? { format: "binary" } : {}),
          },
        },
      ]),
    ),
  });
};
