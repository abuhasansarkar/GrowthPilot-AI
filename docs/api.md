# P00 HTTP API

The browser uses Next.js routes on 3000. Nest listens on loopback 4000. GET /docs and /docs-json expose Swagger UI and OpenAPI.

| Nest GET                          | Next GET                  | Result                                                               |
| --------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| /health                           | /health                   | 200 alive when process responds                                      |
| /ready                            | /api/ready                | 200 healthy or 503 degraded with database, redis and worker booleans |
| /v1/demo/harbor or /v1/demo/north | /api/harbor or /api/north | One fictional profile, no IDs, credentials or cross-tenant joins     |
| /v1/destinations                  | /api/destinations         | Three preview-only labels with connected false                       |

Unknown demo slugs and disabled demo endpoints return 404 at Nest. The proxy rejects unknown routes and reports invalid or unreachable upstream data with 502. /privacy, /disconnect and /deletion are local information pages. No token revocation or data erasure is implied.

## P01 access

Better Auth is mounted at /api/auth. Allowed flows include sign-up/email, verify-email, sign-in/email, get-session, sign-out, request-password-reset, reset-password, revoke-other-sessions and two-factor enrollment, TOTP and recovery verification. Writes require the configured Origin and browser cookies. Mail is captured locally.

- GET /v1/workspaces?q= returns the caller's memberships filtered by business name.
- POST /v1/workspaces creates an owner membership and brand under the caller's payer organization. Requires MFA.
- GET /v1/workspaces/{id} returns a profile. Only owners receive the team and invitation lists.
- POST /v1/workspaces/{id}/access accepts invite, accept, cancel, role, remove or transfer. Use the strict schemas in packages/contracts/access.ts. Invite lifetime is 48 hours. Transfer requires a current password and a member with MFA.

Missing session returns 401. Wrong origin or insufficient permissions returns 403. Nonmember detail returns 404. Owner removal or an ineligible transfer returns 409. Invalid form data returns 400. Reauthentication throttling returns 429. The Better Auth routes use the library contract outside Nest Swagger.

## Google sign-in

GET /api/auth/status returns googleEnabled, challenge and a minimal user profile only when allowed. POST /api/auth/google requires the application Origin, fixes provider, callback and scopes on the server and returns the authorization URL with state cookies. GET /api/auth/callback/google passes the state-bound code to Better Auth. With missing configuration the Google routes return 404. The generic social endpoint remains closed. Google sessions pending a second factor cannot read or write workspace data.
