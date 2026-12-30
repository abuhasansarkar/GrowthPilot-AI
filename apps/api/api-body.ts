import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  type SchemaObject,
} from "@nestjs/swagger";
import { z } from "zod";
// Describe what clients submit, before defaults and transformations.
export function inputSchema(contract: z.ZodType): SchemaObject {
  const doc = z.toJSONSchema(contract, { target: "openapi-3.0", io: "input" });
  delete doc.$schema;
  return doc as SchemaObject;
}
export function JsonBody(contract: z.ZodType) {
  return ApiBody({ required: true, schema: inputSchema(contract) });
}
export const Returns = (contract: z.ZodType) =>
  ApiOkResponse({ schema: inputSchema(contract) });
export const Creates = (contract: z.ZodType) =>
  ApiCreatedResponse({ schema: inputSchema(contract) });
