# UI ও responsive audit

১৬টি rendered page state-এ ১২টি viewport। Overview, account, তিনটি policy, dashboard, Brand Hub, planner, studio, reviews, calendar, portal, automation, insights, billing ও tracking demo। একটি page load-এর পরে viewport resize করা হয়েছে। আলাদা mobile boot বা physical touch device নয়।

320×568, 360×800, 375×812, 390×844, 414×896, 768×1024, 1024×768, 1280×720, 1366×768, 1440×900, 1920×1080 ও 2560×1440। প্রতি engine ১৯২টি observation। [Chrome](evidence/chromium-layout.csv), [Firefox](evidence/firefox-layout.csv), [WebKit](evidence/webkit-layout.csv)। প্রতি row-এ document overflow, interactive node count, complete কিন্তু broken image এবং navigation load time আছে।

- Account-এর email box ৪৭px সরে যেত। BUG-007-এর পরে একই y-তে থাকে। [আগে](screenshots/before-loading.png) ও [পরে](screenshots/after-loading.png)।
- পুরোনো refresh, malformed signup ও sign out-এর race-এর জন্য BUG-002, 003 এবং 009 দেখুন। Error ও network listener চালু রেখেই retest করা হয়েছে।
- Mobile ও desktop evidence-এ [Planner](screenshots/chromium-planner-360.png), [Calendar](screenshots/webkit-calendar-1440.png) এবং [Account](screenshots/firefox-account-360.png) আছে।
- ৪২১টি static JSX location একটি discovery list। একই control পুনরায় render হতে পারে। সব conditional button click, inner clipping, drag gesture, modal, visual alignment, translated strings ও theme state যাচাই হয়নি। কোনো নির্দিষ্ট dead control প্রমাণিত হয়নি।
