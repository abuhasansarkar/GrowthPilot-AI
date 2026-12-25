# 0001 · Local foundation

Use pnpm workspaces with a shared root dependency set and strict TS source imports. Next and Nest run on loopback. Docker provides PostgreSQL and Redis. This allows fast Windows edits without sharing the project tree with containers. P00 exposes two deliberately public fictional records only under the local flag. Authentication, membership enforcement and tenant switching for real users require P01.

The app role reads through RLS. Migration credentials stay outside the browser and worker config. Redis failure must leave the profile readable. A separate worker refreshes a short-lived heartbeat. The heartbeat signals process availability, not proof of publication.
