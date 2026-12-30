# 0038 • Website platforms

An approved article can go to WordPress, Shopify, Webflow, Ghost or Wix. The order follows [market share and access](../providers.md#website-platforms). Squarespace has no public interface for blog posts, so its articles are exported.

**One channel.** The plan channel stays `WordPress` in stored data and reads "Website" on every screen. Renaming it would change every stored plan, review hash and report. The approved destination records the platform, so a changed platform needs a new approval.

**One flow.** `packages/providers/cms/base.ts` owns the order for the four new platforms: refuse an existing slug, create a draft, read it back, compare it with the approved text, publish the same draft, read it again. A platform file only reads, creates and publishes. WordPress keeps its own tested flow behind the same two functions, `deliver` and `inspect`.

**Comparison.** Platforms rewrite markup. `outline` reduces both sides to headings, text and link targets and compares those. A changed word or link stops the publication. A changed class or wrapper does not.

**Results.** A refusal before the write pauses the item. A lost answer after the write is uncertain and stops the workspace, as in [decision 0024](0024-publishing-recovery.md). Nothing is sent twice.

**Visibility.** A platform can report a publication before the page opens, for example behind a store password. The receipt then says so, and a social post that links to the article waits until the page opens.

**Logins.** Stored encrypted with `TOKEN_KEY`, bound to workspace and site. The website must be verified in Brand Hub first. Requests go to fixed hosts. The Ghost address comes from the customer, so its connection is pinned to a checked public IP. Shopify, Webflow and Wix fetch the image from a sealed address, see [decision 0039](0039-live-channels.md).

**Not done.** No editing or deleting of published articles, no Elementor or theme changes, no import of existing posts. No platform was tested with a real account.
