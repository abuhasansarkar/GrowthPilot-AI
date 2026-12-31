# API for the phone app • local evidence

Date: 2026-12-31. Click path: sign in → Settings → Devices. [Phone app guide](../../MOBILE.md) · [Decision](../../adr/0042-phone-app.md) · [API guide](../../api.md#phone-app) · Migration `0038_app_devices`

**The app itself does not exist yet.** The client of the app ran in Node against the real local server. No phone, no Expo account and no provider was used. The live gate stays closed.

For the subsequent database upgrade, sandbox billing response, extended phone tests and all 138 JSON operations, see the [release review](../Release-Review/README.md). The figures below describe the earlier run.

## What was checked

| Scenario           | Expected and observed locally                                                                                                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Response documents | All 146 operations document their successful answer. 4,773 real answers of 136 operations matched. Of the other ten, eight return a file or a redirect. `GET /health` is compared in tests/integration.test.ts. The message route of the local payment simulator was not compared |
| Sign-in            | Email and password, authenticator code and recovery code each gave a token. A wrong token answered 401 and never used a cookie that came with it                                                                                                                                  |
| Sign-in by website | A person continued from the website into the app. A second use, a wrong secret, a call from another website and a sign-out before the use were refused                                                                                                                            |
| Devices            | [Settings](devices-1440.png) named two phones and the browser. Signing out a phone there ended its access at the next request                                                                                                                                                     |
| Roles and tenants  | A reviewer saw only the approvals sent to them, and no tasks, leads or problems of the business. Another customer got 404                                                                                                                                                         |
| Weak connection    | The same key and body created one workspace and gave the first answer again. Two requests at the same moment created one workspace. A changed body and a key that is too short were refused. Redis held no readable text                                                          |
| Errors             | Each refusal had a code. After too many sign-ins the answer named the real waiting time of at most ten seconds, before it was always 60                                                                                                                                           |
| Pictures           | Width 320 gave a JPEG of 320 pixels instead of the original PNG. A width that is not offered was refused, and so was a request without a token                                                                                                                                    |
| Provider sign-in   | The answer of a network waited under a ticket. Only the session that started it could collect it, once                                                                                                                                                                            |
| Notifications      | Recorded answers only: quiet hours, an outage, a phone without the app and a closed switch. The message named no client and no title                                                                                                                                              |
| Old apps           | The client accepted a new field and a new state and refused an answer without a needed field                                                                                                                                                                                      |
| Screens            | [Devices at 360 px](devices-360.png) and [the page that opens the app](open-app-360.png), both without sideways scrolling. The second one passed an accessibility scan, the first is part of the scan of Settings                                                                 |

## Results on the final code

| Check                                                        | Result                                                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Lint, format, strict TypeScript                              | PASS                                                                                                      |
| Unit tests                                                   | PASS, 243 in 25 files                                                                                     |
| Integration tests                                            | PASS, 135 in 13 files                                                                                     |
| Browser tests on Windows                                     | PASS, 63 in 39 files                                                                                      |
| Browser tests on Linux, in the three parts of GitHub Actions | 62 of 63. The test that stops Redis needs Docker, which this container did not have. It passed on Windows |
| Document check                                               | PASS, no difference in 4,773 answers                                                                      |
| Production build and image                                   | PASS. The image refuses to start without settings                                                         |
| Migration replay through 0038                                | PASS, 29 tenant tables and the phones checked for isolation                                               |
| Backup and restore                                           | PASS, 84 tables matched in a test database                                                                |
| Large workspace and its deletion                             | PASS, slowest owner screen 0.65 s, no row left in 76 tables                                               |
| Short load test on Linux                                     | PASS, 200 reads without an error, 95 percent within 108 ms                                                |
| Dependency audit and secret scan                             | PASS, no known vulnerability and no leak                                                                  |
| Production compose file and deployment script                | PASS with stubbed commands. Nothing was deployed                                                          |

After both browser runs the server learned to refuse a sign-in link when the person had signed out meanwhile. The phone test in the browser and all unit and integration tests ran again after that, the other browser tests did not. One browser test had met the sign-in limit on Windows, because two test browsers share one address. The test helper now waits as the server asks, and the test passed.

## Rollback

See [the database guide](../../database.md#migration-0038_app_devices). The migration adds one table, two functions and one column. An older build was not started on the new schema.

## Not checked

- The client inside a real Expo app, the secure store of a phone and a link that opens an installed app.
- A real notification through Expo, Apple or Google.
- Universal links, because they need HTTPS, a domain and the IDs of the app.
- A real Google account in the browser sign-in. The tests simulated Google.
- GitHub Actions had not run on this version when this page was written.
