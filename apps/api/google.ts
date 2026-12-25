import { z } from "zod";
export function googleIssue(env: Record<string, string | undefined>) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId && !clientSecret) return "missing_both";
  if (!clientId) return "missing_id";
  if (!clientSecret) return "missing_secret";
  if (!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))
    return "invalid_id";
  if (
    /^(mock|example|replace|your[-_])/i.test(clientSecret) ||
    /\s/.test(clientSecret)
  )
    return "invalid_secret";
  return null;
}
export function googleConfig(env: Record<string, string | undefined>) {
  if (googleIssue(env)) return undefined;
  const clientId = env.GOOGLE_CLIENT_ID!.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET!.trim();
  return {
    clientId,
    clientSecret,
    includeGrantedScopes: false,
    prompt: "select_account" as const,
    mapProfileToUser(profile: unknown) {
      const result = z
        .object({ email: z.email(), email_verified: z.literal(true) })
        .safeParse(profile);
      if (!result.success)
        throw new Error("Google did not verify this email address");
      return { emailVerified: true };
    },
  };
}
