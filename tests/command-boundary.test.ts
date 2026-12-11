import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PROVIDER_COMMANDS, isProviderCommandName } from "../src/index.js";

describe("command-service boundary", () => {
  it("defines command contracts without owning a CLI or API transport", async () => {
    const packagePath = fileURLToPath(new URL("../package.json", import.meta.url));
    const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as Record<string, unknown>;

    expect(PROVIDER_COMMANDS).toEqual([
      "provider.list",
      "provider.health",
      "provider.discover",
      "provider.capabilities",
      "provider.models",
      "provider.select",
      "provider.diagnostics",
      "provider.execute"
    ]);
    expect(isProviderCommandName("provider.discover")).toBe(true);
    expect(isProviderCommandName("ollama.discover")).toBe(false);
    expect(packageJson).not.toHaveProperty("bin");
    expect(packageJson.scripts).not.toHaveProperty("start");
  });
});
