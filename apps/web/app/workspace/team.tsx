import { Users, UserPlus } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import type { Detail, Change } from "../../../../packages/contracts/access";
import { useWhen } from "./shell";
import { Pill } from "./ui";
const roles = ["editor", "reviewer", "viewer"] as const;
const abilities = {
  editor: "Editor: plans and writes",
  reviewer: "Reviewer: approves",
  viewer: "Viewer: reads only",
};
const options = roles.map((r) => (
  <option key={r} value={r}>
    {abilities[r]}
  </option>
));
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
  const when = useWhen();
  return (
    <section className="card stack">
      <h2>
        <Users aria-hidden />
        Team access
      </h2>
      <form
        method="post"
        className="inset grid items-end gap-3 md:grid-cols-[1.3fr_1fr_auto]"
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
          <input
            type="email"
            name="email"
            required
            placeholder="name@company.com"
          />
        </label>
        <label>
          Role
          <select name="role">{options}</select>
        </label>
        <Button disabled={busy}>
          <UserPlus aria-hidden />
          Send invitation
        </Button>
      </form>
      <div className="divided">
        {detail.members.map((m) => (
          <div key={m.id} className="stack tight">
            <div className="row between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="avatar" aria-hidden>
                  {m.email.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <strong className="block text-sm break-all">{m.email}</strong>
                  <small className="meta">
                    {m.mfa ? "2FA is on" : "2FA is off"}
                  </small>
                </div>
              </div>
              {m.role === "owner" ? (
                <Pill>Owner</Pill>
              ) : (
                <div className="row">
                  <select
                    className="w-56! text-sm!"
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
                    {options}
                  </select>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Remove access for " + m.email + "?"))
                        void access({ action: "remove", id: m.id });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
            {m.role !== "owner" &&
              (m.mfa ? (
                <details>
                  <summary className="text-sm font-semibold">
                    Transfer ownership
                  </summary>
                  <form
                    method="post"
                    className="inset stack mt-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const password = String(
                        new FormData(e.currentTarget).get("password"),
                      );
                      e.currentTarget.reset();
                      void access({ action: "transfer", id: m.id, password });
                    }}
                  >
                    <p>
                      You will become an editor. Pending invitations will be
                      canceled. Billing stays with your organization.
                    </p>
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
                    <Button
                      variant="danger"
                      disabled={busy}
                      className="justify-self-start"
                    >
                      Confirm transfer
                    </Button>
                  </form>
                </details>
              ) : (
                <p className="hint">
                  This person needs 2FA before you can transfer ownership.
                </p>
              ))}
          </div>
        ))}
        {detail.invitations.map((invite) => {
          const expired = Date.parse(invite.expiresAt) <= Date.now();
          return (
            <div key={invite.id} className="row between">
              <div className="min-w-0">
                <strong className="block text-sm break-all">
                  {invite.email}
                </strong>
                <small className="meta">
                  Invited as {invite.role}
                  {!expired && ", expires " + when(invite.expiresAt)}
                </small>
              </div>
              <div className="row">
                <Pill tone={expired ? "bad" : "info"}>
                  {expired ? "Expired" : "Invited"}
                </Pill>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => access({ action: "cancel", id: invite.id })}
                >
                  Cancel invitation
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
