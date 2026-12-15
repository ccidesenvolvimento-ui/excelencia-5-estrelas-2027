import manifest from "../manifest";

export const dynamic = "force-static";

export function GET() {
  return new Response(
    JSON.stringify(manifest()),
    {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
      },
    }
  );
}
