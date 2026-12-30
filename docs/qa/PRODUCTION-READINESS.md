# Production readiness

**Software: ready for a server. Launch: not yet.** ২০২৬-১২-২৭। Code, deploy, backup ও monitoring তৈরি এবং এই computer-এ production mode-এ পরীক্ষিত। বাকি কাজগুলো owner-এর account, টাকা বা অনুমোদন ছাড়া হবে না। এই document কোনো release অনুমোদন করে না।

| Gate                                  | অবস্থা               | প্রমাণ বা যা দরকার                                                                                   |
| ------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| Build, type, lint, format, dependency | PASS                | pnpm verify-এর ধাপগুলো, pnpm audit                                                                   |
| Login, role, tenant isolation         | PASS                | identity, access, integration, google, server test                                                  |
| Draft, version, approval, credit      | PASS                | unit, integration ও browser test                                                                    |
| Schedule ও duplicate আটকানো           | PASS                | delivery test                                                                                       |
| WordPress adapter                     | PASS                | আসল WordPress 7.2, disposable container-এ                                                           |
| Production mode চালু হওয়া              | PASS                | [Evidence](../evidence/Production/report.md)                                                        |
| HTTPS, cookie, CSP, HSTS              | PASS                | একই evidence, test certificate দিয়ে                                                                 |
| Backup, restore, rollback             | PASS                | একই evidence, আসল offsite storage ছাড়া                                                              |
| Alert                                 | PASS                | একই evidence, local inbox-এ                                                                         |
| Data deletion                         | PASS                | server test                                                                                         |
| আসল domain, server ও certificate      | OWNER               | [Deployment guide](../deployment.md) ধাপ ১ থেকে ৪                                                   |
| Email provider                        | OWNER               | SMTP account, SPF, DKIM, DMARC                                                                      |
| Customer-এর WordPress-এ live post     | OWNER               | নিজের site জোড়া দিয়ে একটি article                                                                   |
| Facebook Page                         | OWNER, তারপর Meta   | App review                                                                                          |
| Google Search Console                 | OWNER, তারপর Google | App verification                                                                                    |
| Offsite backup, বাইরের uptime monitor | OWNER               | Storage ও monitor account                                                                           |
| Terms ও Privacy                       | OWNER, আইনজীবী      | খসড়া তৈরি, অনুমোদন বাকি                                                                              |
| Card payment                          | OPEN                | [Provider-এর উত্তর](../providers.md#card-payments-for-a-seller-in-bangladesh) দরকার। এখন invoice চলে |
| ১৫ মিনিটের recovery point             | OPEN                | Managed database লাগবে। এখন সর্বোচ্চ এক ঘণ্টা                                                          |
| হাতে screen reader পরীক্ষা             | OPEN                | Automatic axe পরীক্ষা pass                                                                           |

[Integration details](INTEGRATION-STATUS.md) ও [manual guide](MANUAL-TESTING-GUIDE.md)।
