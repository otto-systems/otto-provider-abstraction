export const PROVIDER_COMMANDS = [
  "provider.list",
  "provider.health",
  "provider.discover",
  "provider.capabilities",
  "provider.models",
  "provider.select",
  "provider.diagnostics",
  "provider.execute"
] as const;

export type ProviderCommandName = (typeof PROVIDER_COMMANDS)[number];

export function isProviderCommandName(value: string): value is ProviderCommandName {
  return (PROVIDER_COMMANDS as readonly string[]).includes(value);
}
