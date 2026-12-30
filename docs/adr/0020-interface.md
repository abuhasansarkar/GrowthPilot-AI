# 0020 - One workspace shell and one style system

On 2026-12-26 the owner asked for a cleaner interface that is easier to use, guided by GetMarketing.team and Buffer. Both are references for layout only. No code, text, image or logo was copied.

## Decision

- Every workspace page shares one shell: a fixed sidebar on a wide screen and a menu on a phone. Links follow the role. The API still decides access.
- Home shows what needs a decision. Team access and account security have their own Settings page.
- Content Studio has a list of campaigns, so the menu can link to it.
- Approvals shows only the connection of the selected channel. The other connections are under Channels. One component serves the five local simulators.
- Calendar details open beside the grid, or as a sheet at the bottom below 1200 px.
- Styles live in globals.css (tokens and base controls) and app.css (shared components). Seven page stylesheets were removed.
- Dates use one helper in packages/ui/lib/when.ts. The exact UTC time stays visible where a delivery depends on it.
- Figtree is served from the app through a pinned package. The browser does not contact a font host.

## What did not change

Approval, account binding, consent, MFA, roles and the delivery rules are the same. No API route, migration or permission was changed for this work. Fewer steps never means fewer checks.

[ADR 0021](0021-workspace-tools.md) later added routes and one migration.

## Consequences

A new screen should use the existing classes before adding one. Unsaved work in Planner and Content Studio asks before leaving, through useGuard in the shell.
