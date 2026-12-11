import type { FetchLike } from "../contracts/adapter.js";
import { ProviderRequestError } from "../contracts/errors.js";

export async function requestJson(
  fetcher: FetchLike,
  providerId: string,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; payload: unknown }> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      signal: combineSignals(init.signal, timeoutMs)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ProviderRequestError(`Provider request failed: ${message}`, providerId);
  }

  const text = await response.text();
  let payload: unknown = {};
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new ProviderRequestError(
          `Provider returned HTTP ${response.status} with an invalid response body`,
          providerId,
          response.status
        );
      }
      throw new ProviderRequestError("Provider returned an invalid JSON response", providerId, response.status);
    }
  }

  if (!response.ok) {
    const detail = readProviderMessage(payload);
    throw new ProviderRequestError(
      detail ? `Provider returned HTTP ${response.status}: ${detail}` : `Provider returned HTTP ${response.status}`,
      providerId,
      response.status
    );
  }

  return { status: response.status, payload };
}

export function bearerHeaders(credential?: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    "content-type": "application/json",
    ...(credential ? { authorization: `Bearer ${credential}` } : {}),
    ...extra
  };
}

export function elapsedSince(startedAt: number): number {
  return Math.max(0, Date.now() - startedAt);
}

function readProviderMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const record = payload as Record<string, unknown>;
  const error = record["error"];
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  if (typeof record["message"] === "string") return record["message"];
  return undefined;
}

function combineSignals(existing: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!existing) return timeout;
  return AbortSignal.any([existing, timeout]);
}
