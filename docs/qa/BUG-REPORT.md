# Bug report

Environment সবার জন্য একই। Windows, local production build, synthetic data, phase/qa-audit। Browser-নির্দিষ্ট তথ্য সংশ্লিষ্ট সারিতে। [Reproduction log](evidence/reproduction.md) ও [test outcomes](test-results/) দেখুন।

## BUG-001 · P3 · Tooling

| Field                   | Record                                             |
| ----------------------- | -------------------------------------------------- |
| Role                    | Developer                                          |
| Reproduce               | Windows fresh checkout-এ pnpm format:check         |
| Expected                | LF files clean                                     |
| Observed                | ১৯৮টি file mismatch                                |
| Root cause              | Git autocrlf ও formatter-এর newline ভিন্ন           |
| Affected files          | .gitattributes                                     |
| Fix                     | Text checkout LF, binary exception                 |
| Regression and evidence | pnpm format:check                                  |
| Retest                  | PASS · local                                       |
| Remaining risk          | পুরোনো checkout-এর CRLF আলাদাভাবে ঠিক করতে হতে পারে |
| Status                  | Fixed                                              |

## BUG-002 · P2 · Sign-up

| Field                   | Record                                                              |
| ----------------------- | ------------------------------------------------------------------- |
| Role                    | Visitor                                                             |
| Reproduce               | Registration-এ proxy থেকে HTML 200 ফেরান                            |
| Expected                | Retry message, inputs intact                                        |
| Observed                | ভুল success, retry message অনুপস্থিত                                   |
| Root cause              | JSON parse failure-কে null success ধরা হচ্ছিল                        |
| Affected files          | apps/web/app/request.ts                                             |
| Fix                     | Invalid JSON ও ফাঁকা auth response প্রত্যাখ্যান, বৈধ empty command রাখা |
| Regression and evidence | resilience.spec.ts · non-JSON registration                          |
| Retest                  | PASS · local                                                        |
| Remaining risk          | সব সফল JSON-এর field-level schema যাচাই হয় না                       |
| Status                  | Fixed                                                               |

## BUG-003 · P2 · Dashboard

| Field                   | Record                                      |
| ----------------------- | ------------------------------------------- |
| Role                    | Member                                      |
| Reproduce               | দুটি refresh-এর প্রথমটি পরে 503 ফেরান         |
| Expected                | নতুন workspace থাকবে                         |
| Observed                | পুরোনো error selection সরায়                  |
| Root cause              | Catch-এ request version guard অনুপস্থিত       |
| Affected files          | apps/web/app/workspace/dashboard.tsx        |
| Fix                     | বর্তমান version-এর error-ই প্রয়োগ             |
| Regression and evidence | resilience.spec.ts · delayed failed refresh |
| Retest                  | PASS · local                                |
| Remaining risk          | অন্য screen-এ একই interleaving যাচাই সীমিত   |
| Status                  | Fixed                                       |

## BUG-004 · P2 · Calendar

| Field                   | Record                                               |
| ----------------------- | ---------------------------------------------------- |
| Role                    | Owner                                                |
| Reproduce               | America/New_York-এ 2027-01-01T02:15Z সময়ে খুলুন        |
| Expected                | 2026-12-31                                           |
| Observed                | 2027-01-01                                           |
| Root cause              | প্রথম render-এ UTC date স্থির হয়ে যেত                  |
| Affected files          | apps/web/app/workspace/calendar/screen.tsx           |
| Fix                     | Explicit date না থাকলে workspace day, Today-তে reset |
| Regression and evidence | resilience.spec.ts · calendar opens, brief.test.ts   |
| Retest                  | PASS · local                                         |
| Remaining risk          | প্রতি locale-এর formatting যাচাই হয়নি                 |
| Status                  | Fixed                                                |

## BUG-005 · P2 · Planner quantity

| Field                   | Record                                                        |
| ----------------------- | ------------------------------------------------------------- |
| Role                    | Editor                                                        |
| Reproduce               | Generate five Facebook posts for next week.                   |
| Expected                | ৫টি                                                           |
| Observed                | ১টি                                                           |
| Root cause              | শব্দের তালিকা চার পর্যন্ত ছিল                                    |
| Affected files          | packages/contracts/planner.ts                                 |
| Fix                     | zero থেকে twelve পর্যন্ত parse                                  |
| Regression and evidence | brief.test.ts · written channel, resilience.spec.ts · planner |
| Retest                  | PASS · local                                                  |
| Remaining risk          | Relative date আলাদাভাবে নিশ্চিত করতে হবে                       |
| Status                  | Fixed                                                         |

## BUG-006 · P2 · Planner time

| Field                   | Record                                                            |
| ----------------------- | ----------------------------------------------------------------- |
| Role                    | Editor                                                            |
| Reproduce               | Schedule at 10 am and 14:00                                       |
| Expected                | একটি সময় চাইবে                                                    |
| Observed                | বিরোধ ধরা পড়ত না                                                  |
| Root cause              | মিশ্র 12h ও 24h format একসঙ্গে তুলনা হয়নি                            |
| Affected files          | packages/contracts/planner.ts                                     |
| Fix                     | Valid local clock normalize, invalid ও conflicting time প্রত্যাখ্যান |
| Regression and evidence | brief.test.ts · contradictory, resilience.spec.ts · planner       |
| Retest                  | PASS · local                                                      |
| Remaining risk          | Custom language grammar সীমিত                                     |
| Status                  | Fixed                                                             |

## BUG-007 · P2 · Sign-in layout

| Field                   | Record                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------- |
| Role                    | Visitor                                                                                 |
| Reproduce               | 1440×900-এ /account খুলে auth status দেরি করান                                           |
| Expected                | Email field সর্বোচ্চ ১px সরবে                                                             |
| Observed                | y 342 থেকে 295, CLS 0.1768                                                              |
| Root cause              | Loading container ও Google slot-এর মাপ আলাদা                                            |
| Affected files          | apps/web/app/account/page.tsx                                                           |
| Fix                     | একই main container ও স্থির 95px slot                                                     |
| Regression and evidence | resilience.spec.ts · account status, screenshots/before-loading.png ও after-loading.png |
| Retest                  | PASS · local                                                                            |
| Remaining risk          | Field CLS অজানা                                                                         |
| Status                  | Fixed                                                                                   |

## BUG-008 · P3 · OpenAPI

| Field                   | Record                                                                         |
| ----------------------- | ------------------------------------------------------------------------------ |
| Role                    | Developer                                                                      |
| Reproduce               | /docs-json-এ health ও destinations দেখুন                                        |
| Expected                | দুটির response contract থাকবে                                                   |
| Observed                | দুটিরই content অনুপস্থিত                                                          |
| Root cause              | Swagger-এ ওই schema যুক্ত ছিল না                                                 |
| Affected files          | apps/api/app.ts, tests/integration.test.ts                                     |
| Fix                     | Public response schema যুক্ত এবং সাতটি destination যাচাই                         |
| Regression and evidence | integration.test.ts · public JSON contracts, evidence/api-before.csv ও api.csv |
| Retest                  | PASS · local                                                                   |
| Remaining risk          | আরও ৬১টি operation-এর body প্রয়োজনীয়তা পর্যালোচনা বাকি                           |
| Status                  | Fixed                                                                          |

## BUG-009 · P2 · Sign out

| Field                   | Record                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| Role                    | Member                                                                                            |
| Reproduce               | WebKit-এ dashboard খোলার সঙ্গে Sign out                                                            |
| Expected                | Account-এ ফিরবে, আর protected fetch হবে না                                                        |
| Observed                | Notices GET 401 ও console error                                                                   |
| Root cause              | Session শেষ হওয়ার পরও refresh ও polling চলত                                                       |
| Affected files          | apps/web/app/workspace/dashboard.tsx, apps/web/app/workspace/notices.tsx, apps/web/app/request.ts |
| Fix                     | Sign out-এ refresh বাতিল, unmount-এ polling abort, ব্যর্থ হলে refresh পুনরায় চালু                     |
| Regression and evidence | layout.spec.ts · logout HTTP এবং console check                                                    |
| Retest                  | PASS · local                                                                                      |
| Remaining risk          | অন্য tab-এ session expiry আলাদা ঘটনা                                                               |
| Status                  | Fixed                                                                                             |
