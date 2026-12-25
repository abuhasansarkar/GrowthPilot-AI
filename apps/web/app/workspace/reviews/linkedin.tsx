import { Button } from "../../../../../packages/ui/components/button";
import {
  demoLimit,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
import { linkedInProfiles } from "../../../../../packages/contracts/linkedin";
export function LinkedIn({
  account,
  run,
}: {
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  return (
    <section className="box">
      <p className="tag">Local simulator</p>
      <h2>LinkedIn</h2>
      <p>Choose a fictional author. Posts stay in this workspace.</p>
      {linkedInProfiles.map((handle) => (
        <div className="week" key={handle}>
          <strong>
            {handle === "alex_demo" ? "Member profile" : "Company page"}
          </strong>
          <div className="tools">
            {account.handle === handle && account.connected ? (
              <>
                <span>Connected @{handle}</span>
                <Button variant="outline" onClick={() => run("revoke")}>
                  Revoke LinkedIn demo
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => run("connect", handle)}>
                {account.handle === handle ? "Reconnect" : "Connect"} @{handle}
              </Button>
            )}
          </div>
        </div>
      ))}
      {account.connected && (
        <p>
          {account.used} of {demoLimit} LinkedIn demo posts in the last 24 hours
        </p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer underline">
          LinkedIn capabilities
        </summary>
        <dl className="mt-3 space-y-2">
          <dt className="font-semibold">Posts</dt>
          <dd>
            Text with a tracked link and one optional wide or square JPEG.
            Manual simulation after approval.
          </dd>
          <dt className="font-semibold">Access and cost</dt>
          <dd>
            Workspace owner only. No OAuth or fees. Each author has a separate{" "}
            {demoLimit}-post demo limit per 24 hours.
          </dd>
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            Live publishing, reminders, scheduling, editing, deletion, first
            comment, analytics, rich previews, video and documents.
          </dd>
        </dl>
      </details>
    </section>
  );
}
