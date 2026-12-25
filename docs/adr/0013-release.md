# 0013 - Private release rehearsal

P12 keeps the local identity guard and all live integration allowlists. The preview uses a production build on loopback with demo fixtures. A second read-only exercise restores a dump to a disposable database and starts one API version at a time. No worker, provider secrets or reachable Redis endpoint are supplied to those APIs. This proves local read compatibility only.

Manual and scheduled publication and model extraction honor a global pause and an optional workspace allowlist. A local file allows a rapid pause on this host. Operators must stop processes on every host for complete isolation. A pause cannot cancel a request already sent. Do not resume uncertain sends without evidence.

Keep a per-workspace five-call limit plus an atomic global estimate in Redis. Reserve two US cents per bounded extraction including repair, warn at 80 percent and refuse excess work before a provider call. The default daily limit is zero. The estimate is provisional. Validate prices, token bounds and provider-side spending controls before enabling any paid use. Loss of Redis state requires reconciliation before resuming.

The release decision is NO-GO for external traffic. No owner-approved production window, production artifact, hosted staging account, live merchant or outbound publishing authorization is recorded.
