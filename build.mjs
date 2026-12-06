import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

if (!supabaseUrl) throw new Error("Falta configurar SUPABASE_URL.");
if (!publishableKey) throw new Error("Falta configurar SUPABASE_PUBLISHABLE_KEY.");

let parsedUrl;
try {
  parsedUrl = new URL(supabaseUrl);
} catch {
  throw new Error("SUPABASE_URL no es una URL válida.");
}

if (parsedUrl.protocol !== "https:") {
  throw new Error("SUPABASE_URL debe usar HTTPS.");
}
if (/[\r\n]/.test(publishableKey)) {
  throw new Error("SUPABASE_PUBLISHABLE_KEY no es válida.");
}

const cycle = Number(process.env.PROA_CYCLE || "2026");
if (!Number.isSafeInteger(cycle) || cycle < 2020 || cycle > 2100) {
  throw new Error("PROA_CYCLE debe ser un año válido.");
}

const outputDirectory = resolve("dist");
await mkdir(outputDirectory, { recursive: true });

for (const file of ["index.html", "app.js", "styles.css"]) {
  await copyFile(resolve(file), resolve(outputDirectory, file));
}

const publicConfig = {
  url: parsedUrl.origin,
  publishableKey,
  cycle
};
await writeFile(
  resolve(outputDirectory, "config.js"),
  `window.PROA_SUPABASE_CONFIG = Object.freeze(${JSON.stringify(publicConfig)});\n`,
  "utf8"
);

console.log("Sitio generado en dist/.");
