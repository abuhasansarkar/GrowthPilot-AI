# Test results

| Suite                             | Run | PASS | FAIL | Evidence                                               |
| --------------------------------- | --- | ---- | ---- | ------------------------------------------------------ |
| Vitest unit                       | 104 | 104  | 0    | [units](test-results/units.json)                       |
| Vitest integration                | 47  | 47   | 0    | [26](test-results/ia.json), [21](test-results/ib.json) |
| Chrome full                       | 33  | 33   | 0    | [Chrome](test-results/final-chrome.json)               |
| Firefox ও WebKit targeted         | 12  | 12   | 0    | [cross](test-results/final-cross.json)                 |
| মোট automated executions          | 196 | 196  | 0    | ১৮৪টি স্বতন্ত্র case                                      |
| Disposable WordPress checks আলাদা | 7   | 7    | 0    | [local checks](test-results/local-checks.json)         |

## ছয়টি ব্যবসায়িক scenario

| Scenario        | প্রমাণ                                                              | পূর্ণ journey-র অবস্থা                                                                                                                       |
| --------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Business owner  | identity.spec.ts, insights.spec.ts, wordpress:check, brief.test.ts | PARTIALLY IMPLEMENTED। Scan থেকে review, scheduling ও conversion পৃথক পরীক্ষায় হয়েছে। এক session-এ ৩০ দিন, ৫ social ও external staging হয়নি |
| Agency          | agency.spec.ts, access.spec.ts                                     | দুই workspace, editor, client revision, pause ও access PASS। তিন client-এর report ও consolidated usage NOT TESTED                          |
| Subscription    | billing.spec.ts ও billing.test.ts                                  | Local trial, limit, replay, upgrade, downgrade, cancellation, export PASS। Provider sandbox BLOCKED                                       |
| AI assistant    | unit.test.ts, brief.test.ts, delivery.test.ts                      | Extraction, draft, approval ও simulated failure আলাদা test-এ PASS। বহু ধাপের autonomous recommendation PARTIALLY IMPLEMENTED               |
| Returning user  | identity.spec.ts, linkedin.spec.ts, insights.spec.ts               | Version reload, login, switch, stale access ও reconnect স্থানীয়ভাবে PASS। একটানা পূর্ণ journey NOT TESTED                                    |
| Historical data | qa-scale.mjs, measure.test.ts                                      | ছয় মাসের কাছাকাছি data-তে aggregate PASS। একই dataset-এ UI search, archive ও export একত্রে NOT TESTED                                      |

## প্রমাণের সীমা

[Matrix](TRACEABILITY-MATRIX.md)-এ feature-level ফল আছে। External setup না থাকায় live account, social, model, search, WordPress ও billing দাবি করা হয়নি। [AI quality](AI-QUALITY-REPORT.md) ও [release checklist](PRODUCTION-READINESS.md) দেখুন। প্রতিটি route load থেকে business success অনুমান করা হয়নি।
