import { Button } from "../../../../../packages/ui/components/button";
import {
  demoLimit,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
import { pinterestBoards } from "../../../../../packages/contracts/pinterest";
export function Pinterest({
  account,
  run,
}: {
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  return (
    <section className="box">
      <p className="tag">Local simulator</p>
      <h2>Pinterest</h2>
      <p>Choose a fictional board. Pins stay in this workspace.</p>
      {pinterestBoards.map((handle) => (
        <div className="week" key={handle}>
          <strong>
            {handle === "driveway_ideas"
              ? "Driveway ideas board"
              : "Home care tips board"}
          </strong>
          <div className="tools">
            {account.handle === handle && account.connected ? (
              <>
                <span>Connected @{handle}</span>
                <Button variant="outline" onClick={() => run("revoke")}>
                  Revoke Pinterest demo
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
          {account.used} of {demoLimit} Pinterest demo Pins in the last 24 hours
        </p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer underline">
          Pinterest capabilities
        </summary>
        <dl className="mt-3 space-y-2">
          <dt className="font-semibold">Pins</dt>
          <dd>
            One tall image with alt text, a title, a description of up to 800
            characters and a separate tracked link. Manual simulation after
            approval.
          </dd>
          <dt className="font-semibold">Access and cost</dt>
          <dd>
            Workspace owner only. No OAuth or fees. Each board has a separate{" "}
            {demoLimit}-Pin demo limit per 24 hours.
          </dd>
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            Live publishing, video, carousels, board sections, secret boards,
            reminders, scheduling, editing, deletion and analytics.
          </dd>
        </dl>
      </details>
    </section>
  );
}
