// Local inbox only. Production needs a verified transactional sender.
export async function sendMail(to: string, subject: string, text: string) {
  if (process.env.APP_ENV !== "local")
    throw Error("Configure a verified mail provider first");
  const response = await fetch("http://127.0.0.1:58025/api/v1/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Name: "GrowthPilot", Email: "accounts@growthpilot.test" },
      To: [{ Email: to }],
      Subject: subject,
      Text: text,
    }),
  });
  if (!response.ok) throw Error("Local inbox unavailable");
}
