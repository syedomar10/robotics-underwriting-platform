/**
 * Repeatable image workflow. Two modes:
 *
 *   npm run catalogue:images -- --probe
 *     Visits each product's official page once (honouring robots.txt, 1 s apart, never bypassing blocks) and records the
 *     page's preview image URL in data/image-candidates.json. It downloads NOTHING. Use the list to ask the manufacturer
 *     for permission (see IMAGES.md).
 *
 *   npm run catalogue:images -- --register <file> --product <id[,id]> --credit "<holder>" --license "<licence or permission ref>" \
 *       --source <page url> --rights manufacturer_media|open_license [--scope model|family] [--role hero|application|detail] [--note "..."]
 *     Copies a file you are entitled to use into public/images/robots/, checks its size and registers it with provenance in
 *     data/images.json. Refuses unknown products, tiny images and missing rights information.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { views } from "../src/catalogue";
import { imageSize } from "./validate-catalogue";

const root = join(__dirname, "..");
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = "marketplace-catalogue-check/1.0 (hackathon demo)";

async function robotsAllows(url: string, cache: Map<string, string>): Promise<boolean> {
  const { origin, pathname } = new URL(url);
  if (!cache.has(origin)) {
    try { const r = await fetch(`${origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000) }); cache.set(origin, r.ok ? await r.text() : ""); } catch { cache.set(origin, ""); }
  }
  let applies = false;
  const disallowed: string[] = [];
  for (const line of (cache.get(origin) ?? "").split(/\r?\n/)) {
    const ua = /^\s*user-agent:\s*(.*)$/i.exec(line);
    if (ua) applies = ua[1]?.trim() === "*";
    const d = /^\s*disallow:\s*(\S+)/i.exec(line);
    if (applies && d?.[1]) disallowed.push(d[1]);
  }
  return !disallowed.some((p) => (p === "/" ? true : pathname.startsWith(p)));
}

async function probe() {
  const cache = new Map<string, string>();
  const out: Record<string, { page: string; status: string; candidate?: string; checkedOn: string }> = {};
  const today = new Date().toISOString().slice(0, 10);
  for (const v of views.filter((x) => !x.demo && x.officialPageUrl)) {
    const page = v.officialPageUrl as string;
    if (!(await robotsAllows(page, cache))) { out[v.id] = { page, status: "skipped: robots.txt disallows automated access", checkedOn: today }; continue; }
    try {
      const r = await fetch(page, { headers: { "user-agent": UA, "accept-language": "en" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
      const html = await r.text();
      const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html)?.[1];
      out[v.id] = { page, status: r.ok ? (og ? "candidate found" : "no preview image on page") : `HTTP ${r.status}`, candidate: og ? new URL(og, page).toString() : undefined, checkedOn: today };
    } catch (e) {
      out[v.id] = { page, status: `unreachable: ${(e as Error).message}`, checkedOn: today };
    }
    await sleep(1000);
  }
  writeFileSync(join(root, "data", "image-candidates.json"), JSON.stringify({ note: "Candidate official images. Not downloaded. Usage permission is required before storing any of them.", candidates: out }, null, 2) + "\n");
  console.log(`Probed ${Object.keys(out).length} pages -> data/image-candidates.json`);
}

function register() {
  const file = arg("register");
  const ids = (arg("product") ?? "").split(",").filter(Boolean);
  const credit = arg("credit");
  const license = arg("license");
  const source = arg("source");
  const rights = arg("rights");
  const need = { file, product: ids.length ? "x" : undefined, credit, license, source, rights };
  const missing = Object.entries(need).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Missing: ${missing.join(", ")}`);
  if (!["manufacturer_media", "open_license"].includes(rights as string)) throw new Error("--rights must be manufacturer_media or open_license (terms_unverified is not accepted)");
  if (!existsSync(file as string)) throw new Error(`File not found: ${file}`);
  for (const id of ids) if (!views.some((v) => v.id === id)) throw new Error(`Unknown product ${id}`);
  const size = imageSize(file as string);
  if (!size || size.width < 640) throw new Error(`Image too small or unreadable (${size?.width ?? "?"} px wide, need 640)`);
  const name = basename(file as string).toLowerCase().replace(/[^a-z0-9.]+/g, "-");
  copyFileSync(file as string, join(root, "public", "images", "robots", name));
  const regPath = join(root, "data", "images.json");
  const reg = JSON.parse(readFileSync(regPath, "utf8")) as { images: Record<string, unknown>[]; assignments: Record<string, unknown>[] };
  const id = name.replace(/\.[a-z]+$/, "");
  if (!reg.images.some((i) => i.id === id)) {
    reg.images.push({ id, file: name, alt: arg("alt") ?? `${ids[0]} product photograph`, credit, license, sourceUrl: source, retrievedOn: new Date().toISOString().slice(0, 10), rights, rightsNote: arg("note") });
  }
  reg.assignments.push({ image: id, scope: arg("scope") ?? "model", role: arg("role") ?? "hero", products: ids });
  writeFileSync(regPath, JSON.stringify(reg, null, 2) + "\n");
  console.log(`Registered ${name} (${size.width}x${size.height}) for ${ids.join(", ")}. Run npm run catalogue:validate.`);
}

if (process.argv.includes("--probe")) probe();
else if (process.argv.includes("--register")) register();
else console.log("Use --probe or --register <file> (see the header of this script).");
