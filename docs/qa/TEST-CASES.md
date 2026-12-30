# Test cases

QA-র disposable local stack ও synthetic user দিয়ে শুরু করুন। ভূমিকাগুলো ও সংশ্লিষ্ট route [matrix](TRACEABILITY-MATRIX.md)-এ দেওয়া আছে। BLOCKED case অনুমোদন ছাড়া চালানো হয়নি। Missing বা partial row-এ পুরো journey যাচাই হয়নি। Actual ফলের বিস্তারিত test title, verification log ও [bug record](BUG-REPORT.md)-এ আছে।

| Case   | Feature | Action                                                                    | Expected                                                                   | Result                |
| ------ | ------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------- |
| TC-001 | F-001   | Seed ও ready probe দেখে Harbor এবং North পড়ুন                              | Four checks and correct demo records                                       | PASS                  |
| TC-002 | F-002   | নতুন ঠিকানা দিয়ে signup, Mailpit verification, reset ও HTML 200 replay করুন | Verify email, reject malformed response and reset password                 | PASS                  |
| TC-003 | F-003   | Invite পাঠিয়ে accept, cancel ও ownership transfer করুন                     | Invite, cancel, transfer and enforce final owner                           | PASS                  |
| TC-004 | F-004   | Role বদলে সরাসরি detail পড়ুন এবং pooled connection পুনর্ব্যবহার করুন           | Respect grants and clear context on pool reuse                             | PASS                  |
| TC-005 | F-005   | Grace expiry, OTP এবং reset-এর পরে পুরোনো session যাচাই করুন                | Require challenge after grace and revoke sessions                          | PASS                  |
| TC-006 | F-006   | প্রথম list call আটকে নতুন refresh শেষ করে পুরোনোটিকে 503 দিন                 | Do not let older failures erase current selection                          | PASS                  |
| TC-007 | F-007   | Keyboard দিয়ে demo business বদলান                                         | Switch Harbor to North with keyboard and clear prior values                | PASS                  |
| TC-008 | F-008   | Demo site verify, consent, scan, fact edit ও lock করে rescan করুন          | Verify before scanning and protect corrections on rescan                   | PASS                  |
| TC-009 | F-009   | SEO audit চালিয়ে issue ignore করে আবার scan করুন                           | Flag fixture issues and retain ignored issues on rescan                    | PASS                  |
| TC-010 | F-010   | Approved source দিয়ে compile করুন, এরপর CTA বাদ দিয়ে আবার চেষ্টা করুন        | Reject unsafe or incomplete inputs and use approved sources                | PASS                  |
| TC-011 | F-011   | Command-এ five Facebook ও noon দিন, পরে 10 am and 14:00 দিন               | Five means five, contradictions prompt clarification                       | PASS                  |
| TC-012 | F-012   | Draft edit ও reload করুন, image rights পরীক্ষা করুন                          | Persist edits, enforce image rights and require review                     | PASS                  |
| TC-013 | F-013   | Review চেয়ে revision বদলে পুরোনো approval ব্যবহার করে দেখুন                  | Approve only the reviewed content and hold changed versions                | PASS                  |
| TC-014 | F-014   | Disposable local WordPress-এ wordpress:check চালান                        | Protect duplicate slugs, edited drafts, alt text and revoked credentials   | PASS                  |
| TC-015 | F-015   | Approved demo post ও uncertain outcome পরীক্ষা করুন                         | Check approved demo delivery and uncertain outcomes                        | PASS                  |
| TC-016 | F-016   | Photo submit করে receipt ও destination মিলান                              | Bind account and approved image to one receipt                             | PASS                  |
| TC-017 | F-017   | Text ও photo দিয়ে পুনরায় submit এবং disconnect করুন                         | Handle photo, duplicate attempts and stale connection                      | PASS                  |
| TC-018 | F-018   | Location, photo ও CTA দিয়ে demo publish করুন                               | Preserve destination, CTA and attribution                                  | PASS                  |
| TC-019 | F-019   | সীমার বেশি text ও একটি valid photo post দিন                               | Enforce limits and receipt                                                 | PASS                  |
| TC-020 | F-020   | Board ও image নির্বাচন করে duplicate attempt করুন                           | Match board and tall image to approved version                             | PASS                  |
| TC-021 | F-021   | New York zone-এ UTC বছর বদলের সময় Calendar খুলে Next ও Today চাপুন          | Correct initial month, today and ambiguous times                           | PASS                  |
| TC-022 | F-022   | Dispatcher পুনরায় চালিয়ে rate limit ও delayed acknowledgment পরীক্ষা করুন    | Survive restart, back off and hold ambiguous results                       | PASS                  |
| TC-023 | F-023   | Rule cap ও pause দিয়ে batch পুনরায় চালান                                   | Respect caps, approval and pause                                           | PASS                  |
| TC-024 | F-024   | Editor থেকে client-কে দিন, revision চেয়ে নতুনটি approve করুন                | Request changes and approve revised work in assigned client                | PASS                  |
| TC-025 | F-025   | একই event দুবার দিয়ে attribution দেখুন                                      | Deduplicate leads, enforce consent and attribution window                  | PASS                  |
| TC-026 | F-026   | দুটি সময়সীমা বেছে sync বন্ধ করে export পরীক্ষা করুন                           | Calculate weighted totals and distinguish stale or missing data            | PASS                  |
| TC-027 | F-027   | Trial expiry, upgrade, downgrade, refund ও cancellation দিন               | Signed events govern limits, renewal and cancellation                      | PASS                  |
| TC-028 | F-028   | শেষ credit-এ দুটি সমসাময়িক request দিন                                     | Serialize reservations and release on failure                              | PASS                  |
| TC-029 | F-029   | Quiet hours ও removed member দিয়ে local digest চালান                      | Respect quiet hours and membership removal                                 | PASS                  |
| TC-030 | F-030   | Owner দিয়ে support audit ও data export খুলুন                                | Audit support and exercise export                                          | PASS                  |
| TC-031 | F-031   | Tab, Enter ও axe দিয়ে asserted states পরীক্ষা করুন                          | Keyboard navigation and zero violations in asserted states                 | PASS                  |
| TC-032 | F-032   | Google status ধরে রেখে এবং ছেড়ে email field মাপুন                          | Delayed status moves email field by at most one pixel                      | PASS                  |
| TC-033 | F-033   | প্রতি route-এ ১২টি width দিয়ে document ও image state পড়ুন                   | No horizontal overflow or broken images at twelve sizes                    | PASS                  |
| TC-034 | F-034   | Isolated backup restore করে নির্বাচিত row মিলান                            | Restored selected records match                                            | PASS                  |
| TC-035 | F-035   | QA Redis বন্ধ ও চালু করে ready দেখুন                                         | Display degraded state and recover after restart                           | PASS                  |
| TC-036 | F-036   | Rollback script-এ dataset insert, aggregate ও count মিলান                 | 100 campaigns, 1000 versions, 10000 events and 10000 daily rows and 5% CTR | PASS                  |
| TC-037 | F-037   | Authorized test tenant-এ consent করে callback মিলান                       | Real external consent and callback                                         | BLOCKED               |
| TC-038 | F-038   | Approved budget-এ benchmark prompts চালিয়ে blind review নিন               | Provider response, cost, latency and human score                           | BLOCKED               |
| TC-039 | F-039   | Approved staging draft তৈরি করে remote content ও revoke যাচাই করুন         | Confirm receipt on approved staging site                                   | BLOCKED               |
| TC-040 | F-040   | নির্দিষ্ট network-এর অনুমোদিত test account-এ receipt মিলান                   | Verify independent remote receipt                                          | BLOCKED               |
| TC-041 | F-041   | Test property-এর তারিখ ও totals মিলান                                     | Compare live authorized data                                               | BLOCKED               |
| TC-042 | F-042   | Provider test checkout, verified webhook ও refund মিলান                   | Provider-backed checkout and reconciliation                                | BLOCKED               |
| TC-043 | F-043   | Hosted alert এবং privacy approval যাচাই করুন                               | Verify alert delivery and owner signoff                                    | BLOCKED               |
| TC-044 | F-044   | একাধিক বার্তায় plan বদলে cancellation দেখুন                                 | Multi-turn memory, approval and cancellation                               | PARTIALLY IMPLEMENTED |
| TC-045 | F-045   | Rich editor ও variant pack সম্পূর্ণ হলে পুনরায় চালান                          | Full formatting and batch variant controls                                 | PARTIALLY IMPLEMENTED |
| TC-046 | F-046   | Client branding দিয়ে PDF বের করুন                                          | Branded per-client reports                                                 | NOT IMPLEMENTED       |
| TC-047 | F-047   | CRM attribution ও refund মিলান                                            | Reconcile revenue and refunds                                              | NOT IMPLEMENTED       |
| TC-048 | F-048   | Comments থেকে reply queue যাচাই করুন                                       | Route comments and replies                                                 | NOT IMPLEMENTED       |
| TC-049 | F-049   | Screen reader ও 200% zoom-এ signin থেকে approval পর্যন্ত যান                | Screen reader and high zoom journey                                        | NOT TESTED            |
| TC-050 | F-050   | অনুমোদিত staging canary-তে failover মাপুন                                   | Prove production RPO and RTO                                               | NOT TESTED            |
| TC-051 | F-051   | Swagger schema এবং public response মিলান                                  | Document and validate health and seven destinations                        | PASS                  |
| TC-052 | F-052   | Dashboard খোলামাত্র Sign out চাপুন                                          | Return to account without stale HTTP 401 on notices                        | PASS                  |
| TC-053 | F-053   | Prior build দিয়ে restore ও failed boot যাচাই করুন                          | Detect stale boot, preserve queue and approvals                            | PASS                  |
| TC-054 | F-054   | Quick load দিয়ে demo read latency সংগ্রহ করুন                               | 20 clients for 10 seconds with p95 below 500 ms                            | PASS                  |
| TC-055 | F-055   | Admin console উপলব্ধ হলে operator permissions পরীক্ষা করুন                   | Separate platform-wide console                                             | NOT IMPLEMENTED       |
