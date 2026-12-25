import { Users } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import type { Detail, Change } from "../../../../packages/contracts/access";
const roles = ["editor", "reviewer", "viewer"] as const;
export function Team({
  google,
  detail,
  access,
  busy,
}: {
  detail: Detail;
  google: boolean;
  access: (command: Change) => Promise<void>;
  busy: boolean;
}) {
  return (
    <section className="panel">
      <h2>
        <Users />
        Team access
      </h2>
      <form
        method="post"
        className="my-5"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void access({
            action: "invite",
            email: String(form.get("email")),
            role: form.get("role") as (typeof roles)[number],
          });
        }}
      >
        <label>
          Invite email
          <input type="email" name="email" required />
        </label>
        <label>
          Role
          <select name="role">
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <Button disabled={busy}>Send invitation</Button>
      </form>
      {detail.invitations.map((invite) => (
        <div key={invite.id} className="member">
          <strong>{invite.email}</strong>
          <p>
            {invite.role} ·{" "}
            {Date.parse(invite.expiresAt) <= Date.now()
              ? "Expired"
              : "Expires " + new Date(invite.expiresAt).toLocaleString()}
          </p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => access({ action: "cancel", id: invite.id })}
          >
            Cancel invitation
          </Button>
        </div>
      ))}
      {detail.members.map((m) => (
        <div className="member" key={m.id}>
          <strong>{m.email}</strong>
          {m.role === "owner" ? (
            <p>Owner</p>
          ) : (
            <>
              <div className="flex gap-3 items-center flex-wrap">
                <select
                  aria-label={"Role for " + m.email}
                  value={m.role}
                  disabled={busy}
                  onChange={(e) =>
                    access({
                      action: "role",
                      id: m.id,
                      role: e.target.value as (typeof roles)[number],
                    })
                  }
                >
                  {roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Remove access for " + m.email + "?"))
                      void access({ action: "remove", id: m.id });
                  }}
                >
                  Remove
                </Button>
              </div>
              {m.mfa ? (
                <details>
                  <summary>Transfer ownership</summary>
                  <p>
                    You will become an editor. Pending invitations will be
                    canceled. Billing stays with your organization.
                  </p>
                  <form
                    method="post"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const password = String(
                        new FormData(e.currentTarget).get("password"),
                      );
                      e.currentTarget.reset();
                      void access({ action: "transfer", id: m.id, password });
                    }}
                  >
                    <label>
                      {google ? "Authenticator code" : "Confirm your password"}
                      <input
                        type="password"
                        name="password"
                        required
                        autoComplete={
                          google ? "one-time-code" : "current-password"
                        }
                      />
                    </label>
                    <Button disabled={busy}>Confirm transfer</Button>
                  </form>
                </details>
              ) : (
                <p>MFA required for ownership transfer.</p>
              )}
            </>
          )}
        </div>
      ))}
    </section>
  );
}
