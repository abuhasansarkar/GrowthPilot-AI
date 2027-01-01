"use client";
import { useState } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type { GoogleDesk } from "../../../../../packages/contracts/google-profile";
import { request } from "../../request";
import { Empty } from "../ui";
// Shown while no profile answers. The demo connects here, a real one in Approvals.
export function Connect({
  desk,
  wid,
  reload,
}: {
  desk: Pick<GoogleDesk, "state" | "demo" | "revision" | "issue">;
  wid: string;
  reload: () => Promise<void>;
}) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const channels = "/workspace/reviews/" + wid;
  if (desk.state === "off")
    return (
      <Empty title="Not available here yet" icon={MapPin}>
        <p>
          This server has no access to Google Business Profile. Until then, read
          and answer your reviews on Google.
        </p>
        <a
          className="btn-link primary"
          href="https://business.google.com/reviews"
          target="_blank"
          rel="noreferrer"
        >
          Open my reviews on Google
        </a>
      </Empty>
    );
  if (desk.state === "issue")
    return (
      <Empty title="Google did not show the profile" icon={MapPin}>
        <p>{desk.issue}</p>
        <div className="row justify-center">
          <Button variant="outline" onClick={() => void reload()}>
            Try again
          </Button>
          <Link className="btn-link" prefetch={false} href={channels}>
            Open the connection
          </Link>
        </div>
      </Empty>
    );
  return (
    <Empty title="Connect your Google profile" icon={MapPin}>
      <p>
        Then you read your reviews here, answer them, and see how many people
        called or asked for directions.
      </p>
      {desk.demo ? (
        <Button
          disabled={busy}
          onClick={async () => {
            wait(true);
            fail("");
            try {
              await request("/v1/workspaces/" + wid + "/reviews/google", {
                action: "connect",
                handle: "harbor_tampa",
                revision: desk.revision,
              });
              await reload();
            } catch (e) {
              fail((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          Connect a demo profile
        </Button>
      ) : (
        <Link className="btn-link primary" prefetch={false} href={channels}>
          Connect in Approvals
        </Link>
      )}
      {error && (
        <p role="alert" className="banner bad">
          {error}
        </p>
      )}
    </Empty>
  );
}
