# Sanitized failure evidence

Local runs থেকে বাছাই করা ফল। Private request bodies, credentials, account identifiers ও browser traces বাদ দেওয়া হয়েছে।

| Defect  | Before                            | After                                      |
| ------- | --------------------------------- | ------------------------------------------ |
| BUG-001 | ১৯৮টি file mismatch               | LF files clean                             |
| BUG-002 | ভুল success, retry message অনুপস্থিত | Retry message, inputs intact               |
| BUG-003 | পুরোনো error selection সরায়        | নতুন workspace থাকবে                        |
| BUG-004 | 2027-01-01                        | 2026-12-31                                 |
| BUG-005 | ১টি                               | ৫টি                                        |
| BUG-006 | বিরোধ ধরা পড়ত না                  | একটি সময় চাইবে                             |
| BUG-007 | y 342 থেকে 295, CLS 0.1768        | Email field সর্বোচ্চ ১px সরবে                |
| BUG-008 | দুটিরই content অনুপস্থিত             | দুটির response contract থাকবে               |
| BUG-009 | Notices GET 401 ও console error   | Account-এ ফিরবে, আর protected fetch হবে না |

প্রথম ৩টি resilience test-এর তিনটিই সংশোধনের আগে ব্যর্থ হয়। brief.test.ts-এ ৪টির মধ্যে ২টি ব্যর্থ হয়। Chrome layout-এর প্রথম sweep-এ একটি console error ছিল। WebKit-এর দ্বিতীয় run-এ logout-এর সময় GET /v1/workspaces/{id}/notices → 401 পাওয়া যায়। Network ও console assertion রেখে পুনরায় চালানো হয়েছে।

Sign-in field-এর before/after অবস্থান 342 → 295 এবং 295 → 295। [Lab before](lab-before.json), [lab after](lab.json), [initial loading](../screenshots/before-loading.png), [corrected loading](../screenshots/after-loading.png), [loaded](../screenshots/after-loaded.png)।
