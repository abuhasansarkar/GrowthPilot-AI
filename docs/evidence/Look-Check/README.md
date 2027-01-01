# Look and wording check • local evidence

Date: 2027-01-01. The owner asked for a check of the whole product, the newest features and the demo data. No migration, no new package and no new setting.

## How it was checked

- Every page was opened in a real browser: 33 workspace pages as owner, editor and client, and 13 public pages.
- Widths 1440, 1024, 768 and 390 px for the owner, 1440 and 390 px for the other two roles and the public pages.
- A script looked on each page for errors, failed requests, sideways scrolling, cut text, broken pictures, double names and accessibility findings. Another one looked for dates and words in machine form. The screenshots were read by eye.
- First on the preview with its old data, then on a private copy with a fresh `pnpm demo:data`.

## What was found

No crash, no failed request of an allowed page, no sideways scrolling. About twenty small defects, all fixed. [The full list](../../bugs.md#look-and-wording-check-2027-01-01).

| Before and after                           | What changed                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| [Menu](menu-before-after.webp)             | Billing, Settings and Sign out stay in sight, and the open page is visible                  |
| [Automation](automation-before-after.webp) | No empty half in the middle of the page                                                     |
| [Settings](settings.webp)                  | The activity log uses the wide column. Long device lists are folded                         |
| [Quote requests](demo-quote-requests.webp) | The demo data now fills the newest pages. All names, numbers and pictures in it are made up |

## Results on the final code

| Check                                             | Result                                      |
| ------------------------------------------------- | ------------------------------------------- |
| Lint, format, strict TypeScript, production build | PASS                                        |
| Unit                                              | 428 of 428 in 35 files                      |
| Integration                                       | 253 of 253 in 24 files                      |
| Browser                                           | 89 of 89 in 48 files                        |
| API answers                                       | 3,930 real answers matched the API document |
| Migration, deploy rehearsal, dependency audit     | PASS                                        |

Two browser tests failed first and were corrected. One expected the old form of a time, "13:30" and not "1:30 PM". The other one compares the place of a text box before and after a save. A longer sample text now wrapped at the last word, so the box grew by one line while typing. A measurement showed that saving itself does not move it. The words now stand on a line of their own, and the comparison is the same.

One run of the integration tests failed because too many test servers shared one database. With less at the same time all of them passed.

## Limits

- Chrome only. Safari, Firefox and a real phone were not used.
- The first picture of each pair comes from older demo data, so its numbers differ.
- The test that stops Redis was not run, because the preview uses the same Redis.
