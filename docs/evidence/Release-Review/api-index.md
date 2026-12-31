# GrowthPilot response index

146 OpenAPI operations. A trailing question mark denotes an optional query parameter. Use the JSON schema for nested objects and alternatives. Bearer marks routes for signed-in app users. Other routes can require a browser session, link, signature or provider credentials. Replay marks support for the optional Idempotency-Key header.

| Method | Path                                                      | Query                         | Bearer | Replay | HTTP | Successful response   |
| ------ | --------------------------------------------------------- | ----------------------------- | ------ | ------ | ---- | --------------------- |
| GET    | `/health`                                                 | —                             | —      | —      | 200  | application/json      |
| GET    | `/ready`                                                  | —                             | —      | —      | 200  | application/json      |
| POST   | `/v1/account/close`                                       | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/app`                                                 | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/app/links/android`                                   | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/app/links/ios`                                       | —                             | —      | —      | 200  | application/json      |
| POST   | `/v1/billing/sandbox/webhook`                             | —                             | —      | —      | 201  | application/json      |
| POST   | `/v1/billing/webhook`                                     | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/channels/{wid}`                                      | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/channels/{wid}/{network}`                            | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/channels/{wid}/{network}/start`                      | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/channels/callback`                                   | —                             | —      | —      | 303  | Location header       |
| POST   | `/v1/connect`                                             | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/crm-receiver`                                        | —                             | —      | —      | 201  | application/json      |
| GET    | `/v1/demo/{slug}`                                         | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/destinations`                                        | —                             | —      | —      | 200  | application/json      |
| POST   | `/v1/email-choice`                                        | —                             | —      | —      | 201  | application/json      |
| POST   | `/v1/events/{wid}`                                        | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/facebook/{wid}`                                      | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/facebook/{wid}`                                      | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/facebook/{wid}/start`                                | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/facebook/callback`                                   | —                             | —      | —      | 303  | Location header       |
| POST   | `/v1/forms/{wid}/{key}`                                   | —                             | —      | —      | 200  | application/json      |
| GET    | `/v1/google-search/{wid}`                                 | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/google-search/{wid}`                                 | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/google-search/{wid}/start`                           | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/google-search/callback`                              | —                             | —      | —      | 303  | Location header       |
| GET    | `/v1/media/{token}/image.jpg`                             | —                             | —      | —      | 200  | image/jpeg            |
| GET    | `/v1/portfolio`                                           | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/sessions`                                            | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/sessions`                                            | —                             | —      | —      | 201  | application/json      |
| DELETE | `/v1/sessions/{id}`                                       | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/sessions/browser`                                    | —                             | —      | —      | 201  | application/json      |
| GET    | `/v1/sessions/current`                                    | —                             | Yes    | —      | 200  | application/json      |
| PUT    | `/v1/sessions/current/device`                             | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/sessions/handoff`                                    | —                             | —      | —      | 201  | application/json      |
| POST   | `/v1/sessions/verify`                                     | —                             | —      | —      | 201  | application/json      |
| POST   | `/v1/shared-reports`                                      | —                             | —      | —      | 201  | application/json      |
| GET    | `/v1/workspaces`                                          | q?                            | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces`                                          | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{id}`                                     | —                             | Yes    | —      | 200  | application/json      |
| PUT    | `/v1/workspaces/{id}`                                     | —                             | Yes    | Yes    | 200  | application/json      |
| POST   | `/v1/workspaces/{id}/access`                              | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/activity`                           | group?, cursor?               | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/ads`                                | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/ads`                                | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/approvals`                          | cursor?, limit?, view?        | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/approvals/{id}`                     | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/automation`                         | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/automation`                         | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/billing`                            | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/billing`                            | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/billing/automation-export`          | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/billing/checkout`                   | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/billing/export`                     | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/billing/growth-export`              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/billing/portal`                     | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/brand`                              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/brand/manual`                       | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/calendar`                           | to, from                      | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/calendar`                           | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/campaigns`                          | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/campaigns`                          | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/campaigns/{cid}/assist`             | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/campaigns/{cid}/studio`             | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/campaigns/{cid}/studio`             | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/campaigns/{cid}/studio/assets`      | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/campaigns/{cid}/studio/demo/{kind}` | —                             | Yes    | —      | 200  | text/plain            |
| POST   | `/v1/workspaces/{wid}/campaigns/{cid}/studio/render`      | —                             | Yes    | —      | 201  | image/png             |
| POST   | `/v1/workspaces/{wid}/campaigns/interpret`                | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/client-pilot`                       | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/client-pilot`                       | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/client-reports`                     | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/client-reports`                     | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/client-reports/logo`                | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/client-reports/revoke`              | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/crm`                                | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/crm`                                | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/economics`                          | to, from                      | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/economics`                          | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/economics/preview`                  | —                             | Yes    | Yes    | 201  | application/json      |
| PATCH  | `/v1/workspaces/{wid}/facts/{id}`                         | —                             | Yes    | Yes    | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/followups`                          | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/followups`                          | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/home`                               | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/ideas`                              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/ideas`                              | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/inbox`                              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/inbox`                              | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/inbox/webhook`                      | —                             | —      | —      | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/insights`                           | channel?, campaign?, to, from | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/insights/demo`                      | —                             | Yes    | Yes    | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/insights/export`                    | channel?, campaign?, to, from | Yes    | —      | 200  | text/csv              |
| POST   | `/v1/workspaces/{wid}/insights/key`                       | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/journeys`                           | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/journeys`                           | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/journeys/mine`                      | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/journeys/mine`                      | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/notices`                            | cursor?, limit?               | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/notices`                            | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/outcomes`                           | segment, month                | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/outcomes`                           | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/overview`                           | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/portal`                             | —                             | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/reviews`                            | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews`                            | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/reviews/{rid}/image`                | width?                        | Yes    | —      | 200  | image/png, image/jpeg |
| POST   | `/v1/workspaces/{wid}/reviews/batch`                      | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/channel/verify`             | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/connect`                    | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/facebook`                   | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/facebook/verify`            | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/google`                     | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/google/revoke`              | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/instagram`                  | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/instagram/revoke`           | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/linkedin`                   | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/linkedin/revoke`            | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/pinterest`                  | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/pinterest/revoke`           | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/reconcile`                  | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/submit`                     | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/threads`                    | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/threads/revoke`             | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/website/connect`            | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/wordpress/disconnect`       | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/reviews/wordpress/inspect`          | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/sales`                              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/sales`                              | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/sales/monthly`                      | segment, month                | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/sales/preview`                      | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/scans`                              | —                             | Yes    | Yes    | 202  | application/json      |
| GET    | `/v1/workspaces/{wid}/schedule`                           | to, from                      | Yes    | —      | 200  | application/json      |
| GET    | `/v1/workspaces/{wid}/search`                             | q                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/sites`                              | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/sites/{id}/seo`                     | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/sites/{id}/verify`                  | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/strategy`                           | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/strategy`                           | —                             | Yes    | Yes    | 201  | application/json      |
| POST   | `/v1/workspaces/{wid}/strategy/advise`                    | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/tasks`                              | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/tasks`                              | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/tasks/open`                         | cursor?, limit?               | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/tasks/status`                       | —                             | Yes    | Yes    | 201  | application/json      |
| GET    | `/v1/workspaces/{wid}/weekly-reports`                     | —                             | Yes    | —      | 200  | application/json      |
| POST   | `/v1/workspaces/{wid}/weekly-reports`                     | —                             | Yes    | Yes    | 201  | application/json      |
