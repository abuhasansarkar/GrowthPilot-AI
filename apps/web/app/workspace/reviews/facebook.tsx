import { Button } from "../../../../../packages/ui/components/button";
import type { SocialState } from "../../../../../packages/contracts/social";
import { request } from "../../request";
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
    <section className="box">
      <h2>Facebook Page</h2>
      {!value.demo && !value.configured && (
        <p>Configure a Meta app and authorized test Page to connect.</p>
      )}
      <p role="status">{value.health}</p>
      {value.notice && <p role="alert">{value.notice}</p>}
      {value.page && (
        <>
          <p>
            <strong>{value.page.name}</strong> / {value.page.id}
          </p>
          <p>
            {value.page.simulated
              ? "Local simulation only"
              : value.enabled
                ? "Authorized test Page"
                : "Test sends disabled"}
          </p>
          <details>
            <summary>Granted scopes</summary>
            <p>{value.scopes.join(", ")}</p>
            {value.expires && (
              <p>Expires {new Date(value.expires).toLocaleString()}</p>
            )}
          </details>
          <div className="tools">
            <Button variant="outline" onClick={() => change("health")}>
              Check Page health
            </Button>
            <Button variant="outline" onClick={() => change("disconnect")}>
              Disconnect Page
            </Button>
          </div>
          <details>
            <summary>Revoke Facebook access</summary>
            <p>
              Revokes this app for the entire Facebook account, including other
              Pages. Disconnect removes this local connection only.
            </p>
            <Button variant="outline" onClick={() => change("revoke")}>
              Confirm revocation
            </Button>
          </details>
        </>
      )}
      <div className="tools">
        {value.demo && (
          <Button onClick={() => start(true)}>
            {value.page ? "Reconnect simulated Page" : "Connect simulated Page"}
          </Button>
        )}
        {value.configured && (
          <Button onClick={() => start(false)}>
            Authorize Facebook test Page
          </Button>
        )}
      </div>
      {value.options.length > 0 && (
        <div className="week">
          <h3>Choose a Page</h3>
          <p>Changing Pages requires a new approval.</p>
          {value.options.map((p) => (
            <div className="tools" key={p.id}>
              <Button onClick={() => change("select", p.id)}>
                {p.name} / {p.id}
              </Button>
            </div>
          ))}
        </div>
      )}
      <p>Instagram remains export-only.</p>
    </section>
  );
}
