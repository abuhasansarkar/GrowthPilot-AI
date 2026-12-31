# 0042 • API for a phone app

The owner plans a React Native app with Expo. The website and the app share one API. There is no second backend and no separate set of mobile routes, so roles, tenant isolation, approvals and audit records cannot drift apart. A few read routes return less for a small screen.

**Sign-in.** `POST /v1/sessions` uses the sign-in of the website with its limits and its second step. It returns the same signed session as a token. The app sends it as `Authorization: Bearer`. A request with a token skips the cookie, and a wrong token never falls back to one. A request that carries a cookie still needs the right Origin. Better Auth has a bearer plugin. It was not used, because it accepts unsigned tokens by default and adds a header to every sign-in answer of the website.

**People who use Google.** They have no password. The app opens the website, the person signs in and agrees there, and a link brings a code back. The code works once, for two minutes, and only with a secret that never left the app. Another app that catches the link cannot use it. A sign-out or password reset on the website ends the link. Google sees only the website, so no new client is needed there.

**Devices.** Each app session has one row in `app_devices` with name, platform, version and push address. The row goes with the session. A push address belongs to one session only, so a phone that changes hands stops receiving messages for the person before.

**Repeats.** [Decision 0043](0043-branches-and-retries.md) limits replay to eligible routes, the same session and an unchanged seat. Redis retains an encrypted answer for up to 24 hours. A request that needs the record returns 503 if Redis is unavailable. Revision checks still protect concurrent edits.

**Errors.** Every refusal has `code`, `retryable`, `message` and `statusCode`. A program reads the code. The message is for people and may change.

**Provider sign-ins.** A network sends the person back to the server in a browser that has no session. The answer waits under a ticket for five minutes. Only the session that started the sign-in can collect it. No provider needs a new address.

**Notifications.** The existing notice queue got a second kind of job. Expo passes messages to Apple and Google. A message names the kind of news and three identifiers, never a client, title or text. Quiet hours apply. Older news than a day does not ring. `PUSH_LIVE` with a key opens it.

**Old apps.** The client accepts unknown fields and states, because an installed app is older than the server. `GET /v1/app` names the oldest version that still works.

**Checked documents.** An app depends on the written answers. `CONTRACT_LOG` makes a local server compare every answer with its response contract. The browser tests run with it, and GitHub Actions fails on a difference. The check never runs in production and stores names of fields only, no values.

Rejected: GraphQL and tRPC, because the website, the exports and the documents already use the same Zod contracts. A long-lived refresh token, because the session renews itself and can be ended from the website.

Migration `0038_app_devices` adds one table, two functions, one column and one kind of job.
