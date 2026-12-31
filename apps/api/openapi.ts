import { usesSession, canReplay } from "../../packages/contracts/replay";
import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { z } from "zod";
import { inputSchema } from "./api-body";

export function apiDocument(app: INestApplication) {
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("GrowthPilot")
      .setVersion("1")
      .addBearerAuth({
        type: "http",
        scheme: "bearer",
        description: "Token of a phone app from POST /v1/sessions.",
      })
      .setDescription(
        "Use a verified session for private operations. Refresh on revision conflicts. Provider callbacks, signed webhooks and exports require their own handling.",
      )
      .build(),
  );
  doc.components ??= {};
  doc.components.responses ??= {};
  const error = inputSchema(
    z.object({
      statusCode: z.int(),
      code: z
        .string()
        .describe(
          "Stable name of the reason. Treat an unknown one like its HTTP status.",
        ),
      message: z.union([z.string(), z.array(z.string())]),
      retryable: z
        .boolean()
        .describe("The same request can work later without a correction."),
      field: z.string().optional().describe("First field to correct."),
      fields: z.array(z.string()).optional(),
      error: z.string().optional(),
      trace: z.string().optional(),
    }),
  );
  doc.components.responses.ApiError = {
    description:
      "Request failed. Check input (400), sign in again (401), check permission or MFA (403), refresh stale data (409), or wait for Retry-After (429). Repeat a write only with the same Idempotency-Key.",
    headers: {
      "Retry-After": {
        description: "Seconds to wait when rate limited",
        schema: { type: "integer", minimum: 0 },
      },
    },
    content: { "application/json": { schema: error } },
  };
  for (const [route, path] of Object.entries(doc.paths)) {
    for (const key of ["get", "post", "put", "patch", "delete"] as const) {
      const op = path[key];
      if (!op) continue;
      op.responses.default ??= { $ref: "#/components/responses/ApiError" };
      if (key === "patch" && route.endsWith("/facts/{id}")) {
        const version = op.parameters?.find(
          (p) =>
            "in" in p &&
            p.in === "header" &&
            p.name.toLowerCase() === "if-match",
        );
        if (version && "in" in version) {
          version.description =
            'Current fact revision inside double quotes, for example "3". Reload on 412.';
          version.example = '"3"';
        }
        op.responses[412] = { $ref: "#/components/responses/ApiError" };
      }
      const method = key.toUpperCase();
      if (usesSession(route, method)) op.security = [{ bearer: [] }];
      if (canReplay(route, method))
        (op.parameters ??= []).push({
          name: "Idempotency-Key",
          in: "header",
          required: false,
          description:
            "Use one key per action for 24 hours. Repeat with the same body. A different JSON body returns 409. For file uploads use a new key for every file. Large results may require a refresh.",
          schema: {
            type: "string",
            minLength: 16,
            maxLength: 100,
            pattern: "^[A-Za-z0-9_-]+$",
          },
        });
    }
  }
  return doc;
}
