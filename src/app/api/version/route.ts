// Returns the build id of the deployment that answers this request. The app compares it with the
// id baked into its own bundle: if they differ, the screen is from an older deploy and its saved
// server-action ids no longer exist on the server (sales would fail until a reload).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ v: process.env.APP_BUILD_ID ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
