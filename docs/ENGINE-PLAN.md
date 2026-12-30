# GrowthPilot implementation plan

Follow the current handbook and keep new capabilities draft-only until human review. Existing restrictions on spend and external side effects apply.

| Order | Work                                                                                                                                                                                                   | Acceptance                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Marketing engine. Start with campaign strategy, approved voice, channel copy, repurposing, checks and measurement advice. Follow with deeper conversational planning and licensed competitor research. | Tests for source isolation, budgets, provider errors, locks, stale data, mobile and accepting a version. Live quality requires a separate evaluation. |
| 2     | Publishing. Prove the existing WordPress and Facebook paths on authorized test destinations before adding live channels individually.                                                                  | Receipt, reconciliation, revoked access and duplicate prevention per network.                                                                         |
| 3     | Product design. Improve onboarding, navigation, editor previews and calendar interactions on the refreshed UI.                                                                                         | Role journeys, axe, keyboard, device and overflow checks after each change.                                                                           |
| 4     | Workflow automation. Add conditional rules, consenting email follow-ups, CRM handoff, recurring reporting and inbox features in separate slices.                                                       | Dry runs, consent, retries, audit, avoid duplicates and stop controls.                                                                                |
| 5     | Launch. Hosting, email, billing, monitoring, offsite restore, legal review and supervised pilot.                                                                                                       | Owner-controlled settings and real evidence. No automatic deployment.                                                                                 |

## Current handoff

1. Local assistant now supports bounded follow-ups, approved business context, opt-in performance guidance and editorial checks. Brand Hub offers manual competitor heading comparison. Insights uses imported Search Console queries and Studio renders three branded sizes. Remaining work includes assessing paid model output, licensed competitor discovery and supervised experiments on real performance data.
2. The approval queue now gives delivery guidance for exports, simulations, uncertain outcomes, drafts and known destinations. Real WordPress and Facebook checks require the owner's approved test destinations and send authorization.
3. Responsive reviews cover the changed screens. Broader navigation, onboarding, workflow and production work remain separate milestones.

## Publishing and product design update

Local recovery and scheduling safeguards are implemented. WordPress read-back was exercised against disposable WordPress 7.2. Facebook checks use simulated and mocked responses. Independent live evidence for both providers is still required. The next design slice includes a selectable schedule preview, direct links to affected reviews, more accurate onboarding progress and WordPress article preview. Remaining milestones include broader onboarding and navigation testing and conditional automation.

## Workspace and weekly rules update

The local onboarding form, next action, sidebar, phone navigation and seven-day dashboard are implemented. [QA guide](qa/WORKSPACE.md). The first workflow change previews weekly eligibility against date, review history and monthly limits before activation. For conditional rules and email follow-up, see the sections below. Live gates are unchanged.

## Conditional weekly drafts

The first conditional workflow supports three independent reasons to skip a weekly draft run. See [the local guide](qa/CONDITIONAL-RULES.md). [Quote follow-up and CRM guide](qa/EMAIL-FOLLOWUP.md).

## Local quote email follow-up

The local sequence builder, separate opt-in, Mailpit confirmation, automated delays, withdrawal, pause and owner-controlled CRM handoff are implemented. For the chosen webhook and recurring reports, see the following update. Live sender verification, contact policy and delivery evidence remain pending.

## Custom webhook and private reports

The owner selected a custom webhook. Signed contact updates, withdrawal, delivery history and local receiver checks are implemented. Private weekly reports now follow workspace time. [Walkthrough](qa/CRM-REPORTS.md). For the inbox and launch checks, see the following update. External CRM acceptance, real contacts and scheduled report email delivery remain separate live decisions.

## Inbox automation and launch preparation

[Inbox automation](qa/INBOX.md) now supports local triage, moderation, assigned drafts and a signed test receiver. The next priority has begun with an [offline launch checklist](LAUNCH-CHECK.md). Hosting, real delivery, billing, alerts, restore evidence, legal approval and a supervised pilot still need owner-approved production inputs. Publishing and provider gates remain closed.

## Production rehearsal

The last planned priority is launch. [Local rehearsal](evidence/Production/launch-rehearsal.md) covers readiness, alerts and recovery. Next comes a supervised staging pilot after the owner supplies approved production inputs and test destinations.

## Supervised client rehearsal

[Local supervised pilot](qa/CLIENT-PILOT.md) is ready for owner rehearsal. Next validate the production gates, then schedule consented interviews and a supervised 30-day cohort. No real campaign, revenue or renewal evidence exists in these fixtures.
