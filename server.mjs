// Loads the repo's .env values (Supabase URL/key) at runtime, then starts the Nitro Node server.
import { readFileSync } from "node:fs";

try {
  const text = readFileSync(new URL("./.env", import.meta.url), "utf8");
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.replace(/^['"]|['"]$/g, "");
    if (key && value && process.env[key] === undefined) process.env[key] = value;
  }
} catch {
  // .env is optional: build-time VITE_* values are already inlined in the bundle.
}

await import("./.output/server/index.mjs");
