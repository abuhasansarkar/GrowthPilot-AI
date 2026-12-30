# Performance ও recovery

Windows local production build-এ আলাদা Chrome lab sample। একক interaction-এর Event Timing duration-কে field INP বলা হয়নি। Cache ও concurrent QA workload ফল বদলাতে পারে। [Before](evidence/lab-before.json) এবং [after](evidence/lab.json)।

| Route    | LCP ms আগে → পরে | CLS আগে → পরে | Sample interaction ms | Script transfer bytes পরে |
| -------- | ---------------- | ------------- | --------------------- | ------------------------- |
| /        | 912 → 872        | 0 → 0         | 160                   | 192514                    |
| /account | 280 → 240        | 0.1768 → 0    | 40                    | 5605                      |

Chrome-এ 1440×900, overview-তে North Studio নির্বাচন, account-এ Create an account। প্রথম fix-এ CLS 0.1299 রয়ে গিয়েছিল। একই main container ব্যবহারের পরে তিনটি অতিরিক্ত navigation-এ layout shift পাওয়া যায়নি। Lab LCP 2500 ms এবং CLS 0.1 লক্ষ্যের মধ্যে। Account sample-এ shared scripts cache থেকে আসতে পারে। Layout CSV-তে loadMs একবারের document load, resize প্রতি নতুন timing নয়।

| Probe                         | Dataset                                                                                                     | ফল                                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| node infra/load.mjs --quick   | ১০ সেকেন্ড, ২০ client, দুই demo slug                                                                          | ২০০টি read, ০ error, p95 102.97 ms, লক্ষ্য 500 ms                                                                                |
| node infra/qa-scale.mjs       | ১০ → ১০০ campaigns, ১,০০০ versions, ১০,০০০ events যার ১,০০০ form_success, আরও ১০,০০০ daily metrics, ১৮০ দিন | ২০ aggregate query, p95 8.39 ms, CTR 5%, rollback-এর পর workspace অনুপস্থিত                                                      |
| ops:check                     | ১,০৩৬ requests-এর local snapshot                                                                            | ০ server error, ৩ auth failure, ০ overdue seconds, কোনো alert issue পাওয়া যায়নি                                                |
| restore:check ও release:drill | disposable restored copy এবং prior build 3f4de1f                                                            | workspace/source/fact/version মিলেছে। Restore 2791 ms, drill 28105 ms, stale ও broken boot blocked, queue ও approval অপরিবর্তিত |

[Recorded checks](test-results/local-checks.json)। Worker restart এবং delayed acknowledgment আলাদাভাবে delivery.test.ts-এ পরীক্ষা হয়েছে। Drill-এ worker বন্ধ ছিল। এটি production RTO/RPO প্রমাণ করে না। Full soak, memory growth, large-list browser rendering, upload throughput, rerender count, production monitoring, real model latency ও field INP NOT TESTED।
