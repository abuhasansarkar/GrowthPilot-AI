import { z } from "zod";
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((x) => x === "true");
const config = z.object({
  APP_ENV: z.enum(["local", "staging", "production"]),
  DEMO_ENABLED: flag,
  LIVE_PUBLISH_ENABLED: flag,
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  DATABASE_URL: z.url({ protocol: /^postgresql$/ }),
  API_URL: z.url({ protocol: /^https?$/ }),
});
export function settings(
  source: Record<string, string | undefined> = process.env,
) {
  const env = config.parse(source);
  if (
    (env.LIVE_PUBLISH_ENABLED &&
      (env.DEMO_ENABLED ||
        env.APP_ENV !== "local" ||
        source.META_TEST_SEND !== "true")) ||
    (env.APP_ENV !== "local" && env.DEMO_ENABLED)
  )
    throw Error("Live access requires isolated local test mode without demos");
  return env;
}
export function demoDestinations(env: ReturnType<typeof settings>) {
  if (env.APP_ENV !== "local" || !env.DEMO_ENABLED || env.LIVE_PUBLISH_ENABLED)
    throw Error("Disabled");
  return [
    "WordPress",
    "Facebook Page",
    "Instagram",
    "LinkedIn",
    "Google Business",
    "Threads",
    "Pinterest",
  ].map((name) => ({
    name,
    mode: "preview only",
    connected: false,
  }));
}
