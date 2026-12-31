// Public facts about the phone app. Everything stays empty until the owner has
// an entry in the stores.
type Env = Record<string, string | undefined>;
const version = (v?: string) =>
  v && /^\d{1,4}(\.\d{1,4}){0,2}$/.test(v) ? v : "0";
const https = (v?: string) =>
  v && URL.canParse(v) && v.startsWith("https://") ? v : null;
export function appSettings(env: Env = process.env) {
  const scheme = env.APP_SCHEME?.trim() || "growthpilot";
  if (
    !/^[a-z][a-z0-9+.-]{2,40}$/.test(scheme) ||
    /^(https?|file|data|javascript)$/.test(scheme)
  )
    throw Error("APP_SCHEME is not a valid app scheme");
  return {
    scheme,
    minimum: {
      ios: version(env.APP_MIN_IOS?.trim()),
      android: version(env.APP_MIN_ANDROID?.trim()),
    },
    stores: {
      ios: https(env.APP_STORE_URL?.trim()),
      android: https(env.PLAY_STORE_URL?.trim()),
    },
  };
}
const area = "/workspace/*";
// Lets iOS and Android open links of this site in the app.
export function appleLinks(env: Env = process.env) {
  const id = env.IOS_APP_ID?.trim() ?? "";
  if (!/^[A-Z0-9]{10}\.[\w.-]{3,150}$/.test(id)) return null;
  return {
    applinks: { details: [{ appIDs: [id], components: [{ "/": area }] }] },
    webcredentials: { apps: [id] },
  };
}
export function androidLinks(env: Env = process.env) {
  const name = env.ANDROID_PACKAGE?.trim() ?? "",
    prints = (env.ANDROID_CERT_SHA256 ?? "")
      .split(",")
      .map((v) => v.trim().toUpperCase())
      .filter((v) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(v));
  if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(name) || !prints.length) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: name,
        sha256_cert_fingerprints: prints,
      },
    },
  ];
}
