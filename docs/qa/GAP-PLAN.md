# Gap plan · 2026-12-27

Handbook `AI-Marketing-SaaS.md`-এর P00 থেকে P13 আর §৪ থেকে §৮-এর প্রতিটা requirement বর্তমান code-এর সঙ্গে মিলিয়ে দেখা হয়েছে। দুই reference product-এর public page-ও আবার পড়া হয়েছে (getmarketing.team, buffer.com)। আগের [traceability matrix](TRACEABILITY-MATRIX.md) শুধু যা বানানো হয়েছিল তার test লিখেছিল। যা বানানো হয়নি তা সেখানে ছিল না।

## যা ঠিক আছে

Login ও 2FA, role ও tenant isolation, website scan, SEO audit, brand facts, planner, draft ও version, graphics, approval ও comment, calendar, delivery queue, batch ও weekly rule, notification, tracked link, lead ও Search Console import, billing simulator, restore এবং kill switch। এগুলো আছে এবং test আছে।

## যা নেই বা অসম্পূর্ণ, এবং সমাধান

| #   | কোথায়               | সমস্যা                                                                                          | সমাধান                                                                                                                 | Reference-এ             |
| --- | ------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 1   | সব workspace page   | §৪-এর command input, credits, alert bell আর help নেই                                           | উপরে একটি bar: search ও command (Ctrl K), credits, notices, help. Email, Settings ও Sign out sidebar-এর নিচে আগের মতোই | দুটোতেই                  |
| 2   | Home                | Reconnect, last confirmed, leads আর next task নেই। সংখ্যায় click করলে filter করা তালিকা খোলে না | নতুন overview API, channel অবস্থা, recent runs। প্রতিটা সংখ্যা নিজের filter-এ খোলে                                         | GetMarketing Overview   |
| 3   | Approvals           | Search, channel filter, sort ও reset নেই। তালিকা যত বড়ই হোক একসাথে দেখায়                       | Search, filter, sort, reset, Show more। Safe filter workspace অনুযায়ী মনে থাকে                                          | Buffer queue            |
| 4   | Content Studio list | Folder আর tag লেখা যায়, কিন্তু তা দিয়ে খোঁজা যায় না                                               | Search, status, folder ও tag filter                                                                                    | Buffer tags             |
| 5   | Ideas               | P05-এর idea backlog শুধু প্রতি campaign-এ একটা text box                                           | আলাদা Ideas board: New, Planned, Done। Tag, SEO topic থেকে save, idea থেকে plan শুরু                                     | Buffer Create           |
| 6   | Planner             | Command-এ Monday লিখলেও plan সবসময় Tuesday ও Thursday বসায়                                     | Posting days বাছাই, command থেকেও পড়া হয়                                                                               | Buffer posting schedule |
| 7   | Settings            | Business-এর নাম, city, time zone তৈরির পর বদলানো যায় না। Member নিজে বের হতে পারে না           | Business profile form ও Leave workspace                                                                                | দুটোতেই                  |
| 8   | Settings            | Role change audit হয়, কিন্তু owner তা দেখতে পায় না                                               | Activity log, filter ও cursor pagination সহ                                                                            | -                       |
| 9   | Brand Hub           | P02 DNS দিয়ে ownership proof চেয়েছে। আছে শুধু file                                               | DNS TXT record-ও গ্রহণ করা হবে, scan-এর আগেও                                                                            | -                       |
| 10  | Public site         | Pricing তুলনা, FAQ, status, terms ও support page নেই                                            | পাঁচটাই যোগ, header menu সহ                                                                                             | দুটোতেই                  |
| 11  | Browser security    | §৮-এর baseline অনুযায়ী security header নেই                                                      | Web ও API response-এ header                                                                                            | -                       |
| 12  | Billing             | Deletion request একবার দিলে ফেরানো যায় না                                                      | Withdraw request                                                                                                       | -                       |

Navigation-এ Approvals-এর পাশে আপনার সিদ্ধান্তের অপেক্ষায় থাকা post-এর সংখ্যা থাকবে, যেমন GetMarketing-এর Content Review-এ থাকে।

## কাজের ক্রম

1. Migration 0021 (ideas table, workspace profile update), API ও permission test
2. Top bar, Home, Approvals, Studio, Ideas, Planner, Settings
3. DNS proof, public page, security header, deletion withdraw
4. Unit, integration, browser, accessibility ও overflow test, তারপর evidence

## যা এই দফায় করা হবে না, এবং কেন

- **Live connection** (WordPress staging, Meta, Google, payment, email): owner-এর account ও অনুমতি লাগবে। Code-এ অনুমান করে PASS লেখা হবে না।
- **Production কাজ:** S3 storage, KMS, OpenTelemetry ও Sentry, container deploy, আসল data deletion। Hosting ঠিক হওয়ার পরের কাজ।
- **P14 থেকে P20:** comment inbox, hashtag manager, first comment, keyword ranking, white-label report, GA4 ইত্যাদি। Handbook §৯ এগুলোকে paid validation-এর পরের আলাদা phase বলেছে।
- **UI translation key:** handbook প্রথম দিন থেকে চেয়েছিল। এখন শুধু public home-এ আছে। পুরো app-এ আনা আলাদা কাজ, কারণ তাতে প্রায় সব screen বদলাবে।
- **API পার্থক্য:** Idempotency-Key-এর বদলে revision check ও unique key আছে, S3-র বদলে PostgreSQL, Tiptap-এর বদলে সাধারণ editor। একই ভুল আটকায়, কিন্তু handbook-এর লেখা পদ্ধতি নয়।

## ফল

১ থেকে ১২ সব local-এ তৈরি ও পরীক্ষিত, ২০২৬-১২-২৭। Unit 114, integration 51 ও browser 36, সব pass। Build, migration ও restore check-ও pass। কাজের সময় পাওয়া ভুলগুলো [defect log](../bugs.md)-এ আছে। বাস্তব DNS record দিয়ে ownership proof পরীক্ষা হয়নি, শুধু নকল উত্তর দিয়ে হয়েছে।

## পরের দফা

"Production কাজ"-এর তালিকা থেকে container deploy, আসল data deletion, monitoring ও key rotation হয়ে গেছে। বাকিগুলো কেন বাদ তা [ADR 0022](../adr/0022-production.md)-এ আছে।
