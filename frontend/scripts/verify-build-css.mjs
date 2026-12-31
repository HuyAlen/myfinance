// Fails the build when a hand-written class is missing from the built stylesheets.
// Vercel once served a cached stylesheet: the build passed and the page lost its colors.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SOURCES = ["app/globals.css", "src/components/family-care/family-care.css"];
const classes = text => new Set([...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.((?:fc|finance)-[a-z0-9-]+)/g)].map(m => m[1]));

const built = readdirSync(".next/static", { recursive: true })
  .filter(file => String(file).endsWith(".css"))
  .map(file => readFileSync(join(".next/static", String(file)), "utf8"))
  .join("\n");

const missing = SOURCES.flatMap(source => [...classes(readFileSync(source, "utf8"))]
  .filter(name => !built.includes(`.${name}`))
  .map(name => `${source}: .${name}`));

if (missing.length) {
  console.error(`Built CSS is missing ${missing.length} rule(s), likely a stale build cache:\n` + missing.join("\n"));
  process.exit(1);
}
console.log("CSS_VERIFY_PASS");
