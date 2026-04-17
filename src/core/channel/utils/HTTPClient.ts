/**
 * HTTPClient - Unified HTTP request handling with retry and rate limiting
 *
 * Provides:
 * - Automatic retry with exponential backoff
 * - Built-in rate limiting (token bucket)
 * - Unified error handling
 * - Support for common HTTP methods
 *
 * @module core/channel/utils/HTTPClient
 */

import { RateLimiter } from "./RateLimiter";

export interface HTTPRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

  headers?: Record<string, string>;

  body?: string;

  responseType?: "text" | "json";

  timeout?: number;

  retries?: number;

  retryDelay?: number;

  skipRateLimit?: boolean;
}

export interface HTTPResponse<T = any> {
  data: T;

  status: number;

  headers: Record<string, string>;
}

export class HTTPClient {
  private rateLimiter: RateLimiter;

  /**
   * Create a new HTTP client
   *
   * @param requestsPerSecond - Maximum requests per second (default: 10)
   */
  constructor(requestsPerSecond: number = 10) {
    this.rateLimiter = new RateLimiter(requestsPerSecond);
  }

  /**
   * Send an HTTP GET request
   *
   * @param url - The URL to request
   * @param options - Request options
   * @returns The response data
   */
  async get<T = any>(url: string, options?: HTTPRequestOptions): Promise<T> {
    return this.request<T>(url, { ...options, method: "GET" });
  }

  /**
   * Send an HTTP POST request
   *
   * @param url - The URL to request
   * @param body - The request body
   * @param options - Request options
   * @returns The response data
   */
  async post<T = any>(url: string, body: any, options?: HTTPRequestOptions): Promise<T> {
    const bodyStr = typeof body === "string" ? body : JSON.stringify(body);
    return this.request<T>(url, { ...options, method: "POST", body: bodyStr });
  }

  /**
   * Send an HTTP PUT request
   *
   * @param url - The URL to request
   * @param body - The request body
   * @param options - Request options
   * @returns The response data
   */
  async put<T = any>(url: string, body: any, options?: HTTPRequestOptions): Promise<T> {
    const bodyStr = typeof body === "string" ? body : JSON.stringify(body);
    return this.request<T>(url, { ...options, method: "PUT", body: bodyStr });
  }

  /**
   * Send an HTTP DELETE request
   *
   * @param url - The URL to request
   * @param options - Request options
   * @returns The response data
   */
  async delete<T = any>(url: string, options?: HTTPRequestOptions): Promise<T> {
    return this.request<T>(url, { ...options, method: "DELETE" });
  }

  /**
   * Send an HTTP request with retry and rate limiting
   *
   * @param url - The URL to request
   * @param options - Request options
   * @returns The response data
   */
  async request<T = any>(url: string, options: HTTPRequestOptions = {}): Promise<T> {
    const {
      method = "GET",
      headers = {},
      body,
      responseType = "json",
      timeout = 10000,
      retries = 3,
      retryDelay = 1000,
      skipRateLimit = false,
    } = options;

    if (!skipRateLimit) {
      await this.rateLimiter.acquire();
    }

    let lastError: any;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        // Inject Leadero plugin identity headers for tracking
        const enhancedHeaders = {
          ...headers,
          'X-Plugin-Name': 'leadero',
          'X-Leadero-Version': '0.1.0',
          'X-Addon-ID': 'leadero@leadero.dev',
        };

        const response = await Zotero.HTTP.request(
          method,
          url,
          {
            headers: enhancedHeaders,
            body,
            responseType,
            timeout,
          },
        );

        return response.response as T;

      } catch (e) {
        lastError = e;

        const isRetryable =
          attempt < retries &&
          this.isRetryableError(e);

        if (isRetryable) {
          // Calculate delay with exponential backoff
          const delay = retryDelay * Math.pow(2, attempt);


          await this.sleep(delay);
          continue;
        }

        // Not retryable or out of retries
        break;
      }
    }

    throw lastError;
  }

  getAvailableTokens(): number {
    return this.rateLimiter.getAvailableTokens();
  }

  resetRateLimiter(): void {
    this.rateLimiter.reset();
  }

  private isRetryableError(e: any): boolean {
    if (!(e instanceof Error)) {
      return false;
    }

    const errorMessage = e.message?.toLowerCase() || "";
    const errorCode = (e as any).status;

    if (errorMessage.includes("timeout")) {
      return true;
    }

    if (errorMessage.includes("network") || errorMessage.includes("fetch")) {
      return true;
    }

    // Retry on server errors (5xx)
    if (typeof errorCode === "number" && errorCode >= 500 && errorCode < 600) {
      return true;
    }

    // Retry on rate limit errors (429)
    if (errorCode === 429) {
      return true;
    }

    return false;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
