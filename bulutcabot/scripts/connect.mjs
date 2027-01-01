// Lets the bot read the CRM's upcoming loads: makes a new random token, stores its hash in the
// linked Supabase project (replacing the old one) and gives the token to the bot.
//   cd bulutcabot && npm run connect      (reads the production keys from ../.env)
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const bot = fileURLToPath(new URL("..", import.meta.url));
const crm = fileURLToPath(new URL("../..", import.meta.url));
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key } = process.env;
if (!url?.startsWith("https://") || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL (https) / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set in ../.env");
  process.exit(1);
}
const ref = new URL(url).hostname.split(".")[0];
const token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token).digest("hex");
const run = (cwd, bin, args) => execFileSync(`${cwd}node_modules/.bin/${bin}`, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
try {
  run(crm, "supabase", ["db", "query", `--remote=${ref}`, "--yes",
    `with old as (delete from private.bot_tokens) insert into private.bot_tokens (token_sha256) values ('${hash}')`]);
  console.log(run(bot, "tgcloud", ["run", "tasks/connect", JSON.stringify({ url, key, token })]).replaceAll(token, "***").replaceAll(key, "***"));
} catch (e) {
  // the command line holds the token: print only the tools' own output, without it
  console.error(`${e.stdout ?? ""}${e.stderr ?? ""}`.replaceAll(token, "***").replaceAll(key, "***") || "failed");
  process.exit(1);
}
