# GrowthPilot · Marketing assistant

## প্রথমে কীভাবে দেখবেন

1. Local preview-তে Owner হিসেবে ঢুকে Harbor Wash নির্বাচন করুন। **Planner** থেকে **Saved campaigns**-এ Quote requests বেছে নিন। ৮টি deliverable-সহ plan-এ draft আগে থেকেই আছে। নতুন হলে verified site-এর offer ও CTA approve করে plan compile করুন।
2. **Strategy assistant** খুলে **Campaign focus** নির্বাচন করুন। **Preview locally** থেকে চার সপ্তাহের suggestion দেখুন। **Apply weekly goals** দিলে শুধু unlocked goal বদলাবে। পরিবর্তন রাখতে **Save edits** চাপুন।
3. **Open Content Studio** থেকে প্রয়োজনে **Generate drafts** দিন। একটি draft বেছে **Writing assistant** খুলুন। **Use text from** দিয়ে একই campaign-এর আরেকটি saved draft-ও বেছে নেওয়া যায়।
4. **Preview locally** দিয়ে তুলনা করুন। **Apply to this draft** নতুন version হিসেবে autosave করে। **Dismiss suggestion** আগের লেখা রাখে। Publish করার permission বদলায় না। Plan-এর revision বদলালে Studio-তে নতুন draft তৈরি ও পুনরায় review লাগতে পারে। Content client-এর কাছে পাঠানোর আগে প্রতিটি তথ্য মিলিয়ে নিন।
5. কোনো unsaved change থাকলে আগে Save করুন। Source বা CTA বদলে গেলে আবার scan ও compile করুন। কোনো নতুন version এই সময় তৈরি হলে refresh করে আবার preview নিন।

## Configuration

Local mode-এর জন্য API key দরকার নেই। এই mode template-নির্ভর। OpenAI-এর output নয়। Production-এ শুধু server secret store ব্যবহার করুন।

| Variable          | Default | কাজ                                                                                                                     |
| ----------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| MARKETING_AI_LIVE | false   | Owner-এর জন্য paid strategy এবং writing action                                                                           |
| PLANNER_LIVE      | false   | পুরোনো command extraction আলাদাভাবে নিয়ন্ত্রণ করে                                                                          |
| AI_DAILY_CENTS    | 0       | দুটো feature-এর shared daily reservation। প্রতি uncached call-এ ২ US cent reserve ও প্রতি workspace-এ দিনে সর্বোচ্চ ৫টি call |
| OPENAI_API_KEY    | empty   | API server-এর project secret                                                                                            |
| OUTBOUND_CANARY   | empty   | প্রথম পরীক্ষায় শুধু অনুমোদিত workspace ID ব্যবহার করুন                                                                         |

Budget, privacy ও provider access অনুমোদিত হলে server-এ settings বদলে API restart করতে হবে। Provider billing ও response quality যাচাই বাকি। Production এখনো চালু করা হয়নি। [Implementation notes](../adr/0023-campaign-assistant.md) ও [plan](../ENGINE-PLAN.md)।

## নতুন সুবিধা ব্যবহার

- **Strategy assistant** অথবা **Writing assistant** খুলে Preview locally চাপুন। "Make it shorter", "Help buyers compare", "Explain", "More detail" বা "Focus on enquiries" লিখে আবার preview দিন। স্থানীয় mode নির্দিষ্ট নির্দেশ বোঝে। একই প্রস্তাবে সর্বোচ্চ তিনটি নির্দেশ দেওয়া যায়। Start over দিলে প্রস্তাব ও নির্দেশ মুছে যায়। Paid mode চালু করলে আগের প্রস্তাবের অংশ ও editing request-ও provider-এর কাছে যায়।
- **Business memory** খুলে service, campaign audience, অনুমোদিত audience, location, voice এবং restricted phrase-এর সংখ্যা দেখুন। Review in Brand Hub থেকে তথ্য ঠিক করুন। Locked ও approved তথ্য অগ্রাধিকার পায়। আলাপ থেকে কোনো তথ্য স্বয়ংক্রিয়ভাবে approved হয় না।
- **Adapt focus to tracked results** দিলে শেষ ২৮ দিন ও তার আগের ২৮ দিনের click এবং form submission তুলনা হবে। Demo event বাদ যায়। ৩০টির কম সাম্প্রতিক click থাকলে আপনার focus রাখা হয়। এটি পর্যালোচনার জন্য প্রস্তাব। নিজে থেকে বাজেট বা প্রকাশের সময় বদলায় না।
- **Editorial checks**-এ পুনরাবৃত্তি, বড় বাক্য, service উল্লেখ, channel length এবং প্রয়োজন অনুযায়ী heading বা action যাচাই করুন। এই নিয়মগুলো সব ভুল ধরতে পারে না।
- **Brand Hub → SEO audit → Competitor references** থেকে URL সেভ করুন। Compare headings-এ ব্যবহারের অনুমতি আছে এমন সর্বোচ্চ ২০টি heading দিন। মিল নির্ণয় করা হয় নিজের সাইটের scan করা heading-এর শব্দের সঙ্গে। Save research idea দিলে source সহ Ideas-এ সেভ হবে। Competitor-এর সাইটে কোনো request যায় না।
- **Insights → Google Search → Keyword opportunities**-এ নির্বাচিত তারিখে impressions অনুযায়ী প্রথম ১০০টি query থেকে সর্বোচ্চ আটটি দেখায়। ১০০ বা বেশি impression এবং প্রথম দশে ২%-এর কম CTR অথবা ১০-এর বেশি থেকে ২০ পর্যন্ত average position হলে পরামর্শ দেখায়। Data পুরোনো হলে refresh দরকার। ভাষা দেখে অনুমান করা intent ভুলও হতে পারে।
- **Content Studio → Graphics & image rights** থেকে নিজের ছবি, প্রয়োজনে logo, alt text ও brand color দিন। Generate three sizes দিয়ে wide, square ও tall PNG ডাউনলোড বা একটি বেছে Attach graphic করুন। নতুন ছবি তৈরি করতে কোনো generative service ব্যবহার করা হয় না।
- **Approval queue → Delivery check** থেকে Owner অনুমোদনের অবস্থা, destination ও পরের কাজ দেখবেন। Uncertain বা conflict থাকলে গন্তব্যে আগের কপি খুঁজে নিন। এই panel কোনো post পাঠায় না।

## দ্বিতীয় ধাপের যাচাই

[Strategy desktop](engine/v2-Strategy-1440.png) · [Strategy mobile](engine/v2-Strategy-390.png) · [Writing desktop](engine/v2-Writing-1440.png) · [Writing mobile](engine/v2-Writing-390.png)

Production build, typecheck, lint, format, 137 unit এবং 63 integration test পাস করেছে। চারটি নির্বাচিত Chrome journey-তে Assistant, competitor observation থেকে Ideas, তিনটি PNG মাপ ও সংরক্ষণ, Search Console-এর simulated ও stale data, Instagram simulation এবং WordPress recovery ও draft-only mode যাচাই হয়েছে। 320 থেকে 1440px-এর নির্বাচিত viewport-এ overflow এবং axe accessibility check রয়েছে। পুরো browser suite ও paid provider চালানো হয়নি।

Preview বন্ধ রেখে QA environment-এ `$env:GP_ENGINE_SHOTS="1"` দিয়ে `pnpm.cmd exec playwright test tests/engine.spec.ts tests/insights.spec.ts tests/instagram.spec.ts tests/wordpress.spec.ts` চালালে নতুন screenshot .local-এ থাকবে। আগের QA ছবিগুলো অক্ষত থাকবে।

## প্রথম ধাপের যাচাই

- Production build, lint ও TypeScript পাস করেছে। Unit ১২৯টি, integration ৬২টি, targeted Chrome journey ১টি। আগের ৩৯টি browser test পুরোটা এই ধাপে চালানো হয়নি।
- নতুন ৭টি unit case এবং ৩টি integration case-এ provider reply simulate করা হয়েছে। Owner, editor, viewer role ও চার সপ্তাহের lock, input privacy, invalid output, duplicate request, stale result ও usage handling যাচাই রয়েছে। Real provider call নেই।
- Browser-এ signup, Mailpit verification, দুটি workspace, cross-workspace denial, invalid command, source rejection, preview, save, reload ও draft version যাচাই হয়েছে। 320, 390, 768, 1440px-এ document overflow check ও desktop-এ axe চালানো হয়েছে। প্রথমবার heading order সমস্যা ধরা পড়ে। Heading hierarchy, sticky toolbar এবং local copy-তে দরকারি paragraph ফেরানোর পর retest পাস করেছে।
- [Desktop strategy](engine/Strategy-1440.png) এবং [mobile writing](engine/Writing-390.png)।

## এই কম্পিউটারের isolated preview

[Local preview](http://127.0.0.1:3100/account) ও API 4106। Restaurant-DK 3000 ব্যবহার করছে। Demo login এই project-এর ignored .local/engine-accounts.json-এ রাখা আছে। File-টি শেয়ার করবেন না। আগের demo account file বদলায়নি। Public signup-এর জন্য এই setup ব্যবহার করবেন না।

পুনরায় শুরু করতে আগে নিশ্চিত হোন যে আগের preview বন্ধ হয়েছে। QA project এবং মূল GrowthPilot database একই published port ব্যবহার করে। একবারে একটিই চালান।

```powershell
Set-Location D:\web\GrowthPilot-AI
$env:COMPOSE_PROJECT_NAME = "gpengineqa"
$env:APP_URL = "http://127.0.0.1:3100"
$env:API_URL = "http://127.0.0.1:4106"
$env:PLANNER_LIVE = "false"
$env:MARKETING_AI_LIVE = "false"
$env:AI_DAILY_CENTS = "0"
$env:LIVE_PUBLISH_ENABLED = "false"
docker compose -p gpengineqa up -d --wait
pnpm.cmd build
node infra/start.mjs --preview
```

মূল GrowthPilot database ফের চালানোর আগে preview বন্ধ করে `docker compose -p gpengineqa stop` ব্যবহার করুন। অন্য URL হলে সেই URL-এর environment-এ আবার build দিতে হবে। এখানকার database ও account মূল project-এ import হয়নি।

## Regression

Preview বন্ধ রেখে একই loopback environment-এ `pnpm.cmd test`, `pnpm.cmd run test:integration`, `pnpm.cmd build`, `pnpm.cmd exec playwright test tests/engine.spec.ts` চালানো যায়। API tests-এর model, actor এবং budget test doubles। Database ও cache বাস্তব local service। Browser test-এ actual local signup, owner session এবং server-side role enforcement আছে। কোনো real provider credential লাগে না।
