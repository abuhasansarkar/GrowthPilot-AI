# Owner manual testing guide

## Local app চালু করা

প্রথমে [Account](http://127.0.0.1:3000/account) এবং [Ready](http://127.0.0.1:4000/ready) খুলুন। আগে থেকেই চললে দ্বিতীয় instance চালাবেন না। বন্ধ থাকলে Docker Desktop চালু করে QA copy-তে PowerShell থেকে চালান।

```powershell
Set-Location D:\web\GrowthPilot-QA
$env:COMPOSE_PROJECT_NAME = "gpqa261226"
docker compose -p gpqa261226 up -d
node infra/start.mjs --preview
```

আলাদা QA database, Mailpit ও secrets এই directory-তে আছে। মূল checkout-এর .env কপি করবেন না। Preview foreground-এ চালালে Ctrl+C দিয়ে বন্ধ করুন। মূল project একই ports ব্যবহার করলে আগে QA app বন্ধ করে এখানেই `docker compose -p gpqa261226 stop` চালান। কোনো volume মুছতে হবে না।

## প্রথমবার পরীক্ষা

1. [Sign in](http://127.0.0.1:3000/account) থেকে **Create an account**। Full name-এ Demo Owner, Email address-এ নিজস্ব নতুন `owner-27a@example.test` এবং একটি অনন্য test password লিখে **Create account** চাপুন। Check your inbox আর code লেখার ঘর দেখবেন। ঠিকানাটি আগে ব্যবহৃত হলে suffix বদলান।
2. [Mailpit](http://127.0.0.1:58025)-এ ওই ঠিকানার Verify message থেকে ৬ সংখ্যার code নিয়ে page-এ লিখুন, তারপর **Confirm email** চাপুন। My workspaces আসবে। Message-এর link চাপলেও চলবে, তখন Email verified দেখে **Sign in** করুন। কেবল local test email ব্যবহার করুন।
3. **New workspace** → Business name **Harbor Wash**, City **Tampa**, Time zone **America/New_York** → **Create workspace**। একইভাবে North Studio ও London বানিয়ে Active workspace বদলান। প্রথমটিতে ফিরে Tampa দেখতে হবে।
4. **Open Brand Hub** → **Use local demo site** → **Add site** → **Verify ownership**। Consent checkbox দিয়ে **Scan website**। Driveway cleaning ও Tampa দেখা উচিত। Offer, Location ও /quote-এর পাশে **Confirm** দিন। Location-এ **Lock** দিয়ে rescan করুন। Tampa বদলানো উচিত নয়।
5. **SEO audit** খুলুন। Noindex-এ **Ignore** দিন। Rescan-এর পর একই issue-তে Ignored থাকবে। Demo site-এর blocked page প্রত্যাশিত।
6. Dashboard-এর **Campaign planner**-এ Command লিখুন `Generate five Facebook posts for next week at noon.` → **Extract fields**। Facebook 5 ও Local time 12:00 দেখবেন। এবার `Schedule three posts at 10 am and 14:00.` দিলে Conflicting times দেখাবে। আগের count থাকবে।
7. **Use sample** → **Extract fields**। Audience **Homeowners**, Start date **2030-01-07** → **Save brief**। Credit budget 4 দিয়ে **Compile plan** করলে Insufficient credits, 5 দিলে 5 deliverables দেখবেন। Date ও timezone নিজে মিলিয়ে নিন।
8. **Open Content Studio** → **Generate drafts**। Saved version 1 আসবে। একটি Facebook draft খুলে নিজের পরীক্ষামূলক text লিখুন। Saved version 2 হলে reload করে লেখা মিলিয়ে নিন। Unsupported discount দিলে warning প্রত্যাশিত।
9. Review queue-তে অনুমোদিত local simulation ছাড়া অন্য destination ব্যবহার করবেন না। **Submit selected**, comment থাকলে **Resolve**, তারপর **Approve selected**। Version বদলালে আগের approval দিয়ে নতুন content পাঠানো উচিত নয়। Calendar-এ **Next** ও **Today** দিয়ে workspace-এর স্থানীয় দিন দেখুন। কোনো বাস্তব Send বা Publish প্রয়োজন নেই।
10. Dashboard থেকে **Sign out** করুন। Account-এ ফিরতে হবে। Back বা reload-এর মাধ্যমে private data খুললে পরীক্ষা বন্ধ করুন।

## ব্যর্থ হলে

Step নম্বর, browser, সময়, কোন message দেখেছেন এবং প্রত্যাশিত ফল লিখুন। Screen capture থেকে email, token, password, OTP, recovery code ও link মুছে নিন। অন্য workspace-এর তথ্য বা duplicate receipt দেখলে পুনরায় submit করবেন না। [Issue list](BUG-REPORT.md) মিলিয়ে দেখুন।
