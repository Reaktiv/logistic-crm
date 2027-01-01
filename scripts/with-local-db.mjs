// Runs a command against the local Supabase instead of the live one: every LOCAL_X in .env is passed as X.
// Usage: node scripts/with-local-db.mjs <command> [args]
import { spawn } from "node:child_process";

process.loadEnvFile(".env");
const env = { ...process.env };
for (const [name, value] of Object.entries(process.env)) if (name.startsWith("LOCAL_")) env[name.slice(6)] = value;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(env.LOCAL_NEXT_PUBLIC_SUPABASE_URL ?? "")) {
  console.error("LOCAL_NEXT_PUBLIC_SUPABASE_URL in .env must be the local Supabase address");
  process.exit(1);
}
const [command, ...args] = process.argv.slice(2);
const child = spawn(command, args, { stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
