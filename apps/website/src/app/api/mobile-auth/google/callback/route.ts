import { NextResponse } from "next/server";

const localExpoUrl = "http://localhost:8082";

export function GET(request: Request): NextResponse {
  const requestUrl = new URL(request.url);
  const target = new URL(localExpoUrl);
  target.search = requestUrl.search;
  target.hash = requestUrl.hash;

  const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Returning to Roamenu</title></head>
  <body>
    <p>Returning to Roamenu...</p>
    <script>
      window.location.replace(${JSON.stringify(target.toString())});
    </script>
    <noscript><a href=${JSON.stringify(target.toString())}>Return to Roamenu</a></noscript>
  </body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
