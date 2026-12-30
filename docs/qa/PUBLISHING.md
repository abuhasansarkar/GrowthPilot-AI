# GrowthPilot · Publishing Automation

## লোকাল ব্যবহার

[Local preview](http://127.0.0.1:3100/account) থেকে Demo Owner হিসেবে ঢুকুন। স্থানীয় account-এর তথ্য project-এর ignored .local/engine-accounts.json ফাইলে আছে। সেটি শেয়ার করবেন না।

1. **Content Studio** থেকে লেখা ও ছবি দেখে **Send for review** দিন। WordPress article-এর heading এবং service ও contact link এখন preview-তেই দেখা যায়। কেবল নিজের ব্যবহারের অধিকার থাকা ছবি বাছুন।
2. **Approval queue** থেকে অনুমোদিত destination ও version দেখে সিদ্ধান্ত নিন। WordPress-এর ক্ষেত্রে আগে remote draft দরকার। Demo workspace-এ simulated destination ব্যবহার করুন।
3. **Calendar → Review schedule** থেকে পোস্ট বাছুন। একইসঙ্গে ৩০টি পর্যন্ত বাছা যায়। প্রতিটির campaign time, গন্তব্য ও simulation চিহ্ন দেখুন। সংখ্যা মিলিয়ে **Confirm schedule** চাপুন। আলাদা পোস্টের জন্য **Choose another time** ব্যবহার করুন।
4. WordPress article-এর ওপর নির্ভরশীল Facebook পোস্ট একই Studio version-এর প্রকাশিত link পাওয়া পর্যন্ত অপেক্ষা করে। পোস্টের বিস্তারিত খুলে attempt, পরের retry-এর সময় এবং প্রযোজ্য ক্ষেত্রে receipt দেখুন। Approval queue-তে সরাসরি ওই পোস্টটি খোলা যায়।
5. অনিশ্চিত ফল পেলে পোস্ট আবার পাঠাবেন না। সংরক্ষিত WordPress ID থাকলে **Verify WordPress post** দিয়ে বর্তমান লেখা মিলিয়ে নিন। এতে কোনো post তৈরি বা publish হয় না। draft পাওয়া গেলে স্বয়ংক্রিয়ভাবে আবার পাঠানো হবে না। প্রয়োজনে Calendar-এ সময় নতুন করে বেছে নিন। অন্য পোস্ট চালুর আগে pending ফল ও pause-এর কারণ দেখুন।
6. **Recheck Facebook receipt** অনুমোদিত Page-এর সংরক্ষিত post ID যাচাই করে। ID না থাকলে সরাসরি Page দেখে manual সিদ্ধান্ত দিন। Simulated receipt live প্রকাশের প্রমাণ নয়।

## Local QA

QA uses the isolated gpengineqa database, API port 4106, web port 3100 and disabled live sends. Follow the local environment instructions in [ENGINE.md](ENGINE.md). Stop the preview before delivery integration tests. Run the following with those settings.

```powershell
pnpm.cmd migrate
pnpm.cmd test
pnpm.cmd run test:integration
pnpm.cmd wordpress:check
pnpm.cmd build
$env:GP_ENGINE_SHOTS = "1"
pnpm.cmd exec playwright test tests/publishing.spec.ts tests/wordpress.spec.ts tests/insights.spec.ts tests/engine.spec.ts
```

The disposable WordPress test installs an isolated local site, uses short-lived test accounts and removes its own containers. It verifies private draft creation, duplicate slugs, media, remote edits, read-only recovery, publication of the same ID, roles and revocation. No customer site is contacted.

## Results

140 unit tests and 65 integration tests passed. All eight disposable WordPress 7.2 checks passed. Four targeted Chrome journeys passed on the final application build. The tests covered the assistant, receipt recheck, scheduling a selected subset, recovery, keyboard controls, accessibility and overflow. The full browser suite was not rerun. Formatting, type checks, lint and build passed. The 0023 migration was applied to the isolated database only.

[Mobile calendar](publishing-calendar-360.png) · [Tablet](publishing-calendar-768.png) · [Desktop](publishing-calendar-1440.png)

## Live gates

অতিরিক্ত live configuration ছাড়া লোকাল পরীক্ষা চালানো যায়। পরবর্তী live পরীক্ষায় অনুমোদিত WordPress test site, অনুমোদিত Meta app এবং test Page দরকার। Credential server-এর secret store-এ রাখুন। একবার পাঠানোর অনুমতি আলাদাভাবে দেওয়ার পর গন্তব্যে সরাসরি ফল, একটিমাত্র পোস্ট ও receipt মিলিয়ে নিতে হবে। অন্য social channel-এর live scheduling এখনো বাকি। [Recovery design and rollback](../adr/0024-publishing-recovery.md).
