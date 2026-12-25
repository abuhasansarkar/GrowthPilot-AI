# P00 HTTP API

The browser uses Next.js routes on 3000. Nest listens on loopback 4000. GET /docs and /docs-json expose Swagger UI and OpenAPI.

| Nest GET                          | Next GET                  | Result                                                               |
| --------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| /health                           | /health                   | 200 alive when process responds                                      |
| /ready                            | /api/ready                | 200 healthy or 503 degraded with database, redis and worker booleans |
| /v1/demo/harbor or /v1/demo/north | /api/harbor or /api/north | One fictional profile, no IDs, credentials or cross-tenant joins     |
| /v1/destinations                  | /api/destinations         | Three preview-only labels with connected false                       |

Unknown demo slugs and disabled demo endpoints return 404 at Nest. The proxy rejects unknown routes and reports invalid or unreachable upstream data with 502. /privacy, /disconnect and /deletion are local information pages. No token revocation or data erasure is implied.
