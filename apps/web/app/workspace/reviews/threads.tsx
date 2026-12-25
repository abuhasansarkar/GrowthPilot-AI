import { Button } from "../../../../../packages/ui/components/button";
import {
  demoLimit,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
import { threadsProfiles } from "../../../../../packages/contracts/threads";
export function Threads({
  account,
  run,
}: {
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  return (
    <section className="box">
      <p className="tag">Local simulator</p>
      <h2>Threads</h2>
      <p>Choose a fictional profile. Posts stay in this workspace.</p>
      {threadsProfiles.map((handle) => (
        <div className="week" key={handle}>
          <strong>
            {handle === "harbor_threads"
              ? "Business profile"
              : "Studio profile"}
          </strong>
          <div className="tools">
            {account.handle === handle && account.connected ? (
              <>
                <span>Connected @{handle}</span>
                <Button variant="outline" onClick={() => run("revoke")}>
                  Revoke Threads demo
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
          {account.used} of {demoLimit} Threads demo posts in the last 24 hours
        </p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer underline">
          Threads capabilities
        </summary>
        <dl className="mt-3 space-y-2">
          <dt className="font-semibold">Posts</dt>
          <dd>
            Text of up to 500 characters including the tracked link, and one
            optional JPEG. An emoji counts as several characters. Manual
            simulation after approval.
          </dd>
          <dt className="font-semibold">Access and cost</dt>
          <dd>
            Workspace owner only. No OAuth or fees. Each profile has a separate{" "}
            {demoLimit}-post demo limit per 24 hours.
          </dd>
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            Live publishing, replies, topic tags, carousels, video, reminders,
            scheduling, editing, deletion and analytics.
          </dd>
        </dl>
      </details>
    </section>
  );
}
