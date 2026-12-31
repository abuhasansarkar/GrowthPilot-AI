// Next.js holds no mail login. The API checks who is asking and sends the email.
const passed = ["authorization", "cookie", "idempotency-key", "origin"];
export async function POST(request: Request) {
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const name of passed) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const answer = await fetch(process.env.API_URL + "/v1/emails", {
      method: "POST",
      headers,
      body: await request.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(60000),
    });
    const retry = answer.headers.get("retry-after");
    return Response.json(await answer.json(), {
      status: answer.status,
      headers: {
        "Cache-Control": "private, no-store",
        ...(retry ? { "Retry-After": retry } : {}),
      },
    });
  } catch {
    return Response.json(
      {
        statusCode: 502,
        code: "server_error",
        retryable: false,
        message:
          "The server did not answer. Check whether the email arrived before you send it again.",
      },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
