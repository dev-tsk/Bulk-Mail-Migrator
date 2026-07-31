/**
 * Post-processes orval-generated files to fix two issues:
 *
 * 1. orval v8.23 generates zod v4 API calls (zod.int(), zod.uuid()) but uses
 *    `import * as zod from 'zod'` (v3 package root). We patch the import to
 *    `zod/v4` which exposes the v4 API while still being served from the
 *    same installed zod@3.25.x package via its subpath export.
 *
 * 2. orval appends `export * from './generated/types'` to the index.ts barrel,
 *    which creates duplicate-export conflicts because generated/api.ts already
 *    re-exports those names. We strip that line.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const apiZodSrc = resolve(__dirname, "..", "api-zod", "src");

// ── Fix 1: patch zod import in generated/api.ts ─────────────────────────────
const apiTs = resolve(apiZodSrc, "generated", "api.ts");
let apiContent = readFileSync(apiTs, "utf8");
apiContent = apiContent.replace(/from 'zod'/g, "from 'zod/v4'");
writeFileSync(apiTs, apiContent, "utf8");
console.log("✔ Patched zod import → zod/v4 in", apiTs);

// ── Fix 2: remove duplicate types barrel from index.ts ───────────────────────
const indexTs = resolve(apiZodSrc, "index.ts");
let indexContent = readFileSync(indexTs, "utf8");
indexContent = indexContent
  .split("\n")
  .filter((line) => !line.includes("'./generated/types'") && !line.includes('"./generated/types"'))
  .join("\n");
writeFileSync(indexTs, indexContent, "utf8");
console.log("✔ Removed duplicate types re-export from", indexTs);
