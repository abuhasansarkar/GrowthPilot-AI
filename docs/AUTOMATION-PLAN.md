# Automation plan: কোন service support করি, আর চালু করতে কী লাগবে

লেখা ২০২৭-০১-০২। দাম ও নিয়ম ওই দিনের official পাতা থেকে নেওয়া। আবেদনের দিন আবার দেখে নিন।

**এখনকার অবস্থা:** নিচের "তৈরি" মানে code লেখা আছে আর নকল উত্তর দিয়ে test করা আছে। কোনো social network, website builder বা payment-এর আসল account-এ এখনো একবারও চালানো হয়নি, কারণ account নেই।

Setting-এর নাম ধরে খুঁটিনাটি ধাপ আছে [মালিকের তালিকায়](OWNER-CHECKLIST.md)। এই file বলে কী কী আছে, কোথা থেকে পাবেন আর কোনটার পর কোনটা।

## ১. সবার আগে: এই ৬টা জিনিস ছাড়া কোনো আবেদন হবে না

Meta, Google, LinkedIn ও Pinterest আবেদনের সময় একই জিনিস চায়। একবার গুছিয়ে নিলে সবখানে লাগবে।

| যা লাগবে                               | কোথা থেকে                                                                                            | খরচ                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| নিবন্ধিত ব্যবসা: নাম, ঠিকানা, কাগজ       | আপনার ব্যবসার নিবন্ধন। সব আবেদনে নামের বানান হুবহু এক রাখুন                                               | আপনার দেশের নিয়মে                                                  |
| Domain, HTTPS-সহ                       | `app.আপনার-domain`-এর মতো একটি ঠিকানা। যেখানে domain কিনেছেন সেখানকার DNS-এ A record                 | Domain থাকলে ০                                                     |
| Server: 2 CPU, 4 GB RAM, 60 GB disk    | যেকোনো VPS, যেমন [Hetzner](https://www.hetzner.com/cloud/)                                           | Hetzner মাসে €5.49 থেকে শুরু, VAT বাদে। 60 GB disk হলে বেশি হতে পারে |
| ব্যবসার email, যেমন `info@আপনার-domain` | Domain বা email provider। LinkedIn [Gmail-এর মতো ব্যক্তিগত email নেয় না][li-review]                    | Provider অনুযায়ী                                                    |
| Privacy, Terms ও Deletion পাতা         | App-এ তৈরি আছে: `/privacy`, `/terms`, `/deletion`। আইনজীবীকে দেখান                                   | আইনজীবীর ফি                                                        |
| ছোট screen recording, মোট ৬টি          | Live server-এ sign-in থেকে post পর্যন্ত, প্রতিটি network-এর জন্য একটি। Meta-র Facebook ও Instagram আলাদা | ০                                                                  |

## ২. Social media: যা support করি

প্রতিটি customer নিজের account নিজে "Connect" চেপে জোড়া দেবে। তার password আমরা দেখি না। আপনাকে প্রতিটি network-এ **একটিই** app বানাতে হবে, সেটাই সব customer-এর জন্য চলবে।

| Network                 | কী automation হয়                                           | Customer-এর কী থাকতে হবে                                    | আপনি কোথায় আবেদন করবেন                                          |
| ----------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| Facebook Page           | Link post ও একটি ছবির post                                 | Page-এর পূর্ণ access                                          | [Meta for Developers](https://developers.facebook.com/apps/)    |
| Instagram               | একটি ছবি, caption ও alt text                               | Business বা Creator account, একটি Facebook Page-এর সঙ্গে যুক্ত | একই Meta app                                                    |
| Threads                 | Link-সহ লেখা, চাইলে একটি ছবি                               | Public profile                                              | Meta app, কিন্তু Threads-এর আলাদা ID ও secret                     |
| Google Business Profile | Post ও ছবি, review পড়া ও উত্তর দেওয়া, call ও visit-এর সংখ্যা | Verified profile                                            | [Google-এর আবেদন][gbp]                                          |
| LinkedIn Page           | ছবি বা link-সহ লেখা                                        | Page-এর super admin                                         | [LinkedIn Developers](https://www.linkedin.com/developers/apps) |
| Pinterest               | লম্বা ছবি, title, বর্ণনা ও link                              | Business account ও একটি public board                        | [Pinterest Developers](https://developers.pinterest.com/)       |

সব post একই পথে যায়: লেখা, approval, calendar, পাঠানো, তারপর receipt। Approve না করা কিছু নিজে নিজে যায় না।

### প্রতিটির জন্য আপনার যা করতে হবে

**Facebook ও Instagram**

1. Business ধরনের একটি Meta app বানান।
2. Business verification শেষ করুন, তারপর App Review দিন। অন্যের account-এ post করতে [দুটোই লাগে][meta-perm]।
3. Facebook-এর জন্য চাইবেন `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_read_user_engagement`। Instagram-এর জন্য `instagram_basic` ও `instagram_content_publish`।
4. প্রতিটির জন্য একটি recording: sign-in, post বানানো, তারপর আসল Page বা Instagram-এ সেই post।
5. সুখবর: আগে "Tech Provider" নামে আলাদা একটা যাচাই লাগত, [Meta সেটা তুলে দিয়েছে][meta-tech]।

**Threads:** একই app-এ Threads যোগ করুন, `threads_basic` ও `threads_content_publish` চান। অনুমোদনের আগে শুধু আপনার যোগ করা tester-রা post করতে পারবে।

**Google Business Profile**

1. নিজের একটি verified profile লাগবে, [অন্তত ৬০ দিন চালু][gbp], সাথে সেই ব্যবসার website। **না থাকলে আজই খুলুন**, এই ৬০ দিন কমানোর উপায় নেই।
2. API access-এর আবেদন করুন। Google বলে ১৪ দিনের মধ্যে দেখে।
3. আলাদা করে OAuth app verification: [প্রায় ১০ দিন][google-scope], একটি YouTube video লাগে।

**LinkedIn:** নিজের company Page দিয়ে app verify করুন, তারপর Community Management API চান। এটা [শুধু নিবন্ধিত প্রতিষ্ঠানকে][li-review] দেয়। প্রথমে Development, পরে recording দিয়ে Standard, [১২ মাসের মধ্যে](https://learn.microsoft.com/en-us/linkedin/marketing/lms-faq?view=li-lms-2026-11)। এই app-এ অন্য কোনো LinkedIn product যোগ করবেন না।

**Pinterest:** আগে Trial, তাতে Pin [শুধু আপনি দেখবেন][pin]। পরে sign-in-সহ একটি video দিয়ে Standard।

API ব্যবহারের জন্য এই network-গুলো টাকা নেয়, এমন কিছু তাদের পাতায় পাইনি। আবেদনের সময় মিলিয়ে নিন।

## ৩. Website: আপনার কোনো key লাগবে না

WordPress, Shopify, Webflow, Ghost ও Wix-এ blog draft ও publish তৈরি আছে। Customer নিজের login দেয়। আপনার কাজ শুধু একটি test site-এ আগে চালিয়ে দেখা। অন্য website হলে approved HTML export করা যায়।

## ৪. বাকি service: কোনটা কেন, কোথা থেকে

| Service                                                        | কী কাজে                                               | অবস্থা                                               | দাম                                                                                      |
| -------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Google Cloud](https://console.cloud.google.com/)              | Google দিয়ে sign-in, Search Console, Business Profile | Key আছে, redirect ঠিকানা বসানো হয়েছে                | ০                                                                                        |
| [SendPulse](https://sendpulse.com/pricing/smtp)                | Sign-in email, customer email, follow-up, রিপোর্ট      | Login কাজ করে। Domain-এ SPF, DKIM ও DMARC বসাতে হবে | Free: মাসে ১২,০০০, ঘণ্টায় ৫০। Pro: মাসে $59.88, বছরের হিসাবে                              |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | ছবি ও backup                                          | Login কাজ করে। Backup-এর জন্য আলাদা bucket লাগবে     | মাসে ১০ GB পর্যন্ত ০                                                                       |
| [Polar](https://polar.sh/docs/merchant-of-record/fees)         | Customer-এর কাছ থেকে টাকা নেওয়া                       | তৈরি, account লাগবে                                 | প্রতি payment-এ 5% + $0.50, আমেরিকার বাইরের card-এ আরও 1.5%                               |
| [Stripe](https://stripe.com/global)                            | একই কাজ                                               | তৈরি, কিন্তু তালিকায় **বাংলাদেশ নেই**                 | অন্য দেশে কোম্পানি লাগবে                                                                   |
| [OpenAI](https://developers.openai.com/api/docs/pricing)       | AI দিয়ে লেখা ও plan                                   | তৈরি, ইচ্ছা হলে। না দিলে template দিয়ে চলে           | `gpt-6-luna`: ১০ লাখ token-এ input $0.10, output $0.50। দৈনিক সীমা `AI_DAILY_CENTS`      |
| Zapier, Make, n8n বা নিজের CRM                                 | নতুন lead অন্য software-এ পাঠানো                        | তৈরি, customer নিজের webhook ঠিকানা দেয়             | আপনার ০                                                                                  |
| [Expo](https://expo.dev), Apple, Google Play                   | Phone app ও notification                              | API তৈরি, app প্রকাশ হয়নি                            | [Apple বছরে $99](https://developer.apple.com/programs/enroll/), [Google একবার $25][play] |

**Payment নিয়ে সিদ্ধান্ত আপনার:** অন্য দেশে কোম্পানি না থাকলে Polar-ই সোজা পথ, কারণ তারা [বাংলাদেশে টাকা পাঠায়](https://polar.sh/docs/merchant-of-record/supported-countries)। তবে marketing tool-এর জন্য তাদের review আগে পাস করতে হবে, তাই আবেদন আগে করুন।

## ৫. যা এখনো support করি না

| Service                          | কী লাগবে                                                                                      | আমার মত                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Instagram Reels                  | Video upload ও রাখার ব্যবস্থা। Meta-র একই permission চলে                                        | পরের কাজ হিসেবে সবচেয়ে ভালো, নতুন আবেদন লাগে না |
| TikTok                           | Audit-এর আগে [সব post private, দিনে সর্বোচ্চ ৫ জন user][tiktok]                                 | Reels-এর পরে                                   |
| YouTube Shorts                   | Audit-এর আগে [সব video private][yt]                                                           | TikTok-এর সাথে                                 |
| X (Twitter)                      | [প্রতি post $0.015, link থাকলে $0.20][x]। দিনে একটি link post মানে মাসে প্রায় $6, প্রতি customer | Customer চাইলে, বাড়তি দামের plan-এ             |
| WhatsApp ও SMS                   | Customer-এর লিখিত সম্মতি, আলাদা অনুমোদন, প্রতি message-এ খরচ                                     | প্রথম ১০ জন customer-এর পর                      |
| Facebook ও Instagram message পড়া | Meta-র আলাদা permission। এখনকার Inbox শুধু demo, server-এ লুকানো                                 | Page post অনুমোদনের পর                          |
| Google Analytics 4               | Google client একই, নতুন scope-এর verification                                                  | সহজ, কাজে লাগবে                                |
| Google Ads ও Meta Ads            | আলাদা developer access। এখন খরচ file থেকে import হয়                                           | পরে                                            |

## ৬. কোনটার পর কোনটা

যেগুলোতে অন্যের অনুমোদন লাগে সেগুলো আগে শুরু করুন।

| সময়   | আপনার কাজ                                                                               | আমার কাজ                                                        |
| ----- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| এখনই  | Google Business Profile খোলা বা খুঁজে বের করা, Facebook Page, LinkedIn Page, ব্যবসার email | -                                                               |
| ধাপ ১ | VPS কেনা, domain-এর A record, SendPulse-এ domain-এর DNS                                 | Server বসানো, HTTPS, backup, পরীক্ষা                             |
| ধাপ ২ | Polar-এ আবেদন, Meta Business verification, Google API access, LinkedIn Development      | আবেদনের লেখা তৈরি করে দেওয়া                                     |
| ধাপ ৩ | নিজের Page, Instagram ও profile connect করা                                             | আসল account-এ প্রথম পরীক্ষা, সমস্যা ঠিক করা, recording-এর ধাপ লেখা |
| ধাপ ৪ | Recording-সহ App Review জমা দেওয়া                                                       | প্রশ্ন এলে উত্তর তৈরি                                              |
| ধাপ ৫ | অনুমোদন এলে জানানো                                                                       | একটি করে network চালু, আগে আপনার workspace-এ                     |
| তারপর | প্রথম customer                                                                           | Reels ও Google Analytics                                        |

**অনুমোদনের অপেক্ষায় বসে থাকতে হবে না।** Server, email ও payment হলেই website blog, quote request, customer email, সাপ্তাহিক রিপোর্ট ও planner দিয়ে customer নেওয়া যায়। Social post তখন copy করে হাতে দেওয়া যাবে।

## ৭. আমাকে যা জানাবেন

কোনো password, key বা token chat-এ দেবেন না। সেগুলো শুধু server-এর settings file-এ বসবে।

1. VPS আছে কি না, না থাকলে কোন কোম্পানির নেবেন।
2. App-এর ঠিকানা কী হবে, যেমন `app.আপনার-domain`।
3. ব্যবসাটি নিবন্ধিত কি না, আর কোন দেশে।
4. ৬০ দিনের পুরোনো verified Google Business Profile আছে কি না।
5. Polar নাকি Stripe।

[li-review]: https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review?view=li-lms-2026-11
[meta-perm]: https://developers.facebook.com/docs/permissions
[meta-tech]: https://developers.facebook.com/documentation/development/release/access-verification.md
[gbp]: https://developers.google.com/my-business/content/prereqs
[google-scope]: https://support.google.com/cloud/answer/13463817?hl=en
[pin]: https://developers.pinterest.com/docs/key-concepts/access-tiers/
[play]: https://support.google.com/googleplay/android-developer/answer/6112435?hl=en
[tiktok]: https://developers.tiktok.com/doc/content-sharing-guidelines
[yt]: https://developers.google.com/youtube/v3/docs/videos/insert
[x]: https://docs.x.com/x-api/getting-started/pricing
