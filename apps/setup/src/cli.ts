import { createSetupServer } from "./server.js";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`);
  }
  return value;
}

const port = envInt("PORT", 3000);
const host = process.env.HOST ?? "0.0.0.0";
const publicUrl = process.env.SETUP_PUBLIC_URL ?? `http://localhost:${port}`;

const server = createSetupServer({
  publicUrl,
  ...(process.env.SETUP_APP_NAME_PREFIX ? { namePrefix: process.env.SETUP_APP_NAME_PREFIX } : {}),
  ...(process.env.SETUP_WEBHOOK_URL ? { webhookUrl: process.env.SETUP_WEBHOOK_URL } : {})
});

server.listen(port, host, () => {
  console.log(`ForgeIQ setup wizard listening at ${publicUrl}`);
  console.log("Open the URL above, click 'Register a GitHub App', and follow the prompts.");
  if (!process.env.SETUP_GITHUB_CLIENT_ID || !process.env.SETUP_GITHUB_CLIENT_SECRET) {
    console.warn(
      "NOTE: SETUP_GITHUB_CLIENT_ID / SETUP_GITHUB_CLIENT_SECRET are not set — the manifest " +
      "conversion step will fail until you create a GitHub App for this wizard (docs/GITHUB-APP-SETUP.md)."
    );
  }
});
