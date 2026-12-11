export class OpalError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly providerId?: string
  ) {
    super(message);
    this.name = "OpalError";
  }
}

export class ProviderRequestError extends OpalError {
  constructor(message: string, providerId: string, readonly status?: number) {
    super(message, "provider-request-failed", providerId);
    this.name = "ProviderRequestError";
  }
}

export class NoProviderMatchError extends OpalError {
  constructor(message: string) {
    super(message, "no-provider-match");
    this.name = "NoProviderMatchError";
  }
}

export class InvalidProviderConfigurationError extends OpalError {
  constructor(message: string, providerId?: string) {
    super(message, "invalid-provider-configuration", providerId);
    this.name = "InvalidProviderConfigurationError";
  }
}
