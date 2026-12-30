# 0019 - Live drafts on WordPress staging

The owner limited the current work to local verification and fixes on 2026-12-26. Keep external drafts and publishing disabled. A future staging test needs separate authorization.

One setting used to allow both. WP_STAGING_WRITES now allows drafts only. Publishing from the app also needs WP_STAGING_PUBLISH, which is off. The owner reviews and publishes the draft in WordPress.

The adapter had only been tested with simulated answers. pnpm wordpress:check now runs it against the official WordPress image in temporary containers. The first run found that a title or excerpt with an ampersand made the app reject a correct draft. The check uses plain HTTP on this computer, so it does not cover HTTPS, public addresses or the plugins of a real host.

Credentials are still not stored. The owner enters them for each session, so live articles cannot be scheduled.

A draft without a known result can be cleared only after the owner has looked in WordPress. The app does not search for or delete posts itself.
