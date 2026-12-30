# GrowthPilot · Conditional Workflow Rules

[লোকাল অ্যাপ](http://127.0.0.1:3100/account) থেকে Owner হিসেবে **Automation** খুলুন। আগে একটি campaign plan তৈরি করে রাখুন। **Weekly draft rule** অংশে campaign, reviewer, দিন, সময় ও মাসিক সীমা বেছে নিন।

## কখন ড্রাফট তৈরি হবে না

**Skip this run if** অংশে নিচের যেকোনো শর্ত বেছে নিতে পারেন। একটিও মিলে গেলে ওইবার পুরো কাজটি বাদ যাবে।

| সেটিং                          | কী হয়                                                                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Pending reviews reach          | ৩ লিখলে এই workspace-এ সংশ্লিষ্ট reviewer-এর কাছে অন্তত ৩টি পোস্ট অপেক্ষায় থাকলে কাজটি বাদ যাবে। ফাঁকা রাখলে এই শর্ত বন্ধ থাকে। |
| This campaign needs changes    | একই campaign-এর কোনো পোস্ট সংশোধনের অপেক্ষায় থাকলে নতুন ড্রাফট তৈরি হবে না।                                                 |
| Workspace publishing is paused | এই workspace থেকে প্রকাশ বন্ধ রাখলে নতুন ড্রাফটও অপেক্ষা করবে।                                                               |

**Preview rule** বর্তমান অবস্থা দেখায়। **Would skip this run** দেখালে কারণগুলো পড়ুন। **Conditions clear** থাকলেও অনুমতি, ক্রেডিট ও মাসিক সীমা রান করার সময় আবার যাচাই হবে। প্রিভিউ কোনো নিয়ম চালু করে না।

## আগে তৈরি করা নিয়ম

1. নিয়মটির **Skip conditions** খুলুন। পছন্দ বদলে **Check conditions** চাপলে সেভ না করেই ফল পাবেন।
2. **Save conditions** দিয়ে সংরক্ষণ করুন। আগের সময়সূচি বজায় থাকবে। Paused নিয়ম নিজে থেকে চালু হবে না।
3. **Past runs** থেকে বাদ যাওয়া কাজের কারণ দেখুন। শর্ত সরে গেলে পরের সাপ্তাহিক রানে আবার পরীক্ষা হবে। তার আগেই চেষ্টা করতে চাইলে **Create drafts now** ব্যবহার করুন। এখানেও একই শর্ত প্রযোজ্য।

আগের নিয়মগুলোতে নিজে শর্ত যোগ না করা পর্যন্ত আচরণ বদলাবে না। প্রিভিউয়ের ফল ও রান করার সময়কার ফল ভিন্ন হতে পারে। কোনো শর্তই পোস্ট অনুমোদন বা প্রকাশ করে না।

[প্রযুক্তিগত সিদ্ধান্ত এবং রোলব্যাক](../adr/0026-conditional-weekly-rules.md)

## Local verification

The local preview is on [port 3100](http://127.0.0.1:3100/account). Sign in as a demo owner, open Automation and scroll to Weekly draft rule. The [desktop preview](workspace/conditions.png) and [phone layout](workspace/conditions-mobile.png) show a synthetic account and a simulated first run.

| Check             | Expected and observed                                                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New rule          | Matching pause gives zero drafts. Clearing the pause lets the preview show eligible slots. Neither action creates a rule, queue entry, review or ledger charge.      |
| Manual run        | A pause added after creation skips execution. History records the reason. The review count and ledger stay unchanged.                                                |
| Editing           | A check leaves the revision unchanged. Saving preserves the schedule, stale edits fail, paused rules remain paused and revoked rules reject changes.                 |
| Background worker | Pending reviews at the threshold skip once, even on duplicate claims. Resolving them allows the next run. Campaign and workspace conditions report combined reasons. |
| Authorization     | Editor and client cannot inspect or edit an owner’s conditions.                                                                                                      |
| Browser           | Preview checked at 360, 768 and 1440 pixels with axe. [Route matrix](workspace/conditions-layout.csv) covers 18 pages at 12 sizes.                                   |

Format, lint, typecheck, production build, local smoke, 142 unit tests and 68 integration tests passed. The four selected browser journeys covered workflow, agency, layout and shell. Resource pressure interrupted an earlier run. The final verification used fewer simultaneous workers and isolated browser jobs. No security checks, budget limits or assertions were disabled. No live provider was configured. Real device and live service checks are pending.
