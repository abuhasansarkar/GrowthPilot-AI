"use client";
import { useState } from "react";
import { UserX } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { request } from "../../request";
import { useShell } from "../shell";
export function CloseAccount() {
  const { user, busy, setBusy } = useShell();
  const [problem, tell] = useState("");
  const secret = !user.google
    ? "Password"
    : user.mfa
      ? "Authenticator code"
      : "";
  return (
    <section className="card stack" aria-label="Delete account">
      <h2>
        <UserX aria-hidden />
        Delete account
      </h2>
      <details className="more">
        <summary>What happens and how</summary>
        <form
          method="post"
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const { password = "" } = Object.fromEntries(
              new FormData(e.currentTarget),
            );
            if (!confirm("Delete the account " + user.email + " for good?"))
              return;
            setBusy(true);
            tell("");
            try {
              await request("/v1/account/close", { password });
              location.replace("/account");
            } catch (e) {
              tell((e as Error).message);
              setBusy(false);
            }
          }}
        >
          <p>
            Your name, email, sign-in and memberships are removed and cannot be
            restored. A workspace that you own must be transferred or deleted
            first.
          </p>
          {problem && (
            <p role="alert" className="banner bad">
              {problem}
            </p>
          )}
          {secret && (
            <label>
              {secret}
              <input
                name="password"
                type={user.google ? "text" : "password"}
                autoComplete={
                  user.google ? "one-time-code" : "current-password"
                }
                maxLength={128}
                required
              />
            </label>
          )}
          <Button
            variant="danger"
            className="justify-self-start"
            disabled={busy}
          >
            Delete my account
          </Button>
        </form>
      </details>
    </section>
  );
}
