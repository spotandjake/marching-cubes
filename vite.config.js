import { defineConfig } from "vite";

/** @type {import('vite').UserConfig} */
const config = {
  base: "./",
  root: "./",
  appType: "spa",
  plugins: [],
  build: {
    outDir: "./dist",
    emptyOutDir: true,
  },
};

export default defineConfig(config);
