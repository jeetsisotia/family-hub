// Build-time only. Node 24's bundled TypeScript transformer is not a web dependency.
import { stripTypeScriptTypes } from "node:module";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const source = await readFile(new URL("./qrcodegen.ts", import.meta.url), "utf8");
const hash = createHash("sha256").update(source).digest("hex");
const output = stripTypeScriptTypes(source, { mode: "transform", sourceMap: false });
const license = source.slice(0, source.indexOf('"use strict"'));
if (!license.includes("Copyright (c) Project Nayuki") || !license.includes("MIT License")) throw new Error("The upstream license must be retained.");
await mkdir(new URL("../../web/vendor/", import.meta.url), { recursive: true });
await writeFile(new URL("../../web/vendor/qrcodegen.mjs", import.meta.url),
  `// Generated from tools/vendor/qrcodegen.ts; SHA-256 ${hash}.\n` + license + output + "\nexport { qrcodegen };\nexport const { QrCode, QrSegment } = qrcodegen;\n");
console.log(`QR generator built from pinned source ${hash}.`);
