import { Button } from "../../../../../packages/ui/components/button";
import {
  profiles,
  demoLimit,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
export function Instagram({
  account,
  run,
}: {
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  return (
    <section className="box">
      <p className="tag">Local simulator</p>
      <h2>Instagram professional</h2>
      <p>No Meta connection or public posts. Choose a fictional destination.</p>
      <div className="tools">
        {profiles.map((handle) =>
          account.handle === handle && account.connected ? (
            <strong key={handle}>Connected @{handle}</strong>
          ) : (
            <Button
              key={handle}
              variant="outline"
              onClick={() => run("connect", handle)}
            >
              {account.handle === handle ? "Reconnect" : "Connect"} @{handle}
            </Button>
          ),
        )}
      </div>
      {account.connected && (
        <>
          <p>
            {account.used} of {demoLimit} demo posts in the last 24 hours
          </p>
          <Button variant="outline" onClick={() => run("revoke")}>
            Revoke Instagram demo
          </Button>
        </>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer underline">
          Account capabilities
        </summary>
        <dl className="mt-3 space-y-2">
          <dt className="font-semibold">Format and delivery</dt>
          <dd>
            One square JPEG, 1080 px, with alt text. Manual simulation after
            approval. Caption export available.
          </dd>
          <dt className="font-semibold">Permissions</dt>
          <dd>Workspace owner only. No OAuth grants.</dd>
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            Live delivery, reminders, video, carousel, scheduling, editing,
            deletion, first comment and analytics.
          </dd>
          <dt className="font-semibold">Cost</dt>
          <dd>Free local fixtures. No provider charges.</dd>
        </dl>
      </details>
    </section>
  );
}
