# Client pilot rehearsal • local QA

Open [account](http://127.0.0.1:3100/account) → owner workspace → Automation → Client pilot. API loopback port 4106. [Runbook and screenshots](../../qa/CLIENT-PILOT.md) · [Schema and rollback](../../adr/0030-client-pilot.md) · [Chromium layout matrix](chromium-layout.csv).

| Expected                                                                            | Observed                                                                                                                       |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Server and web compile, types and scoped lint pass                                  | Passed after restoring the request import                                                                                      |
| Unit and integration checks pass                                                    | 162 unit and 75 integration passed                                                                                             |
| No incomplete start, stale overwrite, forged dates, paused edits or note export     | Dedicated owner test passed including one success and four conflicts on simultaneous writes                                    |
| Editor and reviewer denied, other workspace separate                                | Agency test passed with both GET and POST denied                                                                               |
| Tracking, private redirect, workflow preview, responsive layout and sandbox billing | Six additional browser cases passed, eight total including owner and agency                                                    |
| No horizontal overflow or broken images                                             | 20 routes × 12 sizes passed. Automated axe checks on the populated pilot passed at 360, 768 and 1440 px                        |
| Isolated restore, simulated notification and recovery, health probes                | 64 public tables matched. Mailpit received one incident and one recovery. Monitor reported no issues. Four smoke probes passed |
| No invented business results                                                        | Empty worksheet pending, exact 30% boundary tested. Day 30 simulated in unit tests only                                        |

No human interviews or paid trial took place. Before any client session confirm consent, approved copy, support, provider eligibility and fees, real WordPress and social approval and disconnect tests, signed billing and refund checks, production restore and alerts, resolution of critical defects and explicit owner acceptance.
