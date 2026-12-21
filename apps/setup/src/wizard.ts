export function renderIndexPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ForgeIQ Setup — Register your GitHub App</title>
<style>
  :root { --bg:#0b1220; --panel:#111a2e; --border:#1e2b47; --text:#e6edf7; --muted:#8b9bb8; --accent:#4f8cff; --green:#38d9a9; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); }
  .wrap { max-width:720px; margin:0 auto; padding:48px 24px 80px; }
  h1 { font-size:30px; margin:0 0 8px; } h1 span { color:var(--accent); }
  .sub { color:var(--muted); margin-bottom:32px; }
  .steps { display:flex; flex-direction:column; gap:14px; margin-bottom:32px; }
  .step { display:flex; gap:14px; background:var(--panel); border:1px solid var(--border); border-radius:12px; padding:16px 18px; }
  .num { width:28px; height:28px; border-radius:50%; background:#1a2745; border:1px solid var(--border); display:flex; align-items:center; justify-content:center; font-weight:700; color:var(--accent); flex-shrink:0; }
  .step h3 { margin:0 0 4px; font-size:15px; } .step p { margin:0; font-size:13px; color:var(--muted); }
  .cta { display:inline-block; background:var(--accent); color:#fff; text-decoration:none; font-weight:600; font-size:16px; padding:14px 28px; border-radius:10px; }
  .cta:hover { background:#3d7bef; }
  .note { margin-top:20px; font-size:12px; color:var(--muted); }
  code { font-family:ui-monospace,Consolas,monospace; color:var(--green); }
</style>
</head>
<body>
<div class="wrap">
  <h1>ForgeIQ <span>Setup Wizard</span></h1>
  <p class="sub">Automatically configure your GitHub App using a GitHub App Manifest — no manual settings required.</p>
  <div class="steps">
    <div class="step"><div class="num">1</div><div><h3>Review the permissions</h3><p>The manifest requests ForgeIQ's default scopes: contents/pull-requests/checks write for reviews and fix PRs, plus read access to Dependabot, code-scanning and secret-scanning alerts.</p></div></div>
    <div class="step"><div class="num">2</div><div><h3>Register on GitHub</h3><p>Click below to open GitHub's app creation page pre-filled with the manifest. Pick an app name that isn't taken.</p></div></div>
    <div class="step"><div class="num">3</div><div><h3>Install &amp; finish</h3><p>GitHub redirects back here with credentials. We'll write a ready-to-use <code>.env</code> and link you to install the app on a test repository.</p></div></div>
  </div>
  <a class="cta" href="/manifest">Register a GitHub App &rarr;</a>
  <p class="note">Runs entirely on this machine. Credentials are exchanged server-side and written to <code>.env.setup</code> — never committed.</p>
</div>
</body>
</html>`;
}

export function renderManifestPostPage(state: string, manifestJson: string): string {
  const escaped = manifestJson.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Redirecting to GitHub…</title></head>
<body onload="document.forms[0].submit()">
<p>Redirecting to GitHub to register your app…</p>
<form method="POST" action="https://github.com/settings/apps/new">
  <input type="hidden" name="state" value="${state}">
  <input type="hidden" name="manifest" value="${escaped}">
  <noscript><button type="submit">Continue to GitHub</button></noscript>
</form>
</body></html>`;
}

export function renderSuccessPage(env: string, installUrl: string): string {
  const safeEnv = env.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ForgeIQ Setup — App created</title>
<style>
  :root { --bg:#0b1220; --panel:#111a2e; --border:#1e2b47; --text:#e6edf7; --muted:#8b9bb8; --accent:#4f8cff; --green:#38d9a9; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); }
  .wrap { max-width:720px; margin:0 auto; padding:48px 24px 80px; }
  h1 { color:var(--green); font-size:26px; }
  p { color:var(--muted); }
  .env { background:#0a0f1c; border:1px solid var(--border); border-radius:10px; padding:16px; font-family:ui-monospace,Consolas,monospace; font-size:12px; white-space:pre-wrap; word-break:break-all; color:#c9d6ee; }
  .cta { display:inline-block; background:var(--accent); color:#fff; text-decoration:none; font-weight:600; padding:12px 22px; border-radius:10px; margin-top:8px; }
  ol { color:var(--muted); font-size:14px; } li { margin-bottom:6px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>&#10003; GitHub App created</h1>
  <p>Your ForgeIQ GitHub App is registered. These credentials were written to <code>.env.setup</code> in the server working directory:</p>
  <div class="env">${safeEnv}</div>
  <h3 style="color:var(--text)">Next steps</h3>
  <ol>
    <li><a class="cta" href="${installUrl}" style="display:inline-block">Install the app on a repository</a></li>
    <li>Copy the values from <code>.env.setup</code> into your deployment's secret store.</li>
    <li>Restart your ForgeIQ services so they pick up the new credentials.</li>
    <li>Trigger a webhook or run <code>forgeiq security-sync</code> to verify.</li>
  </ol>
</div>
</body>
</html>`;
}

export function renderErrorPage(message: string): string {
  const safe = message.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Setup error</title>
<style>body{margin:0;font-family:system-ui;background:#0b1220;color:#e6edf7;display:flex;align-items:center;justify-content:center;min-height:100vh}.card{max-width:560px;background:#111a2e;border:1px solid #1e2b47;border-radius:12px;padding:32px}.err{color:#ff6b6b;font-family:ui-monospace,monospace;font-size:13px;white-space:pre-wrap}</style>
</head><body><div class="card"><h2 style="color:#ff6b6b">Setup failed</h2><div class="err">${safe}</div><p><a href="/" style="color:#4f8cff">&larr; Back to setup</a></p></div></body></html>`;
}
