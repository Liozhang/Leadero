/**
 * Unit tests for the one-shot loopback OAuth callback catcher.
 * Sockets/XPCOM are stubbed (MCPServer.test.ts pattern); the request
 * parsing helpers are tested directly.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

/* ---- global stubs (hoisted above module imports) ---- */
vi.hoisted(() => {
  const g = globalThis as any;
  g.__lb = {
    socket: null as any,
    listener: null as any,
    nextRequest: null as number[] | null,
    written: null as number[] | null,
    outputFlushed: false,
    transportsClosed: 0,
    socketClosed: false,
  };
  g.Components = {
    classes: {
      "@mozilla.org/network/server-socket;1": {
        createInstance: () => {
          const s = {
            port: 53123,
            init: () => {},
            asyncListen: (l: any) => {
              g.__lb.listener = l;
            },
            close: () => {
              g.__lb.socketClosed = true;
            },
          };
          g.__lb.socket = s;
          return s;
        },
      },
      "@mozilla.org/network/input-stream-pump;1": {
        createInstance: () => ({
          init: () => {},
          // Deliver the canned request synchronously in one chunk.
          asyncRead: (l: any) => {
            l.onDataAvailable(null, {
              __bytes: g.__lb.nextRequest || [],
            });
          },
          cancel: () => {},
        }),
      },
      "@mozilla.org/binaryinputstream;1": {
        createInstance: () => ({
          setInputStream: (s: any) => {
            g.__lb.stream = s;
          },
          available: () => (g.__lb.stream?.__bytes || []).length,
          readByteArray: (n: number) => (g.__lb.stream?.__bytes || []).slice(0, n),
        }),
      },
      "@mozilla.org/binaryoutputstream;1": {
        createInstance: () => ({
          setOutputStream: () => {},
          writeByteArray: (arr: number[]) => {
            g.__lb.written = arr;
          },
        }),
      },
    },
    interfaces: {},
    results: { NS_BINDING_ABORTED: 1, NS_OK: 0 },
  };
  g.Zotero = { debug: () => {} };
});

import {
  findHeadEnd,
  parseRequestLine,
  startLoopbackServer,
} from "../../../src/core/auth/LoopbackServer";


const enc = (s: string) => Array.from(new TextEncoder().encode(s));

function fakeTransport() {
  return {
    openInputStream: () => ({}),
    openOutputStream: () => ({
      flush: () => {
        (globalThis as any).__lb.outputFlushed = true;
      },
    }),
    close: () => {
      (globalThis as any).__lb.transportsClosed++;
    },
  };
}

/** Drive a full capture: accept a transport carrying `request`. */
async function simulateRequest(request: string) {
  const g = globalThis as any;
  g.__lb.nextRequest = enc(request);
  g.__lb.listener.onSocketAccepted(null, fakeTransport());
}

beforeEach(() => {
  const g = globalThis as any;
  g.__lb.nextRequest = null;
  g.__lb.written = null;
  g.__lb.outputFlushed = false;
  g.__lb.transportsClosed = 0;
  g.__lb.socketClosed = false;
});

describe("findHeadEnd", () => {
  it("locates the head terminator and reports absence", () => {
    expect(findHeadEnd(enc("GET / HTTP/1.1\r\n\r\n"))).toBeGreaterThan(0);
    expect(findHeadEnd(enc("GET / HTTP/1.1\r\n"))).toBe(-1);
    expect(findHeadEnd(new Uint8Array(0))).toBe(-1);
  });
});

describe("parseRequestLine", () => {
  it("splits method, path and query", () => {
    expect(parseRequestLine("GET /callback?code=a&state=b HTTP/1.1")).toEqual({
      method: "GET",
      path: "/callback",
      query: "code=a&state=b",
    });
    expect(parseRequestLine("GET /callback HTTP/1.0")).toEqual({
      method: "GET",
      path: "/callback",
      query: "",
    });
    expect(parseRequestLine("garbage")).toBeNull();
  });
});

describe("startLoopbackServer", () => {
  it("captures the first callback request, responds, and closes", async () => {
    const handle = await startLoopbackServer();
    expect(handle.port).toBe(53123);
    expect(handle.redirectUri).toBe("http://localhost:53123/callback");

    const wait = handle.waitForCallback(1000);
    await simulateRequest(
      "GET /callback?code=abc123&state=xyz HTTP/1.1\r\nHost: localhost\r\n\r\n",
    );
    const params = await wait;

    expect(params.get("code")).toBe("abc123");
    expect(params.get("state")).toBe("xyz");

    const g = globalThis as any;
    const response = String.fromCharCode(...g.__lb.written);
    expect(response).toContain("200 OK");
    expect(g.__lb.outputFlushed).toBe(true);
    expect(g.__lb.socketClosed).toBe(true);
  });

  it("resolves waitForCallback even when the callback lands first", async () => {
    const handle = await startLoopbackServer();
    // The confirm-dialog case: browser completes auth before host awaits.
    await simulateRequest(
      "GET /callback?code=early HTTP/1.1\r\nHost: localhost\r\n\r\n",
    );
    const params = await handle.waitForCallback(50);
    expect(params.get("code")).toBe("early");
  });

  it("ignores requests on other paths (favicon) and still waits", async () => {
    const handle = await startLoopbackServer();
    const wait = handle.waitForCallback(1000);
    const pending = expect(wait).rejects.toThrow(/cancelled/);
    await simulateRequest(
      "GET /favicon.ico HTTP/1.1\r\nHost: localhost\r\n\r\n",
    );
    // Favicon dropped: connection closed but socket still listening.
    const g = globalThis as any;
    expect(g.__lb.transportsClosed).toBe(1);
    expect(g.__lb.socketClosed).toBe(false);
    handle.close();
    await pending;
  });

  it("times out when no callback arrives", async () => {
    const handle = await startLoopbackServer();
    await expect(handle.waitForCallback(20)).rejects.toThrow(/timed out/);
    expect((globalThis as any).__lb.socketClosed).toBe(true);
  });

  it("surfaces provider error params instead of swallowing them", async () => {
    const handle = await startLoopbackServer();
    const wait = handle.waitForCallback(1000);
    await simulateRequest(
      "GET /callback?error=access_denied HTTP/1.1\r\nHost: localhost\r\n\r\n",
    );
    const params = await wait;
    expect(params.get("error")).toBe("access_denied");
    expect(params.get("code")).toBeNull();
  });
});
