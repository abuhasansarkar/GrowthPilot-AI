import { Button } from "../../../../../packages/ui/components/button";
import type { Network } from "../../../../../packages/contracts/demo";
import { googleLocations } from "../../../../../packages/contracts/google";
import {
  demoLimit,
  profiles,
  type InstagramState,
} from "../../../../../packages/contracts/instagram";
import { linkedInProfiles } from "../../../../../packages/contracts/linkedin";
import { pinterestBoards } from "../../../../../packages/contracts/pinterest";
import { threadsProfiles } from "../../../../../packages/contracts/threads";
import { ChannelIcon, Pill } from "../ui";
type Guide = {
  icon: string;
  title: string;
  intro: string;
  name: string;
  unit: string;
  summary: string;
  accounts: [string, string][];
  about: [string, string][];
};
const access = (unit: string, post = "post") =>
  "Workspace owner only. No OAuth or fees. Each " +
  unit +
  " has a separate " +
  demoLimit +
  "-" +
  post +
  " demo limit per 24 hours.";
const name = (handles: readonly string[], labels: string[]) =>
  handles.map((h, i): [string, string] => [h, labels[i]!]);
const guides: Record<Network, Guide> = {
  instagram: {
    icon: "Instagram",
    title: "Instagram professional",
    intro: "No Meta connection or public posts. Choose a fictional account.",
    name: "Instagram",
    unit: "demo posts",
    summary: "Account capabilities",
    accounts: name(profiles, ["Studio account", "Harbor account"]),
    about: [
      [
        "Format and delivery",
        "One square JPEG, 1080 px, with alt text. Manual simulation after approval. Caption export available.",
      ],
      ["Permissions", "Workspace owner only. No OAuth grants."],
      [
        "Unavailable",
        "Live delivery, reminders, video, carousel, scheduling, editing, deletion, first comment and analytics.",
      ],
      ["Cost", "Free local fixtures. No provider charges."],
    ],
  },
  linkedin: {
    icon: "LinkedIn",
    title: "LinkedIn",
    intro: "Choose a fictional author. Posts stay in this workspace.",
    name: "LinkedIn",
    unit: "LinkedIn demo posts",
    summary: "LinkedIn capabilities",
    accounts: linkedInProfiles.map((h) => [
      h,
      h === "alex_demo" ? "Member profile" : "Company page",
    ]),
    about: [
      [
        "Posts",
        "Text with a tracked link and one optional wide or square JPEG. Manual simulation after approval.",
      ],
      ["Access and cost", access("author")],
      [
        "Unavailable",
        "Live publishing, reminders, scheduling, editing, deletion, first comment, analytics, rich previews, video and documents.",
      ],
    ],
  },
  google: {
    icon: "Google Business",
    title: "Google Business Profile",
    intro: "Choose a fictional location. Posts stay in this workspace.",
    name: "Google Business",
    unit: "Google Business demo posts",
    summary: "Google Business capabilities",
    accounts: googleLocations.map((h) => [
      h,
      h === "harbor_tampa" ? "Tampa location" : "Orlando location",
    ]),
    about: [
      [
        "Posts",
        "A standard update with a Learn more button for the tracked link and one optional JPEG. Manual simulation after approval.",
      ],
      ["Access and cost", access("location")],
      [
        "Unavailable",
        "Live publishing, offers, events, other buttons, reminders, scheduling, editing, deletion, analytics and video. Google reviews real posts before they appear.",
      ],
    ],
  },
  threads: {
    icon: "Threads",
    title: "Threads",
    intro: "Choose a fictional profile. Posts stay in this workspace.",
    name: "Threads",
    unit: "Threads demo posts",
    summary: "Threads capabilities",
    accounts: threadsProfiles.map((h) => [
      h,
      h === "harbor_threads" ? "Business profile" : "Studio profile",
    ]),
    about: [
      [
        "Posts",
        "Text of up to 500 characters including the tracked link, and one optional JPEG. An emoji counts as several characters. Manual simulation after approval.",
      ],
      ["Access and cost", access("profile")],
      [
        "Unavailable",
        "Live publishing, replies, topic tags, carousels, video, reminders, scheduling, editing, deletion and analytics.",
      ],
    ],
  },
  pinterest: {
    icon: "Pinterest",
    title: "Pinterest",
    intro: "Choose a fictional board. Pins stay in this workspace.",
    name: "Pinterest",
    unit: "Pinterest demo Pins",
    summary: "Pinterest capabilities",
    accounts: pinterestBoards.map((h) => [
      h,
      h === "driveway_ideas" ? "Driveway ideas board" : "Home care tips board",
    ]),
    about: [
      [
        "Pins",
        "One tall image with alt text, a title, a description of up to 800 characters and a separate tracked link. Manual simulation after approval.",
      ],
      ["Access and cost", access("board", "Pin")],
      [
        "Unavailable",
        "Live publishing, video, carousels, board sections, secret boards, reminders, scheduling, editing, deletion and analytics.",
      ],
    ],
  },
};
export function Simulator({
  network,
  account,
  run,
}: {
  network: Network;
  account: InstagramState;
  run: (action: "connect" | "revoke", handle?: string) => void;
}) {
  const g = guides[network];
  return (
    <section className="card stack">
      <h2>
        <ChannelIcon name={g.icon} />
        {g.title}
        <Pill>Local simulator</Pill>
      </h2>
      <p>{g.intro}</p>
      <div className="stack tight">
        {g.accounts.map(([handle, label]) => {
          const mine = account.handle === handle;
          return (
            <div key={handle} className="inset row between">
              <div className="min-w-0">
                <strong className="block text-sm">{label}</strong>
                <small className="meta">
                  {mine && account.connected
                    ? "Connected @" + handle
                    : "@" + handle}
                </small>
              </div>
              {mine && account.connected ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => run("revoke")}
                >
                  Revoke {g.name} demo
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => run("connect", handle)}
                >
                  {mine ? "Reconnect" : "Connect"} @{handle}
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {account.connected && (
        <p>
          {account.used} of {demoLimit} {g.unit} in the last 24 hours
        </p>
      )}
      <details className="more">
        <summary>{g.summary}</summary>
        <dl className="stack tight text-sm">
          {g.about.map(([term, text]) => (
            <div key={term}>
              <dt className="font-semibold">{term}</dt>
              <dd className="text-[#4d605f]">{text}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
