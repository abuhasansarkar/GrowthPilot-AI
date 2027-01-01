# Landing page • local evidence

Date: 2027-01-01. Path: open `/` → approve the sample post → scroll through the four steps → channels → screens → prices → Create your workspace. [Decision](../../adr/0047-landing-page.md) · No migration · No new setting · New packages: three, @fontsource-variable/archivo

## Research

Home pages viewed on 2027-01-01, as layout references only. No code, text, picture or logo was copied.

| Page                                                                                | What it opens with                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Buffer, Klaviyo, Metricool, Planable, SocialPilot, GetMarketing.team, Jasper, Later | A short promise, one main button and a picture of the product or a person. Buffer shows its user count and a row of customer logos, Klaviyo also names its number of customers |
| Sprout Social, ContentStudio                                                        | Seen in part. A discount window covered ContentStudio                                                                                                                          |
| Attio, Linear                                                                       | Well-made software pages outside marketing. Linear shows the real product directly under the headline                                                                          |
| GoHighLevel                                                                         | Not seen. A security check blocked the visit                                                                                                                                   |

What followed from it:

- Logos and user counts carry most of these pages. GrowthPilot has none to show, and inventing them is not allowed.
- In the pictures taken, no first screen lets a visitor try the idea of the product. Here the visitor approves a post and watches it leave.
- Two of the closest references use the same typeface as the GrowthPilot app. The headings therefore have their own, a wide Archivo.

Guides read for the order of the page: [SaaSFrame trends](https://www.saasframe.io/md/blog/10-saas-landing-page-trends-for-2026-with-real-examples), [SaaSFrame numbers from 288 products](https://www.saasframe.io/md/blog/saas-landing-page-statistics), [Userpilot](https://userpilot.com/blog/saas-landing-pages/), [Veza Digital](https://www.vezadigital.com/post/best-saas-landing-page-examples) and [SaaSHero](https://www.saashero.net/content/effective-saas-landing-page-structure/). Most are blogs of agencies and vendors, so they gave direction, not proof.

## Pictures

| Picture                                                       | Shows                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| [First screen](first-screen.webp), [approved](approved.webp)  | The plane waits, then leaves. The light turns green                |
| [Plan](plan-step.webp), [approve](approve-step.webp)          | Eight planes for four weeks. A text field that loses its approval  |
| [Schedule](schedule-step.webp), [measure](measure-step.webp)  | Planes leave one after the other. Sample results, named as such    |
| [Record](record.webp), [screens](screens.webp)                | Versions on the post itself. Real screens with demo data           |
| [Limits and prices](limits-and-prices.webp), [end](last.webp) | What the product refuses to do, and the last call to start         |
| [Channels on a live server](channels-live.webp)               | Status from the server, here with only Facebook and a website open |
| [Phone](phone.webp), [without 3D](without-3d.webp)            | 390 px wide. The still picture in a browser without WebGL          |

## What was checked

| Scenario               | Expected and observed locally                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approve a sample       | The plane leaves, the status is spoken to screen readers, and the focus moves to the next button. Possible with the keyboard alone                                                       |
| Ask for changes        | The sheet opens and is folded again. The old version can no longer go out                                                                                                                |
| Change one word        | The approval is gone. The earlier text brings it back. An empty text cannot be approved                                                                                                  |
| Pause all              | No plane leaves until Resume                                                                                                                                                             |
| Screen sizes           | 320, 360, 768, 1024, 1440 and 1920 px: nothing is cut off. 390 and 1366 px were viewed                                                                                                   |
| Less motion            | The scene stands still and changes with each step                                                                                                                                        |
| No WebGL               | The still picture stays, three.js is not loaded, every button works                                                                                                                      |
| Live server            | With `APP_ENV=staging` and invited sign-up: Request access, real channel status, no demo panel, no accessibility finding                                                                 |
| Accessibility          | No axe findings at 360, 768 and 1440 px                                                                                                                                                  |
| Content policy         | No blocked script, style or picture. Nothing is loaded from another server                                                                                                               |
| Speed on this computer | Headline after 0.7 s, scene after 1.7 s, 60 frames a second, layout shift 0.01                                                                                                           |
| Slow phone, simulated  | 390 px, processor four times slower, 9 Mbit/s: headline after 1.3 s, scene after 4.1 s, layout shift 0.02. The graphics card was the one of this computer, so a real phone can be slower |
| Size                   | 403 KB of scripts with three.js, 130 KB of fonts and a first picture of 35 to 67 KB, all compressed                                                                                      |

Defects found and fixed on the way: with less motion the label "Held" stood on the lighthouse instead of the plane, at 320 px the start button was cut off, and after Approve the keyboard focus was lost. Each has a test now.

## Results on the final code

| Check                                             | Result                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Lint, format, strict TypeScript, production build | PASS                                                                                                         |
| Unit                                              | 273 of 273 in 28 files                                                                                       |
| Integration                                       | 180 of 181. The failed one is described below                                                                |
| Browser                                           | 84 of 84, and the page tests once more on the last build. The test for a Redis outage was not run, see below |
| Dependency audit                                  | No known vulnerability                                                                                       |

The checks ran in a private copy with its own database, so the local preview of the owner was not touched. Ten browser tests accept only port 3000, which another project was using. They ran on port 3300 with that one address changed in the copy.

**The failed integration test** is "lists two agencies apart in the portfolio" in tests/office.test.ts. It imports an ad cost for yesterday and one for today and expects both in this month. On the first day of a month yesterday belongs to the month before, so the sum is smaller. This change does not touch that code. The test is left as it is and needs a fixed date.

## Not checked

- A real phone or tablet, Safari and Firefox. All checks used Chrome on Windows.
- The Redis outage test. It restarts Redis through Docker, and that Redis belongs to the running preview.
- Whether the page brings more sign-ups. That needs real visitors.

Undo: revert the commit and run `pnpm install`. No data is involved.
