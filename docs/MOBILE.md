# Phone app guide

For the person who builds the GrowthPilot app with React Native and Expo. The API and a client for it are ready in this repository. The app itself does not exist yet.

**What was checked.** The client ran in Node against the real local server: sign-in with a code, work on tasks, approvals, sign-out from the website. It has not run inside an Expo app or on a phone, and no real notification was sent. Expo names were read in the SDK 58 documentation on 2026-12-31.

## What the app can do today

| Screen             | Function of the client                           | Route                                                      |
| ------------------ | ------------------------------------------------ | ---------------------------------------------------------- |
| Start              | `info`, `signedIn`, `updateDevice`               | GET /v1/app, PUT /v1/sessions/current/device               |
| Sign in            | `signIn`, `verify`, `signInWithBrowser`          | POST /v1/sessions, /verify, /browser                       |
| Choose a workspace | `workspaces`                                     | GET /v1/workspaces                                         |
| New workspace      | `allowance`                                      | GET /v1/account/allowance                                  |
| Brand              | `brand`, `reviseFact`                            | GET .../brand, PATCH .../facts/:id                         |
| Monthly revenue    | `monthlySales`                                   | GET .../sales/monthly with month and segment               |
| Workflow builder   | `workflows`, `previewWorkflow`, `changeWorkflow` | GET and POST .../journeys                                  |
| Team assignments   | `workflowTasks`, `finishWorkflowTask`            | GET and POST .../journeys/mine                             |
| Home               | `home`                                           | GET /v1/workspaces/:wid/home                               |
| Approvals          | `approvals`, `approval`, `picture`, `decide`     | GET .../approvals, GET .../approvals/:id, POST .../reviews |
| Calendar           | `schedule`                                       | GET .../schedule                                           |
| Tasks              | `openTasks`, `updateTask`                        | GET .../tasks/open, POST .../tasks/status                  |
| News               | `notices`, `readNotices`                         | GET and POST .../notices                                   |
| Devices            | `devices`, `endDevice`, `signOut`                | GET and DELETE /v1/sessions                                |
| Connect a channel  | `connect`                                        | POST .../start, POST /v1/connect                           |
| Everything else    | `client.json`, `client.download`                 | Every other route in [the API guide](api.md)               |

Use a bearer token on signed-in app routes. Browser handoff starts on the website. Webhooks and public links have separate verification. For routes without a helper, use the path and response schema from `packages/contracts`. Run `pnpm api:export` against the local API to create `.local/growthpilot.openapi.json` and `.local/api-index.md`. To try the routes by hand, import the [Postman collection](../postman/README.md). The routes for the phone have their own folder there.

## Setup

1. Create the app in `apps/mobile` with `npx create-expo-app`. Expo supports pnpm workspaces and configures Metro for them.
2. Install the native parts with `npx expo install expo-secure-store expo-web-browser expo-crypto expo-notifications expo-constants expo-device`.
3. Set `"scheme": "growthpilot"` in app.json. It has to equal `APP_SCHEME` on the server.
4. Run `npx expo-doctor`. This repository installs packages in one shared folder, so the React version of the website and the one Expo needs must not get mixed. If it reports two versions, set `nodeLinker: isolated` for the app or move the app to its own repository and copy `packages/mobile` and `packages/contracts`.

`packages/mobile` and the contracts it uses import only zod. They contain no server code, no key and no Node module, and tests/mobile.test.ts keeps it that way.

```ts
// apps/mobile/api.ts
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { mobileApi } from "../../packages/mobile/client";

export const api = mobileApi({
  origin: process.env.EXPO_PUBLIC_API_URL!, // https://app.example.com
  local: __DEV__, // allows http on this computer
  store: SecureStore,
  device: {
    name: (Device.deviceName ?? Device.modelName ?? "Phone").slice(0, 60),
    platform: Platform.OS === "ios" ? "ios" : "android",
    version: Constants.expoConfig?.version ?? "1.0.0",
  },
  signedOut: () => router.replace("/sign-in"),
});
```

The address is the one of the website, never the API port. A variable that starts with EXPO_PUBLIC_ is readable by everybody who has the app, so no key belongs there.

**The local server.** It listens on 127.0.0.1 only. The iOS simulator reaches it as `http://127.0.0.1:3100`. For an Android emulator or a phone on a cable run `adb reverse tcp:3100 tcp:3100` and use the same address. A phone without a cable needs a test server with HTTPS.

## Sign in

```ts
const { user, challenge } = await api.signIn(email, password);
if (challenge) await api.verify(challenge, code); // authenticator code
// A recovery code: api.verify(challenge, code, "backup")
```

The client keeps the token in SecureStore and never hands it to a screen. A session ends after seven days without use and moves on by itself while the app is used. The owner sees each phone under Settings on the website and can sign it out there. A password reset signs out every phone.

A person who uses Google has no password here. The app opens the website, the person signs in there and taps "Open the app":

```ts
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";

const result = await api.signInWithBrowser(
  (url, back) => WebBrowser.openAuthSessionAsync(url, back),
  {
    random: () => Crypto.randomUUID() + Crypto.randomUUID(),
    sha256: (text) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text, {
        encoding: Crypto.CryptoEncoding.BASE64,
      }),
  },
);
if (!result) return; // the person closed the window
```

The link back holds a code that works once, for two minutes and only together with the secret that stayed in the app.

## Notifications

Ask for permission at a moment when the person sees the use, for example after the first approval. Then send the address of the phone at every start, or null when notifications are off.

```ts
import * as Notifications from "expo-notifications";

if (Platform.OS === "android")
  await Notifications.setNotificationChannelAsync("default", {
    name: "Updates",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
const { granted } = await Notifications.requestPermissionsAsync();
const push = granted
  ? (await Notifications.getExpoPushTokenAsync({ projectId })).data
  : null;
await api.updateDevice(push);
```

A message says only what kind of news waits, for example "Changes requested". It names no client and no text, because a lock screen is public. Its data holds `workspace`, `kind` and `review`. Open `approval(workspace, review)` when `review` is set and the list of notices otherwise. The kinds `plan_ending`, `plan_payment` and `plan_ended` are about the plan and go to the owner only. Show their text and sell nothing in the app, see [the store rules](OWNER-CHECKLIST.md). The quiet hours of the person apply. Notifications need a development build, because Expo Go does not receive them on Android.

The server sends nothing until `PUSH_LIVE=true` and `EXPO_ACCESS_TOKEN` are set.

## Pictures

`<Image source={await api.picture(item.image, 640)} />`. The widths are 320, 640 and 1080. The answer is a JPEG, much smaller than the original. The picture needs the token, so the source holds a header.

## Connect a channel

```ts
const done = await api.connect(["channels", wid, "threads"], (url, back) =>
  WebBrowser.openAuthSessionAsync(url, back),
);
// null: closed by the person. done.notice: why it did not work.
```

The network opens in the browser of the phone, never inside the app, and its password never touches the app. Facebook is `["facebook", wid]` and Search Console is `["google-search", wid]`.

## Parts that a server may not offer

`info()` can hold `features` with `followups`, `crm`, `reports`, `inbox` and `pilot`. Hide the pages that are false, because their routes answer 404. An older server sends no list and offers every part. See [decision 0047](adr/0055-live-follow-ups.md).

## Editing with a phone

Use `api.brand(wid)` to read the latest facts. Pass the fact ID, current revision and action to `api.reviseFact(wid, id, revision, { action: "approve" })`. The client quotes the revision for If-Match. On HTTP 412 reload the fact and ask for review again.

Use `monthlySales(wid, "2026-12", "B2C")` or the B2B segment. Sales and refunds are in USD cents. Keep a month without activity distinct from recorded zero net sales. The owner can run a preview before saving a workflow. Editors can use `workflowTasks` without receiving the full CRM.

## Weak connections

- The client retries eligible writes up to twice by default. It keeps the same key and cancels the retry if the token changed. A late 401 from the previous session leaves the current session alone.
- Session endpoints, public receivers, browser handoff and image rendering require explicit handling. A server error after a write may leave an uncertain result. Reload before starting a new action.
- A successful response may be reused for up to 24 hours in the same session with the same seat and role. On `already_done`, refresh the data. Always use a new key for a different upload.
- Keep one key for one tap if the person can press "Try again": create it with `newKey()` and pass it as `key`.
- Every change names the version it saw. A `conflict` means that somebody else was faster. Load the item again and show it before the next try.
- Show the last loaded list while offline. Do not store decisions for later, because the text may have changed.
- Send a typed comment with the decision: `decide(workspace, { id, version, action: "changes_requested", text })`, and the same with `reject`. It then stands among the comments. Keep Approve off while a comment is typed, because an approval takes no text.

## Errors

Every refusal has the same shape and becomes an `ApiFailure`.

| `code`                                          | Status | What the app does                                              |
| ----------------------------------------------- | ------ | -------------------------------------------------------------- |
| sign_in_required                                | 401    | The client forgets the token and calls `signedOut`             |
| mfa_required                                    | 403    | Asks to set up the authenticator on the website                |
| plan_ended                                      | 403    | Shows a read-only notice                                       |
| plan_needed                                     | 403    | The account needs a paid plan first. Shows the message         |
| forbidden                                       | 403    | Hides the action. The role may have changed                    |
| not_found                                       | 404    | Returns to the list                                            |
| conflict                                        | 409    | Loads the item again                                           |
| in_progress, already_done, idempotency_mismatch | 409    | Waits, loads again, or creates a new key                       |
| invalid_fields                                  | 400    | Marks the fields in `fields`                                   |
| rate_limited                                    | 429    | Waits `retryAfterSeconds`. The client does not repeat it alone |
| unavailable                                     | 503    | Offers "Try again"                                             |
| server_error                                    | 500    | Shows `reason` and `trace` for support                         |

A sign-in can answer with other codes, such as `invalid_email_or_password` or `email_not_verified`. Without an answer `kind` is `network`, `timeout` or `cancelled`. `reason` is text for a person and may change, so compare `code` only.

## Old versions of the app

An installed app stays in use for months. For that reason:

- The client accepts unknown fields and unknown states. Give every list of states a default case.
- On the server never remove a field or change its type in a route that the app uses. Add a new field instead.
- Compare the installed version with `info().minimum` at every start, and ask for an update below it.

## Links into the app

With `IOS_APP_ID`, `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256` the website serves the two files under `/.well-known` that let iOS and Android open `/workspace/...` links in the app. Without them it answers 404. Both need HTTPS and a real domain.

## Before the stores

Read the rules again before sending the app in. These points were found on 2026-12-30 in the Apple guidelines of 2026-10-16.

- **Delete the account in the app.** `POST /v1/account/close` exists and needs a screen.
- **Payment.** Do not sell a plan or link to the checkout in the iOS app before checking rule 3.1. An app that only serves customers of the website is treated differently from one that sells.
- **Sign in with Apple.** An app that offers Google sign-in also has to offer an equal service that shares less data (rule 4.8). It is not built. The first version can offer email and password only.
- **Privacy form.** Name the email address, the content that customers write and the push address. The app needs no advertising ID.

## Not built

Native Google or Apple sign-in, a payment screen, offline changes, files from the camera, and the app itself.
