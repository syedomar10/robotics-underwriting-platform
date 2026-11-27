import { defineConfig } from "vitest/config";

export default defineConfig({ test: { env: { MARKETPLACE_MODE: "mock", FINANCE_MODE: "mock" } } });
