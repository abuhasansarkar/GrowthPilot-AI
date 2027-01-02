# মালিকের তালিকা: live করতে যা যা লাগবে

২০২৬-১২-৩০-এ official documentation মিলিয়ে লেখা। Code তৈরি আছে। এখানকার প্রতিটি জিনিস পেলে server-এর `.env.production` ফাইলে বসবে, তারপর `sh infra/production/deploy.sh` চালালে চালু হবে।

- কোনো key, password বা token chat-এ, email-এ বা Git-এ দেবেন না। এই repository public।
- প্রতিটি ধাপের শেষে `pnpm launch:check --file .env.production` চালান। কোন setting বাকি আর provider-এর ঘরে ঠিক কোন ঠিকানা বসবে, দুটোই নাম ধরে বলে দেয়।
- নিচে `DOMAIN` মানে আপনার app-এর ঠিকানা, যেমন `app.example.com`।

## কোনটা আগে

যেগুলোতে অন্য কোম্পানির অনুমোদন লাগে সেগুলোর আবেদন আগে করুন, কারণ সময়টা আমাদের হাতে নেই।

| ধাপ | কাজ                                                                     | কেন আগে                                        |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------- |
| ১   | ব্যবসার আইনি নাম, ঠিকানা, domain, server ও email (ক অংশ)                 | এগুলো ছাড়া বাকি কোনো আবেদন করা যায় না           |
| ২   | Stripe না Polar, সেই সিদ্ধান্ত ও account (খ অংশ)                          | Stripe-এ বাংলাদেশ নেই, Polar-এ review লাগে     |
| ৩   | Meta business verification, Google Business ও LinkedIn আবেদন (গ অংশ)    | তিনটিতেই মানুষ দেখে অনুমোদন দেয়                  |
| ৪   | নিজের website একটি CMS-এ, আর প্রতিটি network-এ নিজের একটি test account   | আবেদনের video বানাতে আর প্রথম পরীক্ষায় লাগবে     |
| ৫   | ৫টি agency ও ৫টি local business-এর সঙ্গে কথা ([প্রশ্নমালা](INTERVIEWS.md)) | কোন channel আগে দরকার সেটা customer-ই বলে দেবে |

## ক. Server ও ব্যবসা: এগুলো ছাড়া live হবে না

- [ ] **ব্যবসার নাম, ঠিকানা ও মালিকের পরিচয়পত্র।** Meta, Google, LinkedIn, Stripe ও Polar সবাই মিলিয়ে দেখে, তাই সব জায়গায় একই বানান দিন। Setting: `LEGAL_NAME`, `LEGAL_ADDRESS`।
- [ ] **Domain।** `app.` অংশের A record server-এর IP-তে দিন। Setting: `DOMAIN`।
- [ ] **Server।** Ubuntu 24.04, 2 CPU, 4 GB RAM, 60 GB disk, একটি স্থায়ী IPv4।
- [ ] **Email পাঠানো: SendPulse।** ধাপগুলো পরপর:
  1. [sendpulse.com](https://sendpulse.com)-এ account খুলে SMTP চালু করুন। কোনো কোনো account মানুষ দেখে অনুমোদন দেয়, সাধারণত ২৪ ঘণ্টার মধ্যে।
  2. SMTP > Settings > Domain settings-এ নিজের domain যোগ করুন। সেখানে দেখানো SPF ও DKIM record আপনার DNS-এ বসান, সাথে একটি DMARC record। Gmail ঠিকানা থেকে পাঠানো যায় না।
  3. SMTP > Settings > General-এ "Enable Tracking" বন্ধ করুন, নইলে password reset-এর মতো link SendPulse-এর ঠিকানা ঘুরে যেতে পারে।
  4. SMTP > Dashboard > Connection using server settings থেকে login নিন, password বানান। Password একবারই দেখায়।
  5. Setting: `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`। নিজের computer-এ আসল email পরীক্ষা করতে `.env`-এ আরও লাগবে `SMTP_LIVE=true` আর `EMAIL_API_USERS`-এ আপনার account-এর email। তারপর app restart।

  Free plan-এ ঘণ্টায় ৫০টি ও দিনে ৪০০টি email ([limit](https://sendpulse.com/knowledge-base/smtp/limits))। Customer বাড়লে paid plan লাগবে।

- [ ] **Customer-দের email (Customer emails পাতা)।** উপরের SendPulse চালু হওয়ার পর, আলাদা করে:
  1. SendPulse-কে জিজ্ঞেস করুন একই account থেকে marketing email পাঠানো যাবে কি না। এগুলো password reset-এর মতো email নয়।
  2. আইনজীবীকে দেখান: পুরোনো customer-দের email আর সম্মতির লেখা। আমেরিকার নিয়ম [FTC-র পাতায়](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)। Canada, UK ও EU-র নিয়ম আরও কড়া।
  3. Setting: `CUSTOMER_MAIL_LIVE=true`, তারপর app restart। এটা বন্ধ থাকলে একটি চিঠিও বাইরে যায় না, বাকি সব email চলে। `CUSTOMER_MAIL_HOURLY` হলো ঘণ্টায় সর্বোচ্চ কয়টি চিঠি যাবে, শুরুতে ৪০। SendPulse-এর free plan-এ মোট সীমা ঘণ্টায় ৫০ ও দিনে ৪০০, তাই বাকিটা sign-in email-এর জন্য খোলা থাকে। Paid plan নিলে বাড়ান।
  4. আগে নিজের একটি ঠিকানায় পাঠান, "Stop these emails" চাপুন, তারপর দেখুন ওই ঠিকানায় আর যায় না।

- [ ] **Support ও সতর্কতার ঠিকানা।** Setting: `SUPPORT_EMAIL`, `ALERT_EMAIL`।
- [ ] **ছবি রাখার জায়গা: Cloudflare R2।** ধাপগুলো পরপর:
  1. [dash.cloudflare.com](https://dash.cloudflare.com)-এ account খুলে R2 চালু করুন। মাসে ১০ GB পর্যন্ত বিনামূল্যে ([দাম](https://developers.cloudflare.com/r2/pricing/))। চালু করতে card লাগবে কি না তাদের পাতায় লেখা নেই।
  2. Create bucket, যেমন নাম `growthpilot-media`। Location পরে বদলানো যায় না, তাই customer ইউরোপের হলে এখনই EU বেছে নিন। Public access বা r2.dev চালু করবেন না।
  3. R2 > Manage API Tokens > Create Account API token। Permission "Object Read & Write", আর শুধু এই bucket।
  4. Access Key ID ও Secret Access Key একবারই দেখায়। Setting: `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`। `S3_ENDPOINT` হলো `https://ACCOUNT_ID.r2.cloudflarestorage.com`। Bucket বানানোর সময় jurisdiction হিসেবে EU বেছে নিলে address আলাদা: `https://ACCOUNT_ID.eu.r2.cloudflarestorage.com` ([নিয়ম](https://developers.cloudflare.com/r2/reference/data-location/))।
  5. `pnpm ops media-check` চালান। "The storage works" এলে `MEDIA_STORE=r2` করে app restart। Server-এর command আছে [deployment guide](deployment.md)-এর ৩ক অংশে।

- [ ] **Backup রাখার আলাদা জায়গা।** R2-তেই দ্বিতীয় একটি bucket চলবে, যেমন `growthpilot-backup`, কিন্তু আলাদা token দিয়ে। অন্য কোম্পানির S3 bucket হলে আরও ভালো, কারণ তখন এক account হারালেও copy থাকে। Setting: `OFFSITE_BUCKET` ও বাকি `OFFSITE_*`।
- [ ] **Password manager।** `.env.production`-এর একটি copy রাখুন। `BACKUP_KEY` হারালে কোনো backup খোলা যাবে না।
- [ ] **আইনজীবীর দেখা Terms ও Privacy।** খসড়া app-এ আছে। দেখা শেষ হলে `LEGAL_REVIEWED=true`। Provider-রা `https://DOMAIN/privacy` আর `https://DOMAIN/terms` খুলে দেখে।
- [ ] **বাইরের uptime monitor।** ঠিকানা: `https://DOMAIN/api/ready`।

যাচাই: `https://DOMAIN/account` খুলে account বানান, email আসে কিনা দেখুন। Server বসানোর প্রতিটি command আছে [deployment guide](deployment.md)-এ।

## খ. টাকা নেওয়া: Stripe অথবা Polar

Code দুটির জন্যই তৈরি। যেকোনো একটি লাগবে। Setting `BILLING_PROVIDER`-এ `stripe` বা `polar`।

**আগে সিদ্ধান্ত নিন:** [Stripe-এর দেশের তালিকায়](https://stripe.com/global) বাংলাদেশ নেই (৩১ ডিসেম্বর ২০২৬-এ দেখা)। Live টাকা নিতে তালিকার কোনো দেশে নিবন্ধিত কোম্পানি ও bank account লাগবে। একটি পথ [Stripe Atlas](https://stripe.com/atlas), যা আমেরিকায় কোম্পানি খুলে দেয়, এককালীন $500। বাংলাদেশ থেকে আবেদন নেয় কি না তাদের পাতায় স্পষ্ট লেখা নেই, তাই টাকা দেওয়ার আগে লিখিত জেনে নিন। কোম্পানি না খুললে Polar।

### Stripe: মাসিক plan, ৭ দিনের free trial

Test আর live-এর key আলাদা। আগে test দিয়ে পুরোটা একবার চালান, তাতে কোনো টাকা লাগে না।

- [ ] [dashboard.stripe.com](https://dashboard.stripe.com)-এ account খুলুন। Developers > API keys থেকে test key (`sk_test_...`) নিন। Setting: `STRIPE_SECRET_KEY`।
- [ ] `pnpm ops stripe-setup` চালান। এটি Solo $49, Agency $149 আর customer-এর নিজের plan বদলানোর পাতা বানায়, তারপর তিনটি ID দেখায়। Setting: `STRIPE_PRICE_SOLO`, `STRIPE_PRICE_AGENCY`, `STRIPE_PORTAL`।
- [ ] নিজের computer-এ webhook: [Stripe CLI](https://docs.stripe.com/stripe-cli) দিয়ে `pnpm ops stripe-check` যে `stripe listen` command দেখায় সেটি চালু রাখুন। সেখানে যে `whsec_...` দেখাবে সেটি বসবে `STRIPE_WEBHOOK_SECRET`-এ।
- [ ] Server-এ webhook: Stripe-এ Developers > Webhooks-এ `https://DOMAIN/v1/billing/stripe` যোগ করুন, এই ছয়টি event দিয়ে: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`। তার "Signing secret" বসবে `STRIPE_WEBHOOK_SECRET`-এ।
- [ ] `BILLING_LIVE=true`, app restart, তারপর `pnpm ops stripe-check`। "Everything here is ready." আসা চাই।
- [ ] [Test card](https://docs.stripe.com/testing) `4242 4242 4242 4242` দিয়ে একবার plan নিন, "start today" চাপুন, বাতিল করুন, Stripe-এর Dashboard থেকে refund দিন।
- [ ] Stripe-এর Settings > Billing-এর "Subscriptions and emails" পাতায় customer email চালু করে "Link to a Stripe-hosted page" বেছে নিন। তখন trial শেষের আগে Stripe নিজেই reminder পাঠায়। Card network-এর trial-এর নিয়ম মানা আপনার দায়িত্ব ([Stripe-এর পাতা](https://docs.stripe.com/billing/subscriptions/trials/manage-trial-compliance))। Test mode-এ এই email যায় না।
- [ ] Live-এ যেতে: একই কাজ live key (`sk_live_...`) দিয়ে, `stripe-setup --live`। Production server test key নেয় না, নিজের computer live key নেয় না।

মনে রাখুন:

- Refund দিলে access বন্ধ হয়, কিন্তু subscription চলতে থাকে। টাকা ফেরত দিয়ে সম্পর্ক শেষ করতে চাইলে Stripe-এ subscription-ও বাতিল করুন।
- Stripe বিক্রেতা হয় না, বিক্রেতা আপনি। তাই VAT বা sales tax-এর হিসাব আপনার দায়িত্ব। Polar হলে সেটা তারা দেখে।
- খরচ, আমেরিকার দাম অনুযায়ী: 2.9% + $0.30, বিদেশি card-এ আরও 1.5%, মুদ্রা বদলালে আরও 1%, subscription-এর জন্য 0.7% ([দাম](https://stripe.com/pricing))।
- Trial শেষের ২ দিন আগে, টাকা কাটতে না পারলে আর plan শেষ হলে app নিজেই মালিককে notice ও email পাঠায়। Stripe-এর নিজের email আলাদা, সেটাও চালু রাখুন।
- এক account একবারই ৭ দিনের trial পায়, একটি workspace-এ। Plan-এর টাকা দেওয়ার পর সে আরও workspace খুলতে পারে, প্রতিটির নিজের plan লাগে ([সিদ্ধান্ত](adr/0053-one-trial.md))। অন্য email দিয়ে কেউ নতুন account খুললে সেটি আলাদা account।
- কোনো message হারিয়ে গেলে `pnpm ops stripe-sync` Stripe থেকে পড়ে plan ঠিক করে।

### Polar: Stripe না হলে

Setting: `BILLING_PROVIDER=polar`। Polar বাংলাদেশে টাকা পাঠায় ([দেশের তালিকা](https://polar.sh/docs/merchant-of-record/supported-countries))। তবে marketing ও AI content-এর পণ্য তাদের [নিয়মে](https://polar.sh/docs/merchant-of-record/acceptable-use) "restricted", অর্থাৎ আগে review হবে। Lemon Squeezy নতুন account নেয় না এবং [২০২৭-এর ৩১ মার্চ বন্ধ হচ্ছে](https://docs.lemonsqueezy.com/migration)। Paddle [social media marketing automation নেয় না](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle)।

- [ ] [polar.sh](https://polar.sh)-এ organization খুলুন। পণ্যের বর্ণনায় সত্যি কথাটাই লিখুন: customer approve করার পর তার নিজের account-এ post যায়।
- [ ] দুটি মাসিক product: Solo $49, Agency $149। Product ID বসবে `POLAR_PRODUCT_SOLO` ও `POLAR_PRODUCT_AGENCY`-তে।
- [ ] Organization settings-এ "Allow multiple subscriptions" বন্ধ রাখুন, যাতে কেউ ভুলে একই workspace-এর জন্য দুবার টাকা না দেন।
- [ ] Organization access token, এই তিনটি scope দিয়ে: `checkouts:write`, `customer_sessions:write`, `subscriptions:write`। Setting: `POLAR_ACCESS_TOKEN`।
- [ ] Webhook ঠিকানা `https://DOMAIN/v1/billing/webhook`, format "Raw", event: `order.paid`, `order.refunded` এবং সব `subscription.*`। Secret বসবে `POLAR_WEBHOOK_SECRET`-এ।
- [ ] Trial এখানে app-এর ভিতরের ৭ দিন, card ছাড়া। Plan নিলে সেদিনই টাকা কাটে।
- [ ] আগে একটি আলাদা staging server-এ `POLAR_SANDBOX=true` দিয়ে test card-এ একবার কিনুন, বাতিল করুন, refund দিন। Production-এ এটি `false` থাকবে, নইলে `deploy.sh` থামিয়ে দেবে।
- [ ] শেষে `BILLING_LIVE=true`।

যাচাই: Billing পাতায় "Choose solo" চাপুন, টাকা দিন, এক মিনিটের মধ্যে plan বদলায় কিনা দেখুন। কোনোটাই না হলে এখনকার invoice পদ্ধতি চলবে, code বদলাতে হবে না।

## গ. Social channel

সব network-এ redirect ঠিকানা একটাই: `https://DOMAIN/v1/channels/callback`। শুধু Facebook Page-এর আলাদা: `https://DOMAIN/v1/facebook/callback`।

অনুমোদনের আগে নিজের একটি workspace-এ পরীক্ষা করতে `CHANNEL_TEST_WORKSPACE`-এ সেই workspace-এর ID দিন। Network যে video চায় সেটাও এভাবে বানানো যাবে। Facebook-এর জন্য আলাদা `META_TEST_WORKSPACE` ও `META_TEST_PAGE_ID` আছে।

### Facebook Page ও Instagram (একই Meta app)

- [ ] [Meta for Developers](https://developers.facebook.com/apps/)-এ Business ধরনের app। Setting: `META_APP_ID`, `META_APP_SECRET`।
- [ ] উপরের দুটি redirect ঠিকানা, আর Data deletion instructions-এ `https://DOMAIN/deletion`।
- [ ] Business verification: ব্যবসার কাগজ লাগবে।
- [ ] App Review, Facebook-এর জন্য: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_read_user_engagement`। পাস হলে `META_LIVE=true`।
- [ ] App Review, Instagram-এর জন্য: `instagram_basic`, `instagram_content_publish`। পাস হলে `INSTAGRAM_LIVE=true`।
- [ ] Test-এর জন্য একটি Page ও তার সঙ্গে যুক্ত একটি professional Instagram account।

### Google Business Profile

- [ ] নিজের একটি verified profile, যেটি অন্তত ৬০ দিন চালু, আর সেই ব্যবসার website। না থাকলে আজই খুলুন, কারণ এই ৬০ দিন কমানোর উপায় নেই।
- [ ] [Google Cloud](https://console.cloud.google.com/)-এ একটি project ও Web application ধরনের OAuth client। Setting: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`। একই client দিয়ে Google sign-in ও Search Console-ও চলে।
- [ ] [API access-এর আবেদন](https://developers.google.com/my-business/content/prereqs)। Project number লাগবে। Quota ০ মানে এখনো অনুমোদন হয়নি, ৩০০ মানে হয়েছে।
- [ ] OAuth app verification, scope `business.manage`।
- [ ] শেষে `GOOGLE_BUSINESS_LIVE=true`। এই একই অনুমোদনে post ছাড়াও review পড়া, উত্তর দেওয়া আর profile-এর call ও visit-এর সংখ্যা চলে। আগে নিজের profile-এ একটি review-এর উত্তর দিয়ে আবার মুছে দেখুন।

### Search Console

- [ ] উপরের Google client-এ redirect `https://DOMAIN/v1/google-search/callback` ও `https://DOMAIN/api/auth/callback/google`।
- [ ] Search Console API চালু করুন, read-only scope verify করান, তারপর `GSC_LIVE=true`।

### LinkedIn Page

- [ ] [LinkedIn developer portal](https://www.linkedin.com/developers/apps)-এ app, নিজের company Page-এর সঙ্গে যুক্ত। Setting: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`।
- [ ] "Community Management API" product-এর আবেদন। আগে Development, পরে screen recording দিয়ে Standard।
- [ ] শেষে `LINKEDIN_LIVE=true`।

মনে রাখুন: সাধারণ app-এ LinkedIn-এর login ৬০ দিনে শেষ হয়। App ৭ দিন আগে থেকে মালিককে জানাবে, কিন্তু নতুন করে sign in তাঁকেই করতে হবে।

### Threads

- [ ] Meta dashboard-এ Threads-এর আলাদা app ID ও secret। Setting: `THREADS_APP_ID`, `THREADS_APP_SECRET`।
- [ ] App Review: `threads_basic`, `threads_content_publish`। পাস হলে `THREADS_LIVE=true`।

### Pinterest

- [ ] [Pinterest developers](https://developers.pinterest.com/)-এ app। Setting: `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`।
- [ ] Standard access-এর আবেদন, sign-in থেকে Pin পর্যন্ত একটি video দিয়ে। Trial-এ Pin শুধু আপনি নিজে দেখবেন।
- [ ] শেষে `PINTEREST_LIVE=true`।

## ঘ. Website বা CMS: আপনার কোনো key লাগবে না

প্রতিটি customer নিজের website নিজেই জোড়া দেবে: Brand Hub-এ মালিকানা প্রমাণ, তারপর Approvals → Channels → Website → "Built with"। আপনি শুধু আগে নিজের একটি site-এ পরীক্ষা করবেন।

| CMS       | Customer কী দেবে                           | আগে জানিয়ে রাখার কথা                                                                        |
| --------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| WordPress | Author role-এর user ও Application Password | Administrator login নেওয়া হয় না                                                             |
| Shopify   | Store ঠিকানা, client ID ও secret           | App ও store একই organization-এ থাকতে হবে। তাই agency-র কাছে client-এর store-এর access লাগবে |
| Webflow   | Site token                                 | Blog একটি CMS collection হতে হবে, যেখানে rich text ঘর আছে                                   |
| Ghost     | API URL ও Admin API key                    | Ghost(Pro)-তে Publisher plan বা তার উপরে                                                    |
| Wix       | Account ID ও API key                       | নিজের domain ও Wix Blog লাগবে। বিনামূল্যের wixsite.com ঠিকানায় হবে না                         |

- [ ] পাঁচটির মধ্যে যেটির customer আগে পাবেন সেটিতে নিজের একটি test site। Draft, publish আর ছবি মিলিয়ে দেখুন।
- [ ] Customer-এর form Wix, Webflow বা অন্য tool-এর হলে Insights → "Show form link and key" থেকে form link-টি সেই tool-এর webhook ঘরে বসবে। এতে lead গোনা হয়, কিন্তু visitor-এর নাম বা number রাখা হয় না।

## ঙ. AI: ইচ্ছা হলে

- [ ] OpenAI API key আর দৈনিক খরচের সীমা। Code এখন `gpt-6-luna` model ব্যবহার করে, কারণ আগেরটি ২০২৭-০১-১৪-এ বন্ধ হচ্ছে। Setting: `OPENAI_API_KEY`, `AI_DAILY_CENTS`, `PLANNER_LIVE`, `MARKETING_AI_LIVE`। না দিলে app নিজের template দিয়ে চলে, কোনো AI খরচ হয় না।

## ঙ২. Follow-up email, CRM ও সাপ্তাহিক রিপোর্ট

সাপ্তাহিক রিপোর্ট server চালু হলেই কাজ করে, কোনো setting লাগে না। বাকি দুটো ইচ্ছা হলে। বিস্তারিত [সিদ্ধান্ত ০০৫৫](adr/0055-live-follow-ups.md)-এ।

- [ ] **আগে ক অংশের email শেষ করুন।** নিজের domain-এ SPF, DKIM ও DMARC ছাড়া চালু করবেন না, কারণ email তখন spam-এ যায়।
- [ ] **SendPulse-এর plan দেখুন।** Free plan-এ ঘণ্টায় ৫০টি ও দিনে ৪০০টি email, sign-in-এর email-সহ। একজন customer কমপক্ষে ৩টি email পান: নিশ্চিত করার একটি আর sequence-এর দুটি।
- [ ] `FOLLOWUP_LIVE=true`, তারপর app restart।
- [ ] **নিজেকে দিয়ে প্রথম পরীক্ষা।** Automation → Email follow-up-এ উত্তরের ঠিকানা ও ডাক ঠিকানা দিন। Website-এর form-এ `followup_email` ও `followup_consent` নামে দুটি ঘর যোগ করুন, form link পাবেন Insights-এ। নিজে form জমা দিন, email থেকে নিশ্চিত করুন, তারপর Gmail-এর Unsubscribe বাটন চাপুন। কী কী দেখবেন তা [testing guide](testing.md)-এর শেষ অংশে আছে।
- [ ] **প্রতি সপ্তাহে একবার SendPulse-এর Sending history দেখুন।** যে email পরে ফেরত আসে বা যে কেউ spam বলে জানান, সেটা আমাদের app এখনো জানতে পারে না। পেলে app-এ সেই ঠিকানায় "Remove address" চাপুন।
- [ ] **CRM লাগলে:** `CRM_LIVE=true`, app restart, তারপর Automation → CRM webhook-এ নিজের CRM, Make, Zapier বা n8n-এর webhook ঠিকানা দিন। "Send test" সফল হলে তবেই sync চালু করা যায়।
- [ ] **আইনজীবীকে দেখান:** form-এর সম্মতির বাক্য, আর Privacy পাতার "People who ask for follow-up emails" অংশ।

বন্ধ করতে দুটোই `false` করে restart দিন। Unsubscribe তখনও কাজ করবে।

Inbox এই তালিকায় নেই। আসল message পড়তে Meta-র আলাদা অনুমোদন লাগে, তাই ওটা live server ও app দুই জায়গাতেই লুকানো থাকে।

## চ. চালু করার ক্রম

1. ক অংশ শেষ করে `deploy.sh`। তখনো কিছুই publish হবে না। Server-এ নতুন খালি database বসবে। এই computer-এর database, demo business বা test account সেখানে কপি করবেন না।
2. নিজের workspace-এ একটি CMS জোড়া দিয়ে draft বানান।
3. `OUTBOUND_CANARY`-তে নিজের workspace ID, তারপর `LIVE_PUBLISH_ENABLED=true`। Calendar থেকে একটি article পাঠান।
4. প্রতিটি network-এ একটি করে post, receipt-এর link খুলে মিলিয়ে দেখুন, তারপর Disconnect করে দেখুন।
5. একবার backup restore, একবার `control/outbound.pause` দিয়ে সব থামানো।
6. সব ঠিক থাকলে `OUTBOUND_CANARY` খালি করুন এবং প্রথম customer নিন।

## ছ. Mobile app: app বানানো হলে

API আর app-এর জন্য client তৈরি আছে, app নিজে এখনো বানানো হয়নি। [Developer-এর জন্য guide](MOBILE.md)। নিচের কোনোটা website live করতে লাগে না।

- [ ] [Expo](https://expo.dev) account ও একটি project। App বানানোর সময়ই লাগবে।
- [ ] Apple Developer account (বছরে টাকা দিতে হয়) ও Google Play Console account। দুটিতেই ব্যবসার নামে খুলুন, পরিচয় যাচাইয়ে সময় লাগে।
- [ ] Notification চালু করতে: Expo-তে "Enhanced push security" চালু করে একটি access token নিন, Apple-এর push key আর Firebase project Expo-তে যোগ করুন। Setting: `EXPO_ACCESS_TOKEN`, শেষে `PUSH_LIVE=true`।
- [ ] Website-এর link app-এ খুলতে: `IOS_APP_ID` (Team ID ও bundle ID একসঙ্গে), `ANDROID_PACKAGE`, `ANDROID_CERT_SHA256`।
- [ ] Store-এ প্রকাশের পর: `APP_STORE_URL`, `PLAY_STORE_URL`। পুরোনো version বন্ধ করতে হলে `APP_MIN_IOS`, `APP_MIN_ANDROID`।
- [ ] iOS app-এ plan বিক্রি বা checkout-এর link রাখার আগে Apple-এর 3.1 নিয়ম দেখে নিন। Google sign-in রাখলে "Sign in with Apple"-ও লাগবে, সেটা এখনো বানানো হয়নি।

যাচাই: নিজের phone-এ sign in করুন, website-এর Settings → Devices-এ phone-টি দেখা যায় কিনা দেখুন, তারপর সেখান থেকে sign out করুন।

## এখনো যা প্রমাণ হয়নি

Code official documentation মেনে লেখা এবং নকল উত্তর দিয়ে পরীক্ষা করা। Shopify, Webflow, Ghost, Wix, Stripe, Polar, Expo বা কোনো social network-এর আসল account-এ একবারও চালানো হয়নি, কারণ account নেই। তাই প্রতিটির প্রথম আসল পরীক্ষায় ছোটখাটো সমস্যা ধরা পড়তে পারে। সেজন্যই উপরের ক্রমে আগে নিজের workspace, পরে customer।
