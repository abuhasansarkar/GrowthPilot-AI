# 0047 • A landing page with a 3D harbor

The owner asked for a landing page of the highest professional level, with 2D and 3D animation, after a look at competitors. This replaces the plain home page of [decision 0020](0020-interface.md). The signed-in app looks the same as before.

**What competitors do.** The home pages of ten marketing tools and two other software companies were viewed on 2027-01-01. Most open with a promise, customer logos, user counts and a flat picture of the product. GrowthPilot has no customers it may name, so the page does not copy that. It opens with the thing the others only mention: nothing leaves before the right person approves that exact version. The list is in the [evidence](../evidence/Landing/README.md#research).

**One picture for the whole product.** Posts are paper planes on a pier, channels are islands and quote requests are paper boats. The lighthouse shows the decision: amber or coral while a post waits, green once it is approved. A visitor approves a sample post on the first screen and the plane takes off. The page then follows the real order of the work: plan, approve, schedule, measure. The time of day moves from before dawn to morning.

**Order of the page.** Promise, trial and sample post. The four steps. The problem it solves. Channels. Real screens. Limits of the product. Prices. Questions. Planned work. Last call to start. The start button stays in the header.

**Only what is true.** Sample posts, sample results and demo data are named as such. There are no customer logos, quotes, ratings or promised results. The status of each channel comes from the server. Real customer results get a place as soon as a customer allows it.

**three.js, loaded late.** The scene is built from simple shapes in code, without model or texture files. The text, buttons and a still picture of the harbor arrive first. three.js follows afterwards, and only on the home page. It comes from our own server, so the strict content policy is unchanged.

**Nobody needs the 3D.** The canvas is decoration. All text and every button is normal HTML. With "reduce motion" the scene stands still and changes only with the scroll position. With data saving, or without WebGL, the still picture stays. On a slow device the scene lowers its own quality. It stops drawing while it is out of view.

**Archivo for headings.** The wide cut of Archivo is used for headings on the home page only. Figtree stays the typeface of the app.

## Consequences

- New packages: `three`, `@types/three` and `@fontsource-variable/archivo`.
- The code is in `apps/web/app/landing`. All text is in `en.ts`.
- `harbor-wide.webp` and `harbor-tall.webp` are pictures of the first scene. Make new ones when its camera, colors or objects change.
- `public/screens` holds real screens with demo data. Make new ones when those screens change clearly.
