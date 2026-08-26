/**
 * One-shot loopback OAuth callback catcher (RFC 8252 §7.3).
 *
 * Providers register http://localhost/callback without a port; any runtime
 * port is then legal for loopback redirects. This module listens on 127.0.0.1
 * with a random ephemeral port, captures the first GET request on the
 * expected path, replies with a minimal confirmation page, and tears
 * everything down. Subsequent connections are refused (socket closed).
 *
 * Mirrors the nsIServerSocket / input-stream-pump / binary-stream pattern of
 * MCPServer — no native fetch or server APIs are assumed.
 */

const Cc = (Components as any).classes;
const Ci = (Components as any).interfaces;
const Cr = (Components as any).results;

const DEFAULT_TIMEOUT_MS = 120_000;
const BIND_RETRIES = 3;
const MAX_HEAD_BYTES = 8192;

export interface LoopbackHandle {
  /** The ephemeral port actually bound. */
  port: number;
  /** Exact redirect_uri to send to the provider. */
  redirectUri: string;
  /**
   * Resolve with the callback query params (inspect `code` and `error`;
   * user-cancels arrive as error=access_denied). Rejects on timeout,
   * socket failure, or close(). Only the first call is meaningful.
   */
  waitForCallback(timeoutMs?: number): Promise<URLSearchParams>;
  /** Abort listening and reject any pending wait. Idempotent. */
  close(): void;
}

export interface LoopbackOptions {
  /** Path the provider redirects to. Default "/callback". */
  path?: string;
  /** HTML shown in the browser tab after capture. */
  responseHtml?: string;
}

/** Find the end of the HTTP request head ("\r\n\r\n"). -1 = not yet arrived. */
export function findHeadEnd(bytes: Uint8Array): number {
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
      return i;
    }
  }
  return -1;
}

export interface RequestLine {
  method: string;
  path: string;
  query: string;
}

/** Parse "GET /callback?code=x&state=y HTTP/1.1". Null on malformed input. */
export function parseRequestLine(line: string): RequestLine | null {
  const m = /^(\S+)\s+(\S+)\s+HTTP\//.exec(line);
  if (!m) return null;
  const target = m[2];
  const q = target.indexOf("?");
  return q === -1
    ? { method: m[1], path: target, query: "" }
    : { method: m[1], path: target.slice(0, q), query: target.slice(q + 1) };
}

function decodeAscii(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

const DEFAULT_RESPONSE_HTML =
  '<!doctype html><meta charset="utf-8"><title>Leadero</title>' +
  "<p>Authorization received. You can close this tab and return to Zotero.</p>";

/**
 * Start the catcher. Resolves once the socket is bound (random port).
 * Rejects if no port could be bound after several attempts.
 */
export async function startLoopbackServer(
  opts: LoopbackOptions = {},
): Promise<LoopbackHandle> {
  const path = opts.path || "/callback";

  let socket: any = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < BIND_RETRIES; attempt++) {
    try {
      const s = Cc["@mozilla.org/network/server-socket;1"].createInstance(
        Ci.nsIServerSocket,
      );
      // -1 = pick a random ephemeral port; loopback-only.
      s.init(-1, true, -1);
      socket = s;
      break;
    } catch (e) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  if (!socket) {
    throw new Error(`Loopback server failed to bind: ${lastError}`);
  }

  const port: number = socket.port;
  const redirectUri = `http://localhost:${port}${path}`;

  let captured: URLSearchParams | null = null;
  let failure: Error | null = null;
  let waiter: {
    resolve: (p: URLSearchParams) => void;
    reject: (e: Error) => void;
    timer: any;
  } | null = null;

  const closeSocket = () => {
    try {
      socket.close();
    } catch {
      /* already closed */
    }
  };

  const settle = (params: URLSearchParams | null, error: Error | null) => {
    if (captured || failure) return;
    captured = params;
    failure = error;
    closeSocket();
    if (waiter) {
      clearTimeout(waiter.timer);
      const w = waiter;
      waiter = null;
      if (error) w.reject(error);
      else w.resolve(params as URLSearchParams);
    }
  };

  const readConnection = (transport: any) => {
    let input: any;
    try {
      input = transport.openInputStream(0, 0, 0);
    } catch (e) {
      Zotero.debug("[Leadero] Loopback: transport open failed: " + e);
      return;
    }
    const chunks: Uint8Array[] = [];
    const pump = Cc["@mozilla.org/network/input-stream-pump;1"].createInstance(
      Ci.nsIInputStreamPump,
    );
    pump.init(input, -1, -1, 0, 0, false);
    pump.asyncRead(
      {
        onStartRequest: () => {},
        onDataAvailable: (_req: any, stream: any) => {
          try {
            const bis = Cc[
              "@mozilla.org/binaryinputstream;1"
            ].createInstance(Ci.nsIBinaryInputStream);
            bis.setInputStream(stream);
            const available = bis.available();
            chunks.push(new Uint8Array(bis.readByteArray(available)));
            const total = chunks.reduce((n, c) => n + c.length, 0);
            if (total > MAX_HEAD_BYTES) {
              settle(null, new Error("Loopback callback request too large"));
              try {
                pump.cancel(Cr.NS_BINDING_ABORTED);
              } catch {
                /* ignore */
              }
              return;
            }
            const merged = new Uint8Array(total);
            let off = 0;
            for (const c of chunks) {
              merged.set(c, off);
              off += c.length;
            }
            const headEnd = findHeadEnd(merged);
            if (headEnd === -1) return;
            const head = decodeAscii(merged.subarray(0, headEnd));
            const requestLine = head.split("\r\n")[0];
            const parsed = parseRequestLine(requestLine);
            if (!parsed) {
              settle(null, new Error(`Malformed callback request: ${requestLine}`));
              return;
            }
            // First request on the registered path wins (a stray probe such
            // as /favicon.ico is dropped so the real callback still lands).
            if (parsed.method !== "GET" || parsed.path !== path) {
              try {
                pump.cancel(Cr.NS_BINDING_ABORTED);
                transport.close(Cr.NS_OK);
              } catch {
                /* ignore */
              }
              return;
            }
            respondAndSettle(transport, pump, parsed.query);
          } catch (e) {
            Zotero.debug("[Leadero] Loopback read error: " + e);
          }
        },
        onStopRequest: () => {
          /* EOF before a full head — keep waiting for the timeout */
        },
      },
      null,
    );
  };

  const respondAndSettle = (transport: any, pump: any, query: string) => {
    try {
      const body = opts.responseHtml || DEFAULT_RESPONSE_HTML;
      const head =
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n" +
        `Content-Length: ${body.length}\r\nConnection: close\r\n\r\n`;
      const payload = new TextEncoder().encode(head + body);
      const output = transport.openOutputStream(0, 0, 0);
      const bos = Cc[
        "@mozilla.org/binaryoutputstream;1"
      ].createInstance(Ci.nsIBinaryOutputStream);
      bos.setOutputStream(output);
      bos.writeByteArray(Array.from(payload));
      try {
        output.flush();
      } catch {
        /* best effort */
      }
      try {
        pump.cancel(Cr.NS_BINDING_ABORTED);
      } catch {
        /* ignore */
      }
      transport.close(Cr.NS_OK);
    } catch (e) {
      Zotero.debug("[Leadero] Loopback response write failed: " + e);
    }
    settle(new URLSearchParams(query), null);
  };

  socket.asyncListen({
    onSocketAccepted: (_server: any, transport: any) => {
      try {
        readConnection(transport);
      } catch (e) {
        Zotero.debug("[Leadero] Loopback connection handling failed: " + e);
      }
    },
    onStopListening: () => {
      /* socket closed — nothing to do */
    },
  });

  Zotero.debug(`[Leadero] Loopback OAuth catcher on ${redirectUri}`);

  return {
    port,
    redirectUri,
    waitForCallback(timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<URLSearchParams> {
      if (captured) return Promise.resolve(captured);
      if (failure) return Promise.reject(failure);
      return new Promise<URLSearchParams>((resolve, reject) => {
        const timer = setTimeout(() => {
          settle(null, new Error("Loopback callback timed out"));
        }, timeoutMs);
        waiter = { resolve, reject, timer };
      });
    },
    close() {
      settle(null, new Error("Loopback server cancelled"));
    },
  };
}
