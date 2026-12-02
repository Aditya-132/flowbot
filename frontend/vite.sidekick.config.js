import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Build the public marketing-site widget separately from the /app bundle.
export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: "src/sidekick-embed.jsx",
      name: "FlowBotSidekick",
      formats: ["iife"],
      fileName: () => "sidekick-widget.js",
    },
    outDir: "dist",
    emptyOutDir: false,
    cssCodeSplit: false,
    minify: true,
  },
});
