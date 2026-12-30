# Production plan

২০২৬-১২-২৭। Target: handbook-এর "Sellable v1" (P11 ও P12) এবং §৮-এর production gate।

## কী পাওয়া গেছে

Local-এ product চলে, কিন্তু production mode বলে কিছু নেই। `APP_ENV=production` দিলে API চালুই হয় না, কারণ mail, identity আর publishing local-এ বাঁধা।

| #   | কোথায়            | সমস্যা                                                                                    | সমাধান                                                                                             |
| --- | ---------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | Configuration    | Production-এর setting যাচাই হয় না                                                        | কঠোর যাচাই, `setup.sh` ও `prod:check`                                                              |
| 2   | Mail             | শুধু local inbox-এ যায়                                                                     | যেকোনো provider-এর SMTP                                                                            |
| 3   | Sign-in          | Local ছাড়া বন্ধ। Proxy-র পেছনে সব visitor-এর IP এক হয়, তাই একজনের ভুলে সবার sign-in আটকাবে | Proxy থেকে আসল IP, আমন্ত্রণ ছাড়া signup বন্ধ রাখার সুযোগ                                               |
| 4   | WordPress        | একটি staging site ছাড়া কোথাও post করা যায় না, schedule-ও হয় না                           | প্রতি workspace নিজের verified site জোড়া দেবে। Password encrypted থাকবে, calendar নিজে publish করবে |
| 5   | Facebook, Google | শুধু একটি test workspace-এ চলে                                                             | Provider অনুমোদন দিলে একটি setting-এ সবার জন্য চালু                                                   |
| 6   | Encryption key   | Key বদলালে পুরোনো token পড়া যায় না                                                        | পুরোনো ও নতুন key একসাথে, এবং rotate command                                                         |
| 7   | Billing          | শুধু simulation                                                                            | Invoice-এ বিক্রি: টাকা পেলে operator command দিয়ে plan চালু                                          |
| 8   | Data deletion    | অনুরোধ লেখা হয়, মোছা হয় না                                                                | ৭ দিন পর সত্যিকারের মোছা, মাঝে ফেরানো যায়। Account মোছার সুযোগ                                       |
| 9   | Monitoring       | হাতে command চালাতে হয়, alert আসে না                                                     | প্রতি মিনিটে পরীক্ষা, সমস্যায় email বা webhook                                                        |
| 10  | Error            | 500 হলে খুঁজে বের করার সূত্র নেই                                                             | প্রতিটির একটি trace ID ও log                                                                        |
| 11  | Browser security | CSP script আটকায় না, HSTS নেই                                                            | Nonce-সহ কঠোর CSP ও HSTS                                                                           |
| 12  | Deploy           | Docker image, HTTPS, backup কিছুই নেই                                                     | Image, compose file, Caddy, encrypted backup, restore script, CI                                   |
| 13  | Public page      | লেখাগুলো "local preview"-এর                                                               | Production-এর আলাদা লেখা, privacy ও terms-এর খসড়া                                                  |

## যা এতে নেই, এবং কেন

- **Card payment:** বাংলাদেশি business-কে কোন merchant provider payout দেবে তা official ভাবে নিশ্চিত হওয়া যায়নি। Handbook-ও বলেছে আগে onboarding যাচাই, তারপর বাছাই। Provider account অনুমোদন পেলে adapter হবে।
- **Instagram, LinkedIn, Google Business, Threads, Pinterest:** Production-এ caption ও ছবি export করা যাবে, সরাসরি post নয়। প্রতিটির জন্য আলাদা app review লাগে।
- **P14 থেকে P20:** Handbook অনুযায়ী প্রতিটি আলাদা phase, নিজস্ব পরীক্ষাসহ।
- **S3, OpenTelemetry, Sentry, Idempotency-Key, পুরো app-এর translation key:** v1 বিক্রির জন্য আবশ্যক নয়। কারণ [ADR 0022](../adr/0022-production.md)-এ।

## ফল

১ থেকে ১৩ সব তৈরি, ২০২৬-১২-২৭। Unit 122, integration 59 ও browser 39, সব pass। Production mode এই computer-এ HTTPS-সহ চালিয়ে deploy, update, alert, backup, restore ও rollback পরীক্ষা হয়েছে, তারপর সরানো হয়েছে। [Evidence](../evidence/Production/report.md)। যা আসল account ছাড়া পরীক্ষা করা যায় না তার তালিকা [readiness table](PRODUCTION-READINESS.md)-এ, আর করার নিয়ম [deployment guide](../deployment.md)-এ।
