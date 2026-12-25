import { probe, workspace } from "../../../../../packages/contracts";
import { z } from "zod";
const routes = {
  ready: probe,
  "demo/harbor": workspace,
  "demo/north": workspace,
  destinations: z.array(
    z.strictObject({
      name: z.string(),
      connected: z.literal(false),
      mode: z.literal("preview only"),
    }),
  ),
};
export async function GET(
  _: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  const { resource } = await params;
  const path =
    resource === "harbor" || resource === "north"
      ? "demo/" + resource
      : resource;
  if (!Object.hasOwn(routes, path)) return new Response(null, { status: 404 });
  try {
    const res = await fetch(
      process.env.API_URL + (path === "ready" ? "/" : "/v1/") + path,
      { cache: "no-store", signal: AbortSignal.timeout(3000) },
    );
    return Response.json(
      routes[path as keyof typeof routes].parse(await res.json()),
      { status: res.status, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return new Response(null, { status: 502 });
  }
}
