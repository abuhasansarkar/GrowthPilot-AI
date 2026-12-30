# Fix history

২৬–২৭ ডিসেম্বর ২০২৬। Reproduction ও retest অনুযায়ী সাজানো। আলাদা commit তৈরি হয়নি।

| ID      | Before                            | Change                                                                        | Verification                                                                            | Result |
| ------- | --------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------ |
| BUG-001 | ১৯৮টি file mismatch               | Text checkout LF, binary exception                                            | pnpm format:check                                                                       | PASS   |
| BUG-002 | ভুল success, retry message অনুপস্থিত | Invalid JSON ও ফাঁকা auth response প্রত্যাখ্যান, বৈধ empty command রাখা           | resilience.spec.ts · non-JSON registration                                              | PASS   |
| BUG-003 | পুরোনো error selection সরায়        | বর্তমান version-এর error-ই প্রয়োগ                                               | resilience.spec.ts · delayed failed refresh                                             | PASS   |
| BUG-004 | 2027-01-01                        | Explicit date না থাকলে workspace day, Today-তে reset                          | resilience.spec.ts · calendar opens, brief.test.ts                                      | PASS   |
| BUG-005 | ১টি                               | zero থেকে twelve পর্যন্ত parse                                                  | brief.test.ts · written channel, resilience.spec.ts · planner                           | PASS   |
| BUG-006 | বিরোধ ধরা পড়ত না                  | Valid local clock normalize, invalid ও conflicting time প্রত্যাখ্যান             | brief.test.ts · contradictory, resilience.spec.ts · planner                             | PASS   |
| BUG-007 | y 342 থেকে 295, CLS 0.1768        | একই main container ও স্থির 95px slot                                           | resilience.spec.ts · account status, screenshots/before-loading.png ও after-loading.png | PASS   |
| BUG-008 | দুটিরই content অনুপস্থিত             | Public response schema যুক্ত এবং সাতটি destination যাচাই                        | integration.test.ts · public JSON contracts, evidence/api-before.csv ও api.csv          | PASS   |
| BUG-009 | Notices GET 401 ও console error   | Sign out-এ refresh বাতিল, unmount-এ polling abort, ব্যর্থ হলে refresh পুনরায় চালু | layout.spec.ts · logout HTTP এবং console check                                          | PASS   |

প্রথম browser harness Windows-এর Chrome channel ভুল করে Firefox ও WebKit-এ পাঠিয়েছিল। আলাদা Playwright config-এ channel unset করা হয়েছে। Planner textarea-তে প্রথম লেখা বসার পর exact label selector মেলেনি। Accessible textbox locator দিয়ে দ্বিতীয় command পূরণ করা হয়েছে। কোনো product assertion সরানো হয়নি।
