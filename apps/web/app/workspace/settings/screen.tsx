"use client";
import { useState } from "react";
import type { Change } from "../../../../../packages/contracts/access";
import { request } from "../../request";
import { Security } from "../security";
import { useShell } from "../shell";
import { Team } from "../team";
import { PageHead } from "../ui";
import { CloseAccount } from "./close";
import { Leave, Log, Profile } from "./profile";
export function Settings() {
  const { user, current, busy, error, refresh, setBusy, setError } = useShell();
  const [info, setInfo] = useState("");
  async function access(input: Change) {
    if (!current) return;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await request("/v1/workspaces/" + current.id + "/access", input);
      setInfo(
        input.action === "invite" ? "Invitation sent." : "Access updated.",
      );
      await refresh(current.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const owner = current?.role === "owner";
  return (
    <main className="page">
      <PageHead over={current?.name} title="Settings">
        {owner
          ? "Keep the business details right, choose who can work here and protect your own sign-in."
          : "Protect your own sign-in."}
      </PageHead>
      {error && (
        <p role="alert" className="banner bad">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      <div className={owner ? "cols main-aside" : "max-w-xl"}>
        {owner && (
          <div className="stack" key={current.id}>
            <Profile detail={current} done={setInfo} />
            <Team
              google={user.google}
              detail={current}
              busy={busy}
              access={access}
            />
          </div>
        )}
        <div className="stack">
          <Security mfa={user.mfa} google={user.google} />
          {owner && <Log key={current.id} wid={current.id} />}
          {current && !owner && <Leave detail={current} />}
          <CloseAccount />
        </div>
      </div>
    </main>
  );
}
