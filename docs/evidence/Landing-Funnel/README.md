# The home page leads to the free week

2027-01-01, local. Decision: [0054](../../adr/0054-landing-funnel.md). The owner asked for real channel icons, the newest features on the page and a page that turns visitors into customers.

All names, businesses and numbers in the pictures are fictional demo data.

## Before and after

| Before                                                  | Now                                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| A letter on a colored square for each channel           | The real logo, also in the 3D scene and in the app                           |
| The sample plan showed one fixed business               | The visitor types a service and a city, and sees eight post titles from them |
| Requests, reviews and past customers in one question    | An own part with five stations                                               |
| Four pictures of the product, all for agencies          | Eight pictures, for an own business or for clients                           |
| Three price cards, with the same words as on Pricing    | Two plans, the value of one job and what happens after 7 days                |
| Planned work and system status between prices and start | Planned work is closed, system status is on the Status page                  |
| Sign-up started from zero                               | Sign-up repeats the offer and fills in what was typed                        |

## Pictures

| Picture                                                                      | Shows                                                                      |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [First screen](first-screen.webp), [phone](phone.webp)                       | Promise, the button, no card needed, real logos on the islands             |
| [First month](first-month.webp)                                              | Eight titles for a typed business                                          |
| [From request to review](customers.webp)                                     | One request crosses the bay                                                |
| [Look inside](inside.webp), [channels](channels.webp)                        | Real screens with demo data. The channel board and the website systems     |
| [Included](included.webp), [prices](prices.webp)                             | Every tool, two plans, the slider and the free week                        |
| [Last call](last.webp), [sign-up](sign-up.webp), [workspace](workspace.webp) | The typed business in the headline, and in the form of the first workspace |
| [Inside the app](app.webp)                                                   | The same logos in the calendar                                             |

## What was checked

| Scenario                 | Expected and observed locally                                                                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The whole way            | Type a business, follow the button, create an account with the code from the test inbox. The form of the first workspace opens with the same service and city. After saving, the browser tab has forgotten them |
| Nothing typed            | Sign-up and the first page after it behave as before. An invited person sees no trial offer                                                                                                                     |
| Value of one job         | $50 pays for 1 month, $100 for 2, $2,000 for more than 2 years of Solo                                                                                                                                          |
| Logos                    | The shape of each of the 12 logos on the page is the one in `packages/ui/lib/brands.ts`                                                                                                                         |
| Live server, open        | With `APP_ENV=staging` and without customer emails: four stations instead of five, no "Emails to past customers", channel status from the server, no demo workspace on the page or under Status                 |
| Live server, invitations | Every start button says "Request access" and writes to the support address                                                                                                                                      |
| Screen sizes             | 320, 360, 768, 1024, 1440 and 1920 px: nothing is cut off, inputs included. 390 and 1366 px were viewed                                                                                                         |
| Accessibility            | No axe findings on the home page, Status and sign-up                                                                                                                                                            |
| All pages                | 73 pages in three roles and without sign-in, at 1440 and 390 px: 146 views without an error                                                                                                                     |

## Results

| Check                                             | Result                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| Lint, format, strict TypeScript, production build | PASS                                                              |
| Unit                                              | 444 of 444 in 37 files                                            |
| Integration                                       | 259 of 259 in 25 files                                            |
| Browser                                           | 97 of 97, see below. The test for a Redis outage was not run here |
| Dependency audit                                  | No known vulnerability                                            |

In the full browser run 96 tests passed and one new test failed. It looked for the name of the new workspace in a closed list, where no browser shows it. The product was right. The test now reads the chosen workspace and its saved service and city. After that, and after a change of the logo colors in the 3D scene, all 18 tests of the home page passed on the last build.

GitHub's run of commit 0c5e086 then failed in one of its three browser parts. The likely test, found again with a Linux browser, is the one for script nonces in tests/site.spec.ts: the scripts of the 3D scene had none. GitHub shows the name of a failed test only after a sign-in, so the name was not read there. The cause is fixed and described in [the defect log](../../bugs.md). After the fix the sharper test passed 20 of 20 times in Linux and 10 of 10 on Windows. Of all 97 tests 94 passed with the Linux browser. The other three read a downloaded file, which a browser in a container does not hand over, and passed with the local browser. GitHub then passed all five checks for commit 082913f.

The checks ran in a private copy with its own database. Ten browser tests accept only port 3000, which another project was using, so that one address was changed in the copy.

## Not checked

- A real phone or tablet, Safari and Firefox. All checks used Chrome on Windows.
- The Redis outage test. It stops Redis through Docker, and that Redis belongs to the running preview. It now opens the Status page.
- Whether the page brings more sign-ups. That needs real visitors, and the page does not count them yet.
- Written permission of the companies whose logos are shown. Their [rules](../../providers.md#logos-of-channels-and-website-systems) are linked and should be read before a public launch.

Undo: revert the commit. No data is involved.
