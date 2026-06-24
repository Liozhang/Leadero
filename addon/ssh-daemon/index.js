"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

// ── Config from CLI args ─────────────────────────────────
const args = process.argv.slice(2);
let port = 19521;
let authToken = "";

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port" && args[i + 1]) { port = parseInt(args[++i], 10); }
  if (args[i] === "--token" && args[i + 1]) { authToken = args[++i]; }
}

// ── Connection Pool ───────────────────────────────────
const connections = new Map(); // machineId → { ssh: Client, channels: Map }

async function getOrCreateConnection(machineId, credentials) {
  if (connections.has(machineId)) {
    const entry = connections.get(machineId);
    if (entry.ssh && !entry.ssh._client._readable) {
      entry.ssh.end();
      connections.delete(machineId);
    } else if (entry.ssh) {
      return entry;
    }
  }

  const Client = require("ssh2").Client;
  const conn = new Client();

  return new Promise((resolve, reject) => {
    const connectOpts = {
      host: credentials.host,
      port: credentials.port,
      username: credentials.user,
      readyTimeout: 10000,
    };

    if (credentials.authType === "key") {
      const keyPath = credentials.authRef;
      if (keyPath && fs.existsSync(keyPath)) {
        connectOpts.privateKey = fs.readFileSync(keyPath);
      }
      if (credentials.passphrase) {
        connectOpts.passphrase = credentials.passphrase;
      }
    } else if (credentials.authType === "password") {
      connectOpts.password = credentials.password;
    } else if (credentials.authType === "agent") {
      connectOpts.agent = process.env.SSH_AUTH_SOCK;
    }

    conn.on("ready", () => {
      const entry = { ssh: conn, channels: new Map() };
      connections.set(machineId, entry);
      resolve(entry);
    });

    conn.on("error", (err) => {
      connections.delete(machineId);
      reject(err);
    });

    conn.connect(connectOpts);
  });
}

// ── Command Execution ─────────────────────────────────
async function executeOnRemote(machineId, credentials, language, code, workingDir, timeout) {
  const entry = await getOrCreateConnection(machineId, credentials);
  const conn = entry.ssh;

  const remoteExt = { python: "py", bash: "sh", node: "js", rscript: "R" }[language] || "sh";
  const remoteTempFile = `/tmp/leadero-exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${remoteExt}`;

  // Write via SFTP
  const sftp = await new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => {
      if (err) reject(err);
      else resolve(sftp);
    });
  });

  const remoteDir = workingDir || "/tmp";
  try {
    const content = Buffer.from(code, "utf-8");
    await sftp.writeFile(remoteTempFile, content);
  } finally {
    sftp.end();
  }

  // Execute
  const remoteCmd = language === "rscript" ? `Rscript ${remoteTempFile}`
    : language === "node" ? `node ${remoteTempFile}`
    : language === "python" ? `python3 ${remoteTempFile}`
    : `bash ${remoteTempFile}`;

  let stdout = "";
  let stderr = "";

  const result = await new Promise((resolve, reject) => {
    let activeStream = null;

    const execTimer = setTimeout(() => {
      if (activeStream) {
        activeStream.close();
      }
      conn.exec(`rm -f ${remoteTempFile}`, () => {});
      resolve({ success: false, stdout, stderr, exitCode: -1, timedOut: true });
    }, timeout || 120000);

    conn.exec(remoteCmd, { cwd: remoteDir }, (err, stream) => {
      if (err) {
        clearTimeout(execTimer);
        reject(err);
        return;
      }

      activeStream = stream;

      stream.on("data", (data) => { stdout += data.toString("utf-8"); });
      stream.on("stderr", (data) => { stderr += data.toString("utf-8"); });
      stream.on("close", (code) => {
        clearTimeout(execTimer);
        conn.exec(`rm -f ${remoteTempFile}`, (rmErr) => {
          resolve({ success: code === 0, stdout, stderr, exitCode: code, timedOut: false });
        });
      });
    });
  });

  return result;
}

// ── Language Detection ──────────────────────────────────
async function detectLanguages(machineId, credentials) {
  const langs = ["python3", "node", "bash", "Rscript"];
  const results = {};

  for (const lang of langs) {
    try {
      const r = await executeOnRemote(machineId, credentials, lang === "python3" ? "python" : lang, "exit 0", "/tmp", 5000);
      results[lang] = r.success;
    } catch {
      results[lang] = false;
    }
  }

  return results;
}

// ── HTTP Server ───────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url !== "/ping" && req.headers.authorization !== `Bearer ${authToken}`) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Unauthorized" }));
    return;
  }

  const url = req.url || "/";
  const method = req.method;

  try {
    if (method === "GET" && url === "/ping") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "ok",
        uptime: process.uptime(),
        version: "1.0.0",
      }));
      return;
    }

    if (method === "GET" && url === "/machines") {
      const machineList = [];
      for (const [id, entry] of connections) {
        machineList.push({
          id,
          status: entry.ssh && entry.ssh._client._readable ? "connected" : "disconnected",
        });
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(machineList));
      return;
    }

    if (method === "POST" && url === "/machines/test") {
      const body = await readBody(req);
      const machineId = body.machineId;
      const start = Date.now();
      const creds = {
        authType: body.credentials.authType,
        authRef: body.credentials.authRef,
        host: body.credentials.host,
        port: body.credentials.port,
        user: body.credentials.user,
        passphrase: body.credentials.passphrase,
        password: body.credentials.password,
      };
      let languages = undefined;

      try {
        const result = await executeOnRemote(machineId, creds, "bash", "echo ok", body.working_dir, 10000);
        const latency = Date.now() - start;

        if (body.testLanguages) {
          languages = await detectLanguages(machineId, creds);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: result.success,
          latencyMs: latency,
          languages,
        }));
      } catch (e) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: false,
          error: e.message,
          latencyMs: Date.now() - start,
        }));
      }
      return;
    }

    if (method === "POST" && url === "/exec") {
      const body = await readBody(req);
      const machineId = body.machineId;
      const machineName = body.machineName || "";
      const creds = {
        authType: body.credentials.authType,
        authRef: body.credentials.authRef,
        host: body.credentials.host,
        port: body.credentials.port,
        user: body.credentials.user,
        passphrase: body.credentials.passphrase,
        password: body.credentials.password,
      };

      const result = await executeOnRemote(
        machineId, creds, body.language, body.code, body.working_dir, (body.timeout || 120) * 1000,
      );

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ...result, machineId, machineName }));
      return;
    }

    if (method === "POST" && url === "/shutdown") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true }));
      setTimeout(() => {
        for (const [, entry] of connections) {
          try { entry.ssh.end(); } catch {}
        }
        connections.clear();
        server.close();
      }, 500);
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Not found" }));
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
    }
    res.end(JSON.stringify({ success: false, error: e.message }));
  }
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8"))));
    req.on("error", reject);
  });
}

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(JSON.stringify({
    event: "started",
    port,
    token: authToken,
    pid: process.pid,
  }) + "\n");

  process.stderr.write(`[leadero-ssh-daemon] Listening on 127.0.0.1:${port}\n`);
});

process.on("SIGTERM", () => {
  for (const [, entry] of connections) {
    try { entry.ssh.end(); } catch {}
  }
  connections.clear();
  server.close(() => process.exit(0));
});
