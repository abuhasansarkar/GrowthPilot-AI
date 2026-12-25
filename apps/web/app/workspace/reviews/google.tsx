import { Button } from "../../../../../packages/ui/components/button";
import {
  demoLimit,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
import { googleLocations } from "../../../../../packages/contracts/google";
export function GoogleBusiness({
  account,
  run,
}: {
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  return (
    <section className="box">
      <p className="tag">Local simulator</p>
      <h2>Google Business Profile</h2>
      <p>Choose a fictional location. Posts stay in this workspace.</p>
      {googleLocations.map((handle) => (
        <div className="week" key={handle}>
          <strong>
            {handle === "harbor_tampa" ? "Tampa location" : "Orlando location"}
          </strong>
          <div className="tools">
            {account.handle === handle && account.connected ? (
              <>
                <span>Connected @{handle}</span>
                <Button variant="outline" onClick={() => run("revoke")}>
                  Revoke Google Business demo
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
          {account.used} of {demoLimit} Google Business demo posts in the last
          24 hours
        </p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer underline">
          Google Business capabilities
        </summary>
        <dl className="mt-3 space-y-2">
          <dt className="font-semibold">Posts</dt>
          <dd>
            A standard update with a Learn more button for the tracked link and
            one optional JPEG. Manual simulation after approval.
          </dd>
          <dt className="font-semibold">Access and cost</dt>
          <dd>
            Workspace owner only. No OAuth or fees. Each location has a separate{" "}
            {demoLimit}-post demo limit per 24 hours.
          </dd>
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            Live publishing, offers, events, other buttons, reminders,
            scheduling, editing, deletion, analytics and video. Google reviews
            real posts before they appear.
          </dd>
        </dl>
      </details>
    </section>
  );
}
