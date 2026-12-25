import { z } from "zod";
export function googleConfig(env: Record<string, string | undefined>) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (
    !clientId ||
    !clientSecret ||
    !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
    /^(mock|example|replace|your[-_])/i.test(clientSecret)
  )
    return undefined;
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
