import { describe, expect, it } from "vitest";
import { discoverEnvironmentRegistrations } from "../src/index.js";

describe("environment discovery", () => {
  it("normalizes configured OpenAI-compatible, Anthropic, and Azure providers", async () => {
    const registrations = await discoverEnvironmentRegistrations({
      OPENROUTER_BASE_URL: "https://openrouter.example.test/api/v1",
      OPENROUTER_API_KEY: "router-secret",
      ANTHROPIC_API_KEY: "anthropic-secret",
      AZURE_OPENAI_ENDPOINT: "https://azure.example.test",
      AZURE_OPENAI_API_KEY: "azure-secret",
      AZURE_OPENAI_DEPLOYMENTS: "gpt-4o, text-embedding-3-large",
      PATH: ""
    }, { detectInstalled: false });

    expect(registrations.map((entry) => entry.providerId).sort()).toEqual([
      "anthropic",
      "azure-openai",
      "openrouter"
    ]);
    expect(registrations.find((entry) => entry.providerId === "azure-openai")?.deploymentIds).toEqual([
      "gpt-4o",
      "text-embedding-3-large"
    ]);
  });

  it("supports explicit local probing without creating vendor command surfaces", async () => {
    const registrations = await discoverEnvironmentRegistrations(
      { PATH: "" },
      { includeLocalDefaults: true, detectInstalled: false }
    );

    expect(registrations).toHaveLength(4);
    expect(registrations.every((entry) => entry.kind === "openai-compatible")).toBe(true);
    expect(registrations.every((entry) => entry.origins.includes("local"))).toBe(true);
  });
});
