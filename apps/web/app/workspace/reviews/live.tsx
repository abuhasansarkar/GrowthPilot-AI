"use client";
import { useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  channelGuides,
  type ChannelState,
} from "../../../../../packages/contracts/channels";
import { networks, type Network } from "../../../../../packages/contracts/demo";
import { request } from "../../request";
import { useWhen } from "../shell";
import { ChannelIcon, Pill } from "../ui";
// One real account of a network. The sign-in happens on the network's own page.
export function LiveChannel({
  wid,
  network,
  state,
  campaign,
  slot,
  run,
  refresh,
}: {
  wid: string;
  network: Network;
  state: ChannelState;
  campaign?: string;
  slot: number;
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
}) {
  const when = useWhen();
  const [choice, pick] = useState("");
  const g = channelGuides[network],
    { channel } = networks[network],
    { account } = state;
  const base = "/v1/channels/" + wid + "/" + network;
  const healthy = state.health === "Healthy";
  const change = (action: string, id?: string) =>
    run(async () => {
      const { warning } = await request<{ warning: string }>(base, {
        action,
        account: id,
        revision: state.revision,
      });
      await refresh();
      if (warning) throw Error(warning);
    });
  const others = state.options.filter((o) => o.id !== account?.id);
  return (
    <section className="card stack" aria-label={g.title}>
      <h2>
        <ChannelIcon name={channel} />
        {g.title}
      </h2>
      {!state.ready ? (
        <p>
          {channel} is not switched on for this server yet. You can still export
          the approved caption and image.
        </p>
      ) : (
        <>
          <div className="row between">
            <strong className="text-sm break-all">
              {account?.name ??
                (state.options.length ? "Choose a " + g.unit : "No " + g.unit)}
            </strong>
            <Pill
              tone={
                account && healthy
                  ? "good"
                  : state.health === "Disconnected"
                    ? "plain"
                    : "warn"
              }
            >
              {account && healthy
                ? "Connected"
                : state.health === "Healthy"
                  ? "Choose"
                  : state.health === "Disconnected"
                    ? "Not connected"
                    : "Reconnect"}
            </Pill>
          </div>
          {state.notice && (
            <p role="alert" className="banner warn">
              {state.notice}
            </p>
          )}
          {account && !state.enabled && (
            <p>Publishing is turned off on this server.</p>
          )}
          {account && state.expires && (
            <p className="hint">
              Sign in again before {when(state.expires)} to keep it connected.
            </p>
          )}
          {others.length > 0 && (
            <div className="row">
              <label className="grow">
                {account ? "Change the " + g.unit : "Choose a " + g.unit}
                <select value={choice} onChange={(e) => pick(e.target.value)}>
                  <option value="">Select</option>
                  {others.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="outline"
                className="self-end"
                disabled={!choice}
                onClick={() => change("select", choice)}
              >
                Use this {g.unit}
              </Button>
            </div>
          )}
          {account && others.length > 0 && (
            <p className="hint">
              Posts that were approved for {account.name} need a new approval
              after a change.
            </p>
          )}
          <dl className="stack tight text-sm">
            <div>
              <dt className="font-semibold">You need</dt>
              <dd className="text-[#4d605f]">{g.needs}</dd>
            </div>
            <div>
              <dt className="font-semibold">Posts</dt>
              <dd className="text-[#4d605f]">{g.posts}</dd>
            </div>
          </dl>
          <div className="row">
            <Button
              variant={account && healthy ? "outline" : "default"}
              onClick={() =>
                run(async () => {
                  const { url } = await request<{ url: string }>(
                    base + "/start",
                    { campaign, slot },
                  );
                  location.assign(url);
                })
              }
            >
              {account ? "Sign in again" : "Connect " + channel}
            </Button>
            {account && (
              <Button variant="outline" onClick={() => change("check")}>
                Check connection
              </Button>
            )}
            {(account || state.options.length > 0) && (
              <Button variant="danger" onClick={() => change("disconnect")}>
                Disconnect
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
