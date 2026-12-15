import { defineConfig } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "typescript-eslint";
export default defineConfig([
  ...next,
  { files: ["**/*.ts","**/*.tsx"], plugins: { "@typescript-eslint": ts.plugin },
    rules: { "@typescript-eslint/no-unused-vars": ["error", { "caughtErrors": "none", "argsIgnorePattern": "^_" }] } }
]);
