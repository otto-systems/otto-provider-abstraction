import type { ProviderDiagnostic, ProviderDiagnosticsReport, ProviderDiscoveryResult } from "../contracts/provider.js";

export function buildProviderDiagnosticsReport(
  snapshot: ProviderDiscoveryResult,
  providerId?: string
): ProviderDiagnosticsReport {
  const providers = snapshot.providers.filter((provider) => !providerId || provider.id === providerId);
  const diagnostics = snapshot.diagnostics.filter((diagnostic) => !providerId || diagnostic.providerId === providerId);
  const capabilityCount = new Set(providers.flatMap((provider) => provider.capabilities)).size;
  const blockers = buildBlockers(providers.map((provider) => provider.id), diagnostics, capabilityCount);
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      providerCount: providers.length,
      healthy: providers.filter((provider) => provider.health.status === "healthy").length,
      degraded: providers.filter((provider) => provider.health.status === "degraded").length,
      unreachable: providers.filter((provider) => provider.health.status === "unreachable").length,
      capabilityCount
    },
    diagnostics,
    observability: {
      component: "opal",
      events: providers.map((provider) => ({
        type: "provider.health" as const,
        providerId: provider.id,
        status: provider.health.status,
        latencyMs: provider.health.latencyMs,
        capabilities: provider.capabilities
      }))
    },
    debug: {
      command: "provider.diagnostics",
      status: diagnostics.length > 0 ? "completed-with-failures" : "completed",
      failures: diagnostics
    },
    releaseReadiness: {
      ready: blockers.length === 0,
      recommendation: blockers.length === 0
        ? "READY FOR PROVIDER ROUTING"
        : "ADDITIONAL PROVIDER CONFIGURATION REQUIRED",
      blockers
    }
  };
}

function buildBlockers(
  providerIds: string[],
  diagnostics: ProviderDiagnostic[],
  capabilityCount: number
): string[] {
  const blockers: string[] = [];
  if (providerIds.length === 0) blockers.push("No AI provider is configured or installed.");
  if (capabilityCount === 0) blockers.push("No executable provider capability is currently available.");
  for (const diagnostic of diagnostics) {
    if (diagnostic.category === "authentication") blockers.push(`Provider authentication failed: ${diagnostic.providerId}.`);
    if (diagnostic.category === "network") blockers.push(`Provider is unreachable: ${diagnostic.providerId}.`);
  }
  return [...new Set(blockers)];
}
