import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@backscroll/ingest": r("./packages/ingest/src/index.ts"),
      "@backscroll/schema": r("./packages/schema/src/index.ts"),
      "@backscroll/adapters-ig": r("./packages/adapters-ig/src/index.ts"),
      "@backscroll/engine": r("./packages/engine/src/index.ts"),
      "@backscroll/semantic": r("./packages/semantic/src/index.ts"),
      "@backscroll/discover": r("./packages/discover/src/index.ts"),
      "@backscroll/ai": r("./packages/ai/src/index.ts"),
      "@backscroll/sdk": r("./packages/sdk/src/index.ts"),
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "tools/*/test/**/*.test.ts"],
    environment: "node",
  },
});
