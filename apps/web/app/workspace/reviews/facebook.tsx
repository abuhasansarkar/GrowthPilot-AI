import { Button } from "../../../../../packages/ui/components/button";
import type { SocialState } from "../../../../../packages/contracts/social";
import { request } from "../../request";
import { useWhen } from "../shell";
import { ChannelIcon, Pill } from "../ui";
export function Facebook({
  wid,
  campaign,
  slot,
  value,
  refresh,
  run,
}: {
  wid: string;
  campaign?: string;
  slot: number;
  value: SocialState;
  refresh: () => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
}) {
  const base = "/v1/facebook/" + wid;
  const when = useWhen();
  const start = (simulated: boolean) =>
    run(async () => {
      const { url } = await request<{ url: string }>(base + "/start", {
        simulated,
        campaign,
        slot,
      });
      location.assign(url);
    });
  const change = (action: string, page = value.page?.id) =>
    run(async () => {
      await request(base, { action, page, revision: value.revision });
      await refresh();
    });
  return (
    <section className="card stack">
      <h2>
        <ChannelIcon name="Facebook" />
        Facebook Page
      </h2>
      {!value.demo && !value.configured && (
        <p>
          Facebook is not available on this server yet. You can still export the
          caption and image.
        </p>
      )}
      <p role="status">
        <Pill tone={value.health === "Healthy" ? "good" : "plain"}>
          {value.health}
        </Pill>
      </p>
      {value.notice && (
        <p role="alert" className="banner warn">
          {value.notice}
        </p>
      )}
      {value.page && (
        <>
          <div className="inset stack tight">
            <strong className="text-sm">{value.page.name}</strong>
            <small className="meta">
              {value.page.simulated
                ? "Local simulation only"
                : value.enabled
                  ? "Authorized test Page"
                  : "Test sends disabled"}
              . Page ID {value.page.id}
            </small>
            <div className="row">
              <Button
                variant="outline"
                size="sm"
                onClick={() => change("health")}
              >
                Check Page health
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => change("disconnect")}
              >
                Disconnect Page
              </Button>
            </div>
          </div>
          <details className="more">
            <summary>Granted scopes</summary>
            <p>{value.scopes.join(", ")}</p>
            {value.expires && <p>Expires {when(value.expires)}</p>}
          </details>
          <details className="more">
            <summary>Revoke Facebook access</summary>
            <div className="stack">
              <p>
                Revokes this app for the entire Facebook account, including
                other Pages. Disconnect removes this local connection only.
              </p>
              <Button
                variant="danger"
                className="justify-self-start"
                onClick={() => change("revoke")}
              >
                Confirm revocation
              </Button>
            </div>
          </details>
        </>
      )}
      <div className="row">
        {value.demo && (
          <Button
            variant={value.page ? "outline" : "default"}
            onClick={() => start(true)}
          >
            {value.page ? "Reconnect simulated Page" : "Connect simulated Page"}
          </Button>
        )}
        {value.configured && (
          <Button
            variant={value.page ? "outline" : "default"}
            onClick={() => start(false)}
          >
            Authorize Facebook test Page
          </Button>
        )}
      </div>
      {value.options.length > 0 && (
        <div className="inset stack tight">
          <h3>Choose a Page</h3>
          <p>Changing Pages requires a new approval.</p>
          {value.options.map((p) => (
            <Button
              key={p.id}
              variant="outline"
              className="justify-self-start"
              onClick={() => change("select", p.id)}
            >
              {p.name} / {p.id}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
