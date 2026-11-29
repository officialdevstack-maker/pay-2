export const dynamic = 'force-static';

const html = `<!doctype html>
<html lang="en-NG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Offline · Spurs Pay</title>
<style>
  :root { color-scheme: light dark; --bg:#f5f7fa; --fg:#0f1b2d; --muted:#5b6678; --primary:#0b6e6e; --on:#ffffff; }
  @media (prefers-color-scheme: dark) { :root { --bg:#09111e; --fg:#e9eef6; --muted:#93a0b5; --primary:#3fc1b7; --on:#06201e; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100dvh; display:flex; flex-direction:column; align-items:center; justify-content:center;
    gap:12px; padding:20px; text-align:center; background:var(--bg); color:var(--fg);
    font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  h1 { margin:0; font-size:1.5rem; line-height:2rem; font-weight:500; }
  p { margin:0; max-width:28rem; color:var(--muted); font-size:.875rem; line-height:1.25rem; }
  a { margin-top:12px; display:inline-flex; align-items:center; justify-content:center; height:44px; padding:0 20px;
    border-radius:12px; background:var(--primary); color:var(--on); font-weight:500; text-decoration:none; }
  a:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
</style>
</head>
<body>
<main>
  <h1>You appear to be offline.</h1>
  <p>We can't show your payments or balance without a connection. Reconnect and try again.</p>
  <a href="/">Try again</a>
</main>
</body>
</html>`;

export function GET() {
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
  });
}
