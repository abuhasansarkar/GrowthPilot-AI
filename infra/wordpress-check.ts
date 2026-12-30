// Runs the WordPress adapter against a real, disposable WordPress on this computer.
// It never contacts another site. Containers and data are removed at the end.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { request } from "node:http";
import sharp from "sharp";
import {
  catalog,
  inspectPost,
  deliver,
  respond,
  WpError,
  type Transport,
} from "../packages/providers/wordpress";
import { blocks, type Item } from "../packages/contracts/studio";
const name = "gpwp-" + randomBytes(4).toString("hex");
const secret = () => randomBytes(18).toString("hex");
const db = secret();
const docker = (...args: string[]) =>
  execFileSync("docker", args, { stdio: ["ignore", "pipe", "pipe"] })
    .toString()
    .trim();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function retry(label: string, run: () => unknown) {
  for (let i = 0; i < 60; i++) {
    try {
      return await run();
    } catch {
      await pause(1000);
    }
  }
  throw Error(label + " did not start");
}
async function main() {
  try {
    docker("network", "create", name);
    docker(
      ...["run", "-d", "--name", name + "-db", "--network", name],
      ...["-e", "MARIADB_DATABASE=wp", "-e", "MARIADB_USER=wp"],
      ...["-e", "MARIADB_PASSWORD=" + db],
      ...["-e", "MARIADB_RANDOM_ROOT_PASSWORD=1", "mariadb:11.8"],
    );
    const env = [
      ...["-e", "WORDPRESS_DB_HOST=" + name + "-db"],
      ...["-e", "WORDPRESS_DB_USER=wp", "-e", "WORDPRESS_DB_NAME=wp"],
      ...["-e", "WORDPRESS_DB_PASSWORD=" + db],
      // Application Passwords need HTTPS unless the site is marked as local.
      ...[
        "-e",
        "WORDPRESS_CONFIG_EXTRA=define('WP_ENVIRONMENT_TYPE','local');define('WP_HTTP_BLOCK_EXTERNAL',true);",
      ],
    ];
    docker(
      ...["run", "-d", "--name", name, "--network", name],
      ...["-p", "127.0.0.1::80", ...env, "wordpress:php8.3-apache"],
    );
    const port = Number(docker("port", name, "80/tcp").split(":").at(-1));
    const site = "http://127.0.0.1:" + port;
    const wp = (...args: string[]) =>
      docker(
        ...["run", "--rm", "--network", name, "--volumes-from", name],
        ...["--user", "33:33", ...env, "wordpress:cli-php8.3", "wp", ...args],
      );
    await retry("Database", () => wp("db", "check"));
    wp(
      ...["core", "install", "--url=" + site, "--title=Staging check"],
      ...["--admin_user=site_admin", "--admin_password=" + secret()],
      ...["--admin_email=admin@example.test", "--skip-email"],
    );
    wp("rewrite", "structure", "/%postname%/", "--hard");
    const user = (login: string, role: string) => {
      const id = wp(
        ...["user", "create", login, login + "@example.test"],
        ...["--role=" + role, "--user_pass=" + secret(), "--porcelain"],
      );
      const password = wp(
        ...["user", "application-password", "create", id, "check"],
        "--porcelain",
      );
      return { id: Number(id), login, password };
    };
    const author = user("draft_author", "author");
    const call =
      (who: { login: string; password: string }): Transport =>
      (path, payload) =>
        new Promise((resolve, reject) => {
          const binary = Buffer.isBuffer(payload);
          const data = binary ? payload : payload && JSON.stringify(payload);
          const req = request(
            {
              host: "127.0.0.1",
              signal: AbortSignal.timeout(15000),
              port,
              path: "/wp-json/wp/v2/" + path,
              method: data ? "POST" : "GET",
              headers: {
                Authorization:
                  "Basic " +
                  Buffer.from(who.login + ":" + who.password).toString(
                    "base64",
                  ),
                ...(data
                  ? {
                      "Content-Type": binary ? "image/png" : "application/json",
                      "Content-Length": Buffer.byteLength(data),
                    }
                  : {}),
                ...(binary
                  ? {
                      "Content-Disposition":
                        'attachment; filename="growthpilot.png"',
                    }
                  : {}),
              },
            },
            (res) => respond(res, resolve, reject),
          );
          req.on("error", reject);
          req.end(data);
        });
    const api = call(author);
    await retry("WordPress", () => api("users/me"));
    const list = await catalog(site, api);
    assert.equal(list.author.id, author.id);
    assert.equal(list.categories.length, 1);
    const item: Item = {
      channel: "WordPress",
      date: "2030-01-08",
      title: "Driveway cleaning & care — what's next?",
      description: "Ask what's included & what isn't.",
      excerpt: "Ask what's included & what isn't.",
      slug: "driveway-cleaning-care",
      outline: ["Before you book"],
      blocks: blocks(
        "It's your driveway. \"Edges\" & paths [too]?\nCheck both.\n\nBefore you book\nAsk what's included.\n\n¿Cuándo? Después — sí.",
      ),
      claimSourceMap: { service: "00000000-0000-4000-8000-000000000001" },
      sourceVersion: 1,
      assetIds: [],
      cta: "https://example.com/quote?utm_source=wordpress&utm_medium=article",
      source: "https://example.com/driveways",
      warnings: [],
      graphic: null,
      language: "English",
      tone: "Helpful",
      variation: 0,
      short: false,
    };
    const target = {
      site,
      author: list.author,
      category: list.categories[0]!,
      tag: null,
    };
    const steps: string[] = [];
    const step = async (label: string, run: () => Promise<void>) => {
      await run();
      steps.push(label);
      console.log("PASS " + label);
    };
    const refuse = (status: WpError["status"], run: Promise<unknown>) =>
      assert.rejects(run, (e) => e instanceof WpError && e.status === status);
    await step("creates a private draft with the approved text", async () => {
      const remote = await deliver(api, target, item);
      const saved = (await api("posts/" + remote.id + "?context=edit")) as {
        status: string;
      };
      assert.equal(saved.status, "draft");
      // Signed-out visitors cannot read the draft.
      const open = await fetch(site + "/wp-json/wp/v2/posts/" + remote.id);
      assert.equal(open.status, 401);
    });
    await step("refuses a second draft with the same slug", () =>
      refuse("conflict", deliver(api, target, item)),
    );
    const png = await sharp({
      create: { width: 1200, height: 630, channels: 3, background: "#236860" },
    })
      .png()
      .toBuffer();
    const pictured: Item = {
      ...item,
      slug: "driveway-photo",
      graphic: {
        photo: "00000000-0000-4000-8000-000000000002",
        logo: null,
        color: "#123456",
        alt: "The owner's driveway & path",
        x: 50,
        y: 50,
        zoom: 1,
        layout: "wide",
      },
    };
    await step("uploads the photo with its alt text", async () => {
      const remote = await deliver(api, target, pictured, undefined, png);
      assert.ok(Number(remote.media) > 0);
    });
    await step("detects an edit made in WordPress", async () => {
      const edited = { ...item, slug: "edited-draft" };
      const remote = await deliver(api, target, edited);
      wp("post", "update", String(remote.id), "--post_title=Changed by hand");
      await refuse("conflict", deliver(api, target, edited, remote));
    });
    await step(
      "recovers the same draft and published article with GET requests only",
      async () => {
        const saved = { ...item, slug: "read-back" };
        const draft = await deliver(api, target, saved);
        const readOnly: Transport = async (path, data) => {
          assert.equal(data, undefined);
          return api(path);
        };
        assert.equal(
          (await inspectPost(readOnly, target, saved, draft)).status,
          "draft",
        );
        const live = await deliver(api, target, saved, draft);
        const found = await inspectPost(readOnly, target, saved, draft);
        assert.equal(found.status, "published");
        assert.equal(found.remote.link, live.link);
        assert.equal(found.remote.id, draft.id);
        wp(
          "post",
          "update",
          String(live.id),
          "--post_title=Changed after publish",
        );
        await refuse("conflict", inspectPost(readOnly, target, saved, draft));
      },
    );
    await step("publishes only the reviewed draft", async () => {
      const final = { ...item, slug: "final-draft" };
      const remote = await deliver(api, target, final);
      const done = await deliver(api, target, final, remote);
      assert.equal(done.id, remote.id);
    });
    await step("refuses an administrator and a reader", async () => {
      await refuse(
        "paused",
        catalog(site, call(user("second_admin", "administrator"))),
      );
      await refuse("paused", catalog(site, call(user("reader", "subscriber"))));
    });
    await step("stops after the password is revoked", async () => {
      wp("user", "application-password", "delete", String(author.id), "--all");
      await refuse("paused", deliver(api, target, { ...item, slug: "late" }));
    });
    console.log(
      steps.length + " checks passed on WordPress " + wp("core", "version"),
    );
  } finally {
    for (const id of [name, name + "-db"])
      try {
        docker("rm", "-f", "-v", id);
      } catch {
        /* Not started. */
      }
    try {
      docker("network", "rm", name);
    } catch {
      /* Not created. */
    }
  }
}
main().catch((e) => {
  // A child-process error can embed generated credentials in the command,
  // stack or stderr. Keep the diagnostic independent of those values.
  const failure = e as { status?: unknown; stderr?: unknown; code?: unknown };
  if ("stderr" in failure || failure.code === "ENOENT") {
    const exit =
      typeof failure.status === "number" ? failure.status : "unavailable";
    console.error("Local WordPress Docker command failed. Exit status", exit);
  } else {
    console.error(
      "Local WordPress check failed.",
      e instanceof Error ? e.name : "Unknown error",
    );
  }
  process.exitCode = 1;
});
