import { defineConfig } from "vite";
import fs from "node:fs";

export default defineConfig(({ command }) => ({
    base: command === "build" ? "/radio-player/" : "/",
    // jSquash loads its .wasm with new URL(..., import.meta.url); Vite's dev
    // pre-bundling would move the JS away from the .wasm and break that.
    optimizeDeps: { exclude: ["@jsquash/webp"] },

    server: command === "serve"
        ? {
            host: true,
            https: {
                key: fs.readFileSync("certs/tmp-key.pem"),
                cert: fs.readFileSync("certs/tmp.pem"),
            },
        }
        : undefined
}));
