import { TaskFiError, ErrorCode } from "./errors.js";

interface RequestOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  body?: Record<string, unknown>;
  formData?: FormData;
  query?: Record<string, string | undefined>;
}

function statusToErrorCode(
  status: number,
): (typeof ErrorCode)[keyof typeof ErrorCode] {
  switch (status) {
    case 400:
      return ErrorCode.VALIDATION_ERROR;
    case 401:
      return ErrorCode.NOT_AUTHENTICATED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    case 429:
      return ErrorCode.RATE_LIMITED;
    default:
      return status >= 500 ? ErrorCode.SERVER_ERROR : ErrorCode.NETWORK_ERROR;
  }
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private token: string | null = null;

  constructor(baseUrl: string, fetchImpl?: typeof globalThis.fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  setToken(token: string): void {
    this.token = token;
  }

  clearToken(): void {
    this.token = null;
  }

  async request<T>(options: RequestOptions): Promise<T> {
    const url = this.buildUrl(options.path, options.query);
    const headers: Record<string, string> = {};

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    let body: string | FormData | undefined;

    if (options.formData) {
      body = options.formData;
      // Let the runtime set Content-Type with boundary for multipart
    } else if (options.body) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    let response: Response;

    try {
      response = await this.fetchImpl(url, {
        method: options.method,
        headers,
        body,
      });
    } catch (err) {
      throw new TaskFiError(
        `Network request failed: ${err instanceof Error ? err.message : String(err)}`,
        ErrorCode.NETWORK_ERROR,
      );
    }

    // Retry once on 429
    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const waitMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : 5000;
      await sleep(Number.isNaN(waitMs) ? 5000 : waitMs);

      try {
        response = await this.fetchImpl(url, {
          method: options.method,
          headers,
          body,
        });
      } catch (err) {
        throw new TaskFiError(
          `Network request failed on retry: ${err instanceof Error ? err.message : String(err)}`,
          ErrorCode.NETWORK_ERROR,
        );
      }
    }

    if (!response.ok) {
      let errorBody: { error?: string; details?: unknown } | undefined;
      try {
        errorBody = (await response.json()) as {
          error?: string;
          details?: unknown;
        };
      } catch {
        // Response body is not JSON
      }

      throw new TaskFiError(
        errorBody?.error ?? `HTTP ${response.status}`,
        statusToErrorCode(response.status),
        response.status,
        errorBody?.details,
      );
    }

    return (await response.json()) as T;
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | undefined>,
  ): string {
    const url = new URL(path, this.baseUrl);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(key, value);
        }
      }
    }

    return url.toString();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
