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
import { logError } from "../../../utils/logger";

/**
 * HTTP request options
 */
export interface HTTPRequestOptions {
  /**
   * HTTP method
   */
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

  /**
   * Request headers
   */
  headers?: Record<string, string>;

  /**
   * Request body (for POST/PUT/PATCH)
   */
  body?: string;

  /**
   * Response type
   */
  responseType?: "text" | "json";

  /**
   * Request timeout in milliseconds
   */
  timeout?: number;

  /**
   * Maximum number of retry attempts
   */
  retries?: number;

  /**
   * Initial delay before first retry (ms)
   */
  retryDelay?: number;

  /**
   * Whether to skip rate limiting for this request
   */
  skipRateLimit?: boolean;
}

/**
 * HTTP response wrapper
 */
export interface HTTPResponse<T = any> {
  /**
   * Response data
   */
  data: T;

  /**
   * HTTP status code
   */
  status: number;

  /**
   * Response headers
   */
  headers: Record<string, string>;
}

/**
 * HTTP Client with retry and rate limiting
 */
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

    // Apply rate limiting
    if (!skipRateLimit) {
      await this.rateLimiter.acquire();
    }

    let lastError: any;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await Zotero.HTTP.request(
          method,
          url,
          {
            headers,
            body,
            responseType,
            timeout,
          },
        );

        // Return the response data
        return response.response as T;

      } catch (e) {
        lastError = e;

        // Check if we should retry
        const isRetryable =
          attempt < retries &&
          this.isRetryableError(e);

        if (isRetryable) {
          // Calculate delay with exponential backoff
          const delay = retryDelay * Math.pow(2, attempt);

          logError(`[HTTPClient] Request failed (attempt ${attempt + 1}/${retries + 1}), retrying in ${delay}ms:`, e);

          // Wait before retrying
          await this.sleep(delay);
          continue;
        }

        // Not retryable or out of retries
        break;
      }
    }

    // All retries failed
    logError(`[HTTPClient] Request failed after ${retries + 1} attempts:`, lastError);
    throw lastError;
  }

  /**
   * Get the current number of available rate limit tokens
   */
  getAvailableTokens(): number {
    return this.rateLimiter.getAvailableTokens();
  }

  /**
   * Reset the rate limiter
   */
  resetRateLimiter(): void {
    this.rateLimiter.reset();
  }

  /**
   * Check if an error is retryable
   */
  private isRetryableError(e: any): boolean {
    if (!(e instanceof Error)) {
      return false;
    }

    const errorMessage = e.message?.toLowerCase() || "";
    const errorCode = (e as any).status;

    // Retry on timeout
    if (errorMessage.includes("timeout")) {
      return true;
    }

    // Retry on network errors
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

  /**
   * Sleep for a specified number of milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
