# Production server check - 2026-12-27

The production files ran on the development computer with test data only. The local database was stopped during the check, and the test server, its data and its images were removed afterwards. No domain, provider or customer system was contacted.

## Checked on the running server

| Check                                                                   | Result                                                                  |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| setup.sh, then deploy.sh from an empty server                           | Running after 62 seconds, with most image layers already built          |
| Missing setting                                                         | Deploy stops and names SMTP_URL                                         |
| HTTPS, HSTS, page policy with nonce, redirect from HTTP                 | Pass, with a test certificate                                           |
| Sign-up with the listed address, mail by SMTP, link on the HTTPS domain | Pass                                                                    |
| Sign-up with another address                                            | No account and no mail                                                  |
| Session cookie                                                          | Secure and HttpOnly                                                     |
| Demo routes and API documentation                                       | 404                                                                     |
| Write from another origin                                               | 403                                                                     |
| Forged X-Forwarded-For                                                  | Ignored                                                                 |
| Ten public pages and eleven app pages                                   | No axe violation, sideways scrolling, script error or preview text      |
| Paid invoice by operator command                                        | Solo until the correct day, 24 credits                                  |
| Worker stopped                                                          | Alert mail names worker_missing                                         |
| Backup, erase a workspace, restore the older backup                     | The restored copy removes the workspace again. The live name is refused |
| Second deploy                                                           | Backs up first, then runs                                               |
| Database restarted under the running server                             | API and worker recover without a restart                                |
| Rollback to the earlier version                                         | Running after 30 seconds                                                |

The final code was deployed once more at the end, with the operator commands and the rollback typed as in the guide. Both faults found in the first run were gone.

## Not checked

A real domain and its certificate, a mail provider and its delivery rate, a customer's public WordPress, live Facebook and Google access, off-site backup storage, an outside uptime check, load on a small server and the legal texts.
