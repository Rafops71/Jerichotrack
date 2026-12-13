// Uploads the built sanctions index into the Worker's KV namespace (keys "sanc:b0".."sanc:b255" and "sanc:meta").
// Usage: node scripts/upload-sanctions-index.mjs <indexFolder> <accountId> <kvNamespaceId>
// Uses CF_API_TOKEN if set; otherwise relies on a proxy that adds the credential.
import fs from "fs";
import path from "path";
const [dir, account, ns] = process.argv.slice(2);
if (!dir || !account || !ns) { console.error("usage: node upload-sanctions-index.mjs <dir> <accountId> <namespaceId>"); process.exit(1); }
import { execFileSync } from "child_process";
import os from "os";
const files = fs.readdirSync(dir).filter((f) => /^b\d+\.json$/.test(f));
const items = files.map((f) => ({ key: "sanc:" + f.replace(".json", ""), value: fs.readFileSync(path.join(dir, f), "utf8") }));
items.push({ key: "sanc:meta", value: fs.readFileSync(path.join(dir, "meta.json"), "utf8") });
const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${ns}/bulk`;
const tmp = path.join(os.tmpdir(), "sanc-batch.json");
let sent = 0;
for (let i = 0; i < items.length; i += 30) {
  const batch = items.slice(i, i + 30);
  fs.writeFileSync(tmp, JSON.stringify(batch));
  // curl is used on purpose: it honours the environment's HTTPS proxy / credential injection.
  const args = ["-s", "-X", "PUT", url, "-H", "Content-Type: application/json", "--data-binary", "@" + tmp];
  if (process.env.CF_API_TOKEN) args.push("-H", "Authorization: Bearer " + process.env.CF_API_TOKEN);
  const out = execFileSync("curl", args, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  let j = {}; try { j = JSON.parse(out); } catch (e) {}
  if (!j.success) { console.error("FAILED batch", i, out.slice(0, 300)); process.exit(2); }
  sent += batch.length;
}
fs.unlinkSync(tmp);
console.log("uploaded", sent, "keys");
