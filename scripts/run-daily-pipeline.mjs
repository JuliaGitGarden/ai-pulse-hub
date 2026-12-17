import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

// Load .env.local automatically during local runs (in GitHub Actions, env vars come from Secrets)
const envLocalPath = path.join(projectRoot, ".env.local");
if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envLocalPath);
}

const dryRun = process.argv.includes("--dry-run");
const cacheDir = path.join(projectRoot, "node_modules", ".cache");
fs.mkdirSync(cacheDir, { recursive: true });
const tempOut = path.join(
  cacheDir,
  `ai-pulse-daily-${process.pid}-${Date.now()}.cjs`,
);

try {
  await build({
    entryPoints: [
      path.join(projectRoot, "src/lib/ingestion/daily-maintenance.ts"),
    ],
    outfile: tempOut,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    alias: {
      "@": path.join(projectRoot, "src"),
      "server-only": path.join(
        projectRoot,
        "node_modules/server-only/empty.js",
      ),
    },
    logLevel: "silent",
  });

  const mod = await import(pathToFileURL(tempOut).href);
  const summary = await mod.runDailyMaintenance({
    dryRun,
    maxInsertPerRun: 30,
  });

  console.log(JSON.stringify(summary, null, 2));

  if (!summary.ok) {
    process.exitCode = 1;
  }
} finally {
  if (fs.existsSync(tempOut)) {
    fs.unlinkSync(tempOut);
  }
}
