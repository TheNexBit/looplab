/// <reference types="vitest/config" />
import { createReadStream, existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { alphaTab } from "@coderline/alphatab-vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** pdf.js's own resources: character maps, standard fonts, image decoders (WebAssembly). */
const PDFJS = fileURLToPath(new URL("./node_modules/pdfjs-dist/", import.meta.url));
const PDFJS_FOLDERS = ["cmaps", "standard_fonts", "wasm", "iccs"];
const PDFJS_TYPES: Record<string, string> = {
  ".wasm": "application/wasm",
  ".js": "text/javascript",
};

/**
 * Serves pdf.js's resources at `pdfjs/<folder>/` while developing and copies them into the
 * build (see src/features/score/pdf/pdfjs.ts), so scanned and font-light PDFs open too.
 */
function pdfjsResources(): Plugin {
  return {
    name: "looplab-pdfjs-resources",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0] ?? "");
        const [folder = "", name = "", ...rest] = path.split("/").filter(Boolean);
        const file = join(PDFJS, folder, name);
        const plain = name !== "" && !name.startsWith(".") && rest.length === 0;
        if (!PDFJS_FOLDERS.includes(folder) || !plain || !existsSync(file)) {
          return next();
        }
        res.setHeader("Content-Type", PDFJS_TYPES[extname(name)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const folder of PDFJS_FOLDERS) {
        for (const name of readdirSync(join(PDFJS, folder))) {
          this.emitFile({
            type: "asset",
            fileName: `pdfjs/${folder}/${name}`,
            source: readFileSync(join(PDFJS, folder, name)),
          });
        }
      }
    },
  };
}

// Tauri expects a fixed port and must not see Rust sources as frontend changes.
export default defineConfig({
  // alphaTab's drawing worker. No copy of its assets into public\ (the music font is imported
  // where it is used) and no audio worklet: Looplab never plays alphaTab's synthesiser
  plugins: [
    react(),
    tailwindcss(),
    alphaTab({ assetOutputDir: false, audioWorklets: false }),
    pdfjsResources(),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/crates/**"] },
  },
  build: { target: "es2023" },
  test: { environment: "node" },
});
