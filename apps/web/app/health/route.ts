export async function GET() {
  try {
    return await fetch(process.env.API_URL + "/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
