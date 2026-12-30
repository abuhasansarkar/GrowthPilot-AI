# 0031 • Local data portability and connection recovery

Keep the established workspace download stable. A second explicitly labelled download is local-only, uses the automation owner guard and a scoped transaction, sends no-store headers and writes an audit event. Read-only expiry keeps owner access to export. The new file contains personal data and free text from the workspace. Keep it private. Select contact records only after confirmation and exclude withdrawn contacts. Connection settings, secret fields, actor credentials, private pilot outcomes and CRM destination URLs are outside the export. Selection rules cannot remove names or addresses users typed into messages.

Connectivity is advisory. When the browser reports offline, the shared request helper stops write attempts and the workspace displays a notice. Once online there is no queued replay. A lost response might follow a successful server write, so check current state before resubmitting. A session check outage takes the error path. Missing sessions redirect to sign-in.

No schema migration in this change. Rolling back the build removes the additional route and UI, leaving data intact. The CI migration rehearsal runs subsequent migrations on an isolated older database and checks ten private tables as owner, reviewer, other workspace and nonmember. No live deployment is implied.
