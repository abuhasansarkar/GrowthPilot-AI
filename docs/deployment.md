# Production-এ নেওয়ার গাইড

এই গাইড সেই মানুষের জন্য যে server চালাবে। একটি Linux server-এ পুরো product চলে। সব password server-এই থাকে, chat বা Git-এ দেবেন না।

## ১. আগে যা লাগবে

| কী               | কেন                                             | কী নেবেন                                                                      |
| ---------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Server           | App, database আর backup এখানে চলে               | Ubuntu 24.04, 2 CPU, 4 GB RAM, 60 GB disk, একটি স্থায়ী IPv4                    |
| Domain           | HTTPS ও email link                              | যেমন `app.আপনার-domain`, A record server-এর IP-তে                             |
| Email provider   | Account verify, password reset, আমন্ত্রণ, alert   | যেকোনো SMTP provider। Domain-এ SPF, DKIM ও DMARC record বসাতে হবে             |
| ছবি রাখার জায়গা  | Customer-এর upload করা ছবি                      | Cloudflare R2-তে একটি private bucket। না নিলে ছবি database-এ থাকে             |
| Offsite storage  | Server নষ্ট হলেও যেন data থাকে                   | R2-তে দ্বিতীয় একটি bucket, আলাদা token-সহ। অন্য কোম্পানির S3 bucket হলে আরও ভালো |
| Password manager | `.env.production`-এর একটি copy                  | `BACKUP_KEY` হারালে কোনো backup খোলা যাবে না                                  |
| Uptime monitor   | পুরো server বন্ধ হলে নিজের monitor জানাতে পারে না | যেকোনো বাইরের service, ঠিকানা `https://DOMAIN/api/ready`                      |
| আইনি পরামর্শ      | Terms ও Privacy এখন খসড়া                        | একজন আইনজীবী দেখে দেবেন                                                       |

## ২. Server তৈরি

Docker Engine ও Compose plugin বসান ([Docker-এর গাইড](https://docs.docker.com/engine/install/ubuntu/))। Firewall-এ শুধু 22, 80 ও 443 খোলা রাখুন। SSH-এ password বন্ধ করে key ব্যবহার করুন। তারপর code আনুন:

```sh
git clone REPOSITORY growthpilot && cd growthpilot
sh infra/production/setup.sh app.example.com
```

`setup.sh` নতুন random key-সহ `.env.production` বানায়। দ্বিতীয়বার চালালে কিছু বদলায় না।

## ৩. Setting পূরণ

`.env.production` খুলে লিখুন। লেখা যাচাই করতে `deploy.sh` আগে নিজেই পরীক্ষা চালায়, আর কী বাকি তা নাম ধরে বলে।

| Setting                                                                            | আবশ্যক | কী লিখবেন                                                                                                 |
| ---------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------- |
| `SMTP_HOST`, `SMTP_PORT`                                                           | হ্যাঁ   | SendPulse-এর জন্য `smtp-pulse.com` ও `465` আগে থেকেই বসানো                                                 |
| `SMTP_USER`, `SMTP_PASS`                                                           | হ্যাঁ   | SendPulse > SMTP > Dashboard > Connection using server settings। Password-এর দুই পাশের quote রেখে দিন      |
| `SMTP_FROM`                                                                        | হ্যাঁ   | যে domain SendPulse-এ verify করেছেন, তার একটি ঠিকানা                                                      |
| `EMAIL_API_USERS`                                                                  | ইচ্ছা  | যে account-গুলো `/api/send-email` দিয়ে পাঠাতে পারবে তাদের email। SendPulse-এর API key নয়। খালি মানে কেউ না |
| `SIGNUP_EMAILS`                                                                    | হ্যাঁ   | আপনার নিজের email। একাধিক হলে comma                                                                       |
| `SUPPORT_EMAIL`                                                                    | উচিত  | Customer কোথায় লিখবে। Plan চাওয়ার button-ও এখানে লেখে                                                     |
| `LEGAL_NAME`, `LEGAL_ADDRESS`                                                      | উচিত  | Terms ও Privacy-তে কোম্পানির নাম ও ঠিকানা                                                                  |
| `LEGAL_REVIEWED`                                                                   | পরে   | আইনজীবী দেখার পর `true`। তার আগে পাতায় "Draft" লেখা থাকে                                                  |
| `ALERT_EMAIL` বা `ALERT_WEBHOOK_URL`                                               | উচিত  | সমস্যা হলে কাকে জানাবে                                                                                     |
| `MEDIA_STORE`, `S3_*`                                                              | উচিত  | Cloudflare R2-এর চারটি মান বসিয়ে `MEDIA_STORE=r2`। নিচের ৩ক অংশ দেখুন                                      |
| `OFFSITE_BUCKET` ও বাকি `OFFSITE_*`                                                | উচিত  | Backup-এর দ্বিতীয় copy                                                                                     |
| `LIVE_PUBLISH_ENABLED`                                                             | পরে   | সব পরীক্ষার পর `true`। তার আগে কিছুই publish হয় না                                                          |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                         | ইচ্ছা  | Google sign-in ও Search Console                                                                           |
| `GSC_LIVE`                                                                         | পরে   | Google app verify করার পর `true`                                                                          |
| `META_APP_ID`, `META_APP_SECRET`, `META_LIVE`                                      | পরে   | Meta app review পাসের পর                                                                                  |
| `INSTAGRAM_LIVE`, `LINKEDIN_*`, `GOOGLE_BUSINESS_LIVE`, `THREADS_*`, `PINTEREST_*` | পরে   | প্রতিটির অনুমোদনের পর। বিস্তারিত [মালিকের তালিকায়](OWNER-CHECKLIST.md)                                       |
| `CHANNEL_TEST_WORKSPACE`                                                           | ইচ্ছা  | অনুমোদনের আগে নিজের একটি workspace-এর ID                                                                   |
| `BILLING_LIVE`, `BILLING_PROVIDER`, `STRIPE_*` বা `POLAR_*`                        | পরে   | Staging-এ test card দিয়ে পরীক্ষার পর। ধাপগুলো [মালিকের তালিকার খ অংশে](OWNER-CHECKLIST.md)                  |
| `CUSTOMER_MAIL_LIVE`, `CUSTOMER_MAIL_HOURLY`                                       | পরে   | পুরোনো customer-দের email। SendPulse-এর অনুমতি ও আইনজীবীর মত নেওয়ার পর `true`                               |
| `FOLLOWUP_LIVE`, `CRM_LIVE`                                                        | পরে   | Form থেকে আসা follow-up email ও customer-এর CRM। [মালিকের তালিকার ঙ২ অংশ](OWNER-CHECKLIST.md)             |
| `OUTBOUND_CANARY`                                                                  | ইচ্ছা  | প্রথম পরীক্ষায় শুধু এই workspace publish করতে পারে। খালি মানে সবাই                                            |
| `OPENAI_API_KEY`, `AI_DAILY_CENTS`, `PLANNER_LIVE`, `MARKETING_AI_LIVE`            | ইচ্ছা  | AI দিয়ে লেখা ও command পড়া। দৈনিক সীমা ০ থাকলে বন্ধ                                                        |

পুরনো `.env.production`-এ `SMTP_URL` ও `MAIL_FROM` থাকলে সেগুলোও চলবে। দুটোই ভরা থাকলে `SMTP_URL` ব্যবহার হবে।

### ৩ক. ছবি Cloudflare R2-তে

1. `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` বসান, `MEDIA_STORE=r2` করুন, তারপর `deploy.sh`।
2. `gp run --rm operator media-check`। এটি একটি পরীক্ষার file লেখে, পড়ে, মুছে দেয়। ভুল থাকলে Cloudflare-এর উত্তরটাই দেখায়।
3. আগের ছবি database-এ থাকলে: `gp run --rm operator media-move r2`। মাঝপথে থামলে আবার চালান, বাকিটুকু করবে। আগে একটি workspace দিয়ে দেখতে শেষে তার ID লিখুন।

প্রতিটি server-এর নিজের bucket লাগবে। Staging আর production একই bucket ব্যবহার করবে না।

Google ও Meta-তে এই ঠিকানাগুলো বসাবেন:

- Google sign-in: `https://DOMAIN/api/auth/callback/google`
- Search Console: `https://DOMAIN/v1/google-search/callback`
- Facebook: `https://DOMAIN/v1/facebook/callback`
- Instagram, LinkedIn, Google Business, Threads ও Pinterest: `https://DOMAIN/v1/channels/callback`
- Stripe webhook: `https://DOMAIN/v1/billing/stripe`
- Polar webhook, শুধু `BILLING_PROVIDER=polar` হলে: `https://DOMAIN/v1/billing/webhook`
- Meta-র Data deletion instructions: `https://DOMAIN/deletion`

## ৪. চালু করা

```sh
sh infra/production/deploy.sh
```

এটি image বানায়, setting যাচাই করে, থাকলে backup নেয়, database হালনাগাদ করে, সব চালু করে এবং শেষে HTTPS দিয়ে পরীক্ষা করে। প্রতিবার নতুন version-এ `git pull` করে একই command।

সুবিধার জন্য ছোট নাম:

```sh
alias gp='docker compose -f compose.production.yaml --env-file .env.production'
gp ps
gp logs --tail 50 api worker
```

## ৫. প্রথম পরীক্ষা

1. `https://DOMAIN/account?signup` খুলে `SIGNUP_EMAILS`-এর ঠিকানায় account বানান, email verify করুন, authenticator চালু করুন, recovery code রেখে দিন।
2. Workspace বানিয়ে Brand Hub-এ নিজের website যোগ করুন, মালিকানা প্রমাণ করুন, scan করে fact approve করুন।
3. WordPress-এ Author role-এর একজন নতুন user বানান, তার profile থেকে Application Password নিন। Approvals, Channels-এ জোড়া দিন।
4. একটি article approve করে WordPress-এ draft বানান এবং দেখুন।
5. `LIVE_PUBLISH_ENABLED=true` দিন। প্রথমে `OUTBOUND_CANARY`-তে শুধু নিজের workspace ID লিখুন, তারপর `deploy.sh`। Calendar-এ একটি article-এর সময় দিন, publish হলো কি না দেখুন। ঠিক থাকলে `OUTBOUND_CANARY` খালি করুন।
6. Alert পরীক্ষা: `gp stop worker` দিয়ে দুই মিনিট অপেক্ষা করুন। Email আসবে `worker_missing`। তারপর `gp start worker`।
7. নিচের নিয়মে একবার backup restore করে দেখুন। এটা না করলে backup আছে ধরে নেবেন না।

## ৬. Customer ও টাকা

`BILLING_LIVE=true` থাকলে customer নিজেই Stripe-এর পাতায় card দিয়ে plan নেয়, ৭ দিনের trial শেষে প্রথম টাকা কাটে, আর Billing পাতা থেকে সে নিজেই plan বদলায় বা বাতিল করে।

```sh
gp run --rm operator stripe-setup --live     # একবার: দুটি price ও customer-এর পাতা
gp run --rm operator stripe-check            # সব setting ও webhook ঠিক আছে কি না
gp run --rm operator stripe-sync             # Stripe-এর সাথে প্রতিটি plan মিলিয়ে নেয়
```

Billing বন্ধ থাকলে বা invoice-এ টাকা নিলে:

```sh
gp run --rm operator list
gp run --rm operator plan WORKSPACE_ID solo --ref INV-2027-001 --days 30 --amount 49
gp run --rm operator end WORKSPACE_ID          # মেয়াদ শেষে বন্ধ
gp run --rm operator end WORKSPACE_ID --now    # এখনই বন্ধ
```

একই invoice নম্বর দুইবার নেয় না। আগে renew করলে বাকি দিন হারায় না। Workspace-এ মালিক Billing পাতায় invoice নম্বর ও টাকা দেখবে।

## ৭. Backup ও restore

প্রতি ঘণ্টায় encrypted backup হয়, server-এ ৩ দিন আর offsite-এ ৩০ দিন থাকে। অর্থাৎ সবচেয়ে খারাপ হলে এক ঘণ্টার কাজ হারাতে পারে।

```sh
gp exec backup sh -c 'ls -lh /backups'
gp exec backup restore.sh growthpilot-YYYYMMDDTHHMMSSZ.dump.enc growthpilot_restored
```

Restore সবসময় নতুন database-এ হয়, তাই চালু data নষ্ট হয় না। মুছে ফেলা workspace restore-এর পর আবার মুছে দেওয়া হয়। এই database ব্যবহার করতে:

1. `gp stop api worker web`
2. `.env.production`-এ `POSTGRES_DB=growthpilot_restored`
3. `gp up -d --wait`
4. পুরোনো সময়ের post আবার যাওয়ার আগে Calendar মিলিয়ে নিন। দরকার হলে আগে `touch control/outbound.pause` দিন।

ছবি R2-তে থাকলে database-এর backup-এ শুধু নাম থাকে। তাই backup job একই সময়ে ছবিগুলোও offsite bucket-এর `media/`-তে copy করে। মুছে যাওয়া ছবি `removed/তারিখ/`-তে ৩০ দিন থাকে। Restore-এর পর `gp run --rm operator media-check` চালান। কোনো ছবি না থাকলে নাম বলে দেবে। সেগুলো দুই bucket-এর token দিয়ে rclone-এ ফেরত আনুন: `rclone copy offsite:BACKUP_BUCKET/media media:PICTURE_BUCKET/media`।

একদম নতুন server-এ: code আনুন, পুরোনো `.env.production` বসান, `deploy.sh` চালান, তারপর `restore.sh`-এ backup-এর নাম দিন। ফাইল না থাকলে offsite থেকে নিজে আনবে।

## ৮. জরুরি অবস্থা

- **সব publishing থামাতে:** `touch control/outbound.pause`। চালু করতে `rm control/outbound.pause`। Restart লাগে না।
- **আগের version-এ ফিরতে:** `sh infra/production/deploy.sh rollback VERSION`। VERSION দেখতে `docker images growthpilot`। Migration শুধু নতুন জিনিস যোগ করে, তাই পুরোনো version চলে। ব্যতিক্রম: ছবি R2-তে থাকলে 0039-এর আগের version-এ ফেরার আগে `MEDIA_STORE=database` করে `deploy.sh`, তারপর `gp run --rm operator media-move database` চালান।
- **Error code:** Customer একটি code পাঠালে `gp logs api worker | grep CODE`।

## ৯. Encryption key বদলানো

1. `openssl rand -base64 32` দিয়ে নতুন key বানান।
2. `TOKEN_KEY=নতুন,পুরোনো` লিখে `deploy.sh`।
3. `gp run --rm operator rotate-keys`। কোনো login পড়া না গেলে workspace-এর ID বলে দেবে।
4. `TOKEN_KEY=নতুন` লিখে আবার `deploy.sh`।

`SESSION_SECRET` বদলালে সবাইকে নতুন করে sign in করতে হবে এবং চালু 2FA পড়া যাবে না, তাই শুধু key ফাঁস হলে বদলান।

## ১০. Managed database নিলে

Migration ও operator command চালাতে এমন database user লাগে যে row security পেরোতে পারে (superuser বা `BYPASSRLS`)। কেনার আগে provider-এর কাছে এটা জেনে নিন। Managed point-in-time recovery নিলে data হারানোর সীমা এক ঘণ্টা থেকে কয়েক মিনিটে নামে।
