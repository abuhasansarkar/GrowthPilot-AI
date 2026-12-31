# GrowthPilot API: Postman

`GrowthPilot.postman_collection.json` ফাইলটাই Postman-এ import করতে হবে। এতে সব API আছে, আর mobile app-এর API গুলো আলাদা ফোল্ডারে 📱 চিহ্ন দিয়ে সাজানো।

## শুরু করা

1. App চালু রাখুন (`http://127.0.0.1:3100`)। Computer-এ install করা Postman লাগবে; browser-এর Postman এই ঠিকানায় পৌঁছাতে Desktop Agent চায়।
2. Postman → **Import** → `GrowthPilot.postman_collection.json` বাছুন।
3. **1️⃣ শুরু** ফোল্ডারে right-click → **Run folder**। এটা একটা আলাদা test account আর test business বানায়, আর token নিজে বসায়। আপনার আসল বা demo data বদলায় না।
4. এরপর যেকোনো request খুলে **Send** চাপুন। দরকারি ID আর revision script নিজে এনে দেয়।

সব একসাথে পরীক্ষা করতে collection-এ right-click → **Run collection**। প্রায় দুই মিনিট লাগে, কারণ server ১০ সেকেন্ডে তিনবারের বেশি sign in করতে দেয় না। শেষ ফোল্ডারটা test account গুছিয়ে দেয়, তাই এরপর আবার একা একা দেখতে চাইলে আগে 1️⃣ চালান।

## ফোল্ডার ও চিহ্ন

| ফোল্ডার             | চিহ্ন     | Mobile app-এ লাগবে?                         |
| ------------------ | -------- | ------------------------------------------- |
| 1️⃣ শুরু              | মিশ্র     | শুধু প্রস্তুতি                                   |
| 2️⃣ MOBILE APP      | 📱       | **হ্যাঁ, এগুলোই**                              |
| 3️⃣ WEB APP         | চিহ্ন নেই | একই token-এ চলে, তবে ফোনের জন্য হালকা করা নয় |
| 4️⃣ WEBSITE SIGN-IN | 🖥️       | না, cookie দিয়ে চলে                         |
| 5️⃣ SERVER ও PUBLIC | 🔌       | না, অন্য server বা provider ডাকে             |
| 6️⃣ সবার শেষে       | ⚠️       | শুধু account বন্ধ করা (📱)। এগুলো data মুছে ফেলে |

## Mobile app-এর API

| Screen          | API                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| App খোলা        | GET `/v1/app`                                                                                                     |
| Sign in         | POST `/v1/sessions`, POST `/v1/sessions/verify` (2FA), POST `/v1/sessions/browser` (Google)                       |
| Device          | GET `/v1/sessions`, GET `/v1/sessions/current`, PUT `/v1/sessions/current/device`, DELETE `/v1/sessions/:id`      |
| Sign out        | DELETE `/v1/sessions/current`                                                                                     |
| Business বাছা   | GET `/v1/workspaces`                                                                                              |
| Home            | GET `…/home`                                                                                                      |
| Approval        | GET `…/approvals`, GET `…/approvals/:id`, GET `…/reviews/:rid/image?width=640`, POST `…/reviews`                  |
| Calendar        | GET `…/schedule`                                                                                                  |
| কাজ             | GET `…/tasks/open`, POST `…/tasks/status`                                                                         |
| খবর             | GET ও POST `…/notices`                                                                                            |
| Brand           | GET `…/brand`, PATCH `…/facts/:id`                                                                                |
| মাসের আয়        | GET `…/sales/monthly`                                                                                             |
| Workflow        | GET ও POST `…/journeys`, GET ও POST `…/journeys/mine`                                                             |
| Channel connect | POST `/v1/facebook/:wid/start`, `/v1/channels/:wid/:network/start`, `/v1/google-search/:wid/start`, `/v1/connect` |
| Account বন্ধ করা | POST `/v1/account/close`                                                                                          |

`…` মানে `/v1/workspaces/:wid`। App বানানোর পুরো guide: [docs/MOBILE.md](../docs/MOBILE.md)।

## জেনে রাখুন

- **নিজের account দিয়ে দেখতে:** collection-এর **Variables**-এ `ownerEmail` ও `ownerPassword` বসান, তারপর “Sign in → token নেওয়া (owner)” আর “আমার business-এর list” চালান। তখন POST, PUT, PATCH, DELETE সত্যিই ওই account-এর data বদলায়। ⚠️ ফোল্ডারের request গুলো নিজের account-এ থেমে যায়।
- **নিজের ছবি upload:** “নিজের file” লেখা দুইটা request-এ Body → form-data থেকে `sample-photo.png` বা নিজের ছবি বাছুন। না বাছলে 400 আসে।
- **403, 404 বা 409 মানেই bug নয়।** যেখানে provider-এর key বা আসল account লাগে, সেখানে এই উত্তরই ঠিক। কোনটা কেন আসে তা request-এর বর্ণনায় আর Console-এ লেখা আছে।
- **Test account-এর email** local mailbox (`http://127.0.0.1:58025`) থেকে পড়া হয়। তাই 1️⃣ ফোল্ডার শুধু এই computer-এর app-এ চলে, live server-এ নয়।
- Password বা token বসানো collection কাউকে পাঠাবেন না। Postman-এ sign in করা থাকলে collection তাদের cloud-এ sync হতে পারে।
