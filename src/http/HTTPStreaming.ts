/**
 * Zotero HTTP Streaming Integration
 *
 * HTTP streaming for AI responses using Zotero.HTTP.request with progress callbacks
 */

export interface StreamingRequestOptions {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  onChunk?: (chunk: string) => void | Promise<void>;
  onProgress?: (progress: { loaded: number; total: number }) => void;
  onComplete?: (response: string) => void | Promise<void>;
  onError?: (error: Error) => void | Promise<void>;
  timeout?: number;
}

export interface StreamingResponse {
  statusCode: number;
  headers: Record<string, string>;
  content: string;
}

class HTTPStreamingManager {
  async request(options: StreamingRequestOptions): Promise<StreamingResponse> {
    const {
      url,
      method = "POST",
      headers = {},
      body,
      onChunk,
      onProgress,
      onComplete,
      onError,
      timeout = 30000,
    } = options;

    let fullContent = "";
    let responseHeaders: Record<string, string> = {};

    try {

      const result = await Zotero.HTTP.request(
        method,
        url,
        {
          body,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...headers,
          },
          responseType: "text",
          timeout,
          // Note: Zotero.HTTP.request doesn't directly support streaming
          // Progress callback is not available in Zotero 8
          // onRequestProgress: (progress: { loaded: number; total: number }) => {
          //   if (onProgress) {
          //     onProgress(progress);
          //   }
          // },
        }
      );

      if (result.status >= 200 && result.status < 300) {
        fullContent = result.responseText || "";

        if (onComplete) {
          await onComplete(fullContent);
        }

        // Simulate chunk callback for full response
        if (onChunk && fullContent) {
          await onChunk(fullContent);
        }

      } else {
        const error = new Error(`HTTP ${result.status}: ${result.statusText}`);
        if (onError) {
          await onError(error);
        }
        throw error;
      }

      return {
        statusCode: result.status,
        headers: responseHeaders,
        content: fullContent,
      };
    } catch (e) {
      if (onError) {
        await onError(e as Error);
      }
      throw e;
    }
  }

  async requestSSE(
    url: string,
    onMessage: (data: string) => void | Promise<void>,
    options: {
      headers?: Record<string, string>;
      onEvent?: (event: string, data: string) => void | Promise<void>;
    } = {}
  ): Promise<void> {

    try {
      // Note: Zotero.HTTP.request doesn't support streaming SSE directly
      // This is a simplified implementation that polls or processes chunks

      let buffer = "";

      await this.request({
        url,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...options.headers,
        },
        onChunk: async (chunk) => {
          buffer += chunk;

          const lines = buffer.split("\n\n");
          buffer = lines.pop() || ""; // Keep incomplete message in buffer

          for (const line of lines) {
            if (!line.trim()) continue;

            // Parse SSE format: "data: ...\nevent: ..."
            let event = "message";
            let data = "";

            for (const part of line.split("\n")) {
              if (part.startsWith("data: ")) {
                data += part.slice(6);
              } else if (part.startsWith("event: ")) {
                event = part.slice(7);
              }
            }

            if (data) {
              if (options.onEvent) {
                await options.onEvent(event, data);
              } else {
                await onMessage(data);
              }
            }
          }
        },
      });
    } catch (e) {
      throw e;
    }
  }

  async streamAIResponse(
    url: string,
    request: {
      model: string;
      messages: Array<{ role: string; content: string }>;
      stream?: boolean;
    },
    callbacks: {
      onDelta?: (delta: string) => void | Promise<void>;
      onComplete?: (fullResponse: string) => void | Promise<void>;
      onError?: (error: Error) => void | Promise<void>;
    } = {}
  ): Promise<string> {
    let fullResponse = "";
    let currentContent = "";

    await this.requestSSE(
      url,
      async (data) => {
        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content || "";

          if (delta) {
            currentContent += delta;
            fullResponse = currentContent;

            if (callbacks.onDelta) {
              await callbacks.onDelta(delta);
            }
          }
        } catch (e) {
        }
      },
      {
        onEvent: async (event, data) => {
          if (event === "done") {
            if (callbacks.onComplete) {
              await callbacks.onComplete(fullResponse);
            }
          }
        },
      }
    );

    return fullResponse;
  }

  async postStream(
    url: string,
    data: any,
    callbacks: {
      onChunk?: (chunk: string) => void | Promise<void>;
      onComplete?: (response: string) => void | Promise<void>;
      onError?: (error: Error) => void | Promise<void>;
    }
  ): Promise<string> {
    const result = await this.request({
      url,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
      ...callbacks,
    });
    return result.content;
  }

  async downloadWithProgress(
    url: string,
    filePath: string,
    onProgress?: (progress: { loaded: number; total: number; percent: number }) => void
  ): Promise<void> {
    try {
      const result = await Zotero.HTTP.request("GET", url, {
        responseType: "arraybuffer",
        // Note: onRequestProgress is not available in Zotero 8
        // onRequestProgress: (progress: { loaded: number; total: number }) => {
        //   if (onProgress && progress.total > 0) {
        //     onProgress({
        //       loaded: progress.loaded,
        //       total: progress.total,
        //       percent: (progress.loaded / progress.total) * 100,
        //     });
        //   }
        // },
      });

      if (result.status === 200 && result.response) {
        // Note: filePicker is at ../utils/filePicker from src/http/
        const { exportToFile } = await import("../utils/filePicker");
        const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
          .createInstance((globalThis as any).Ci.nsIFile);
        file.initWithPath(filePath);

        const outputStream = (globalThis as any).Cc[
          "@mozilla.org/network/file-output-stream;1"
        ].createInstance((globalThis as any).Ci.nsIFileOutputStream);

        outputStream.init(file, 0x02 | 0x08 | 0x20); // write | create | truncate
        outputStream.write(result.response, result.response.byteLength);
        outputStream.close();

      } else {
        throw new Error(`Download failed: HTTP ${result.status}`);
      }
    } catch (e) {
      throw e;
    }
  }

  async get(
    url: string,
    headers?: Record<string, string>
  ): Promise<StreamingResponse> {
    return await this.request({ url, method: "GET", headers });
  }

  async post(
    url: string,
    data: any,
    headers?: Record<string, string>
  ): Promise<StreamingResponse> {
    return await this.request({
      url,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(data),
    });
  }
}

const httpStreamingManager = new HTTPStreamingManager();

export default httpStreamingManager;
export { HTTPStreamingManager };
