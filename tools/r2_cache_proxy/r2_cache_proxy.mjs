import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import { pathToFileURL } from "node:url";

const CACHE_PATH_RE = /^\/(ac|cas)\/([0-9a-f]{64})$/;
const ALLOWED_METHODS = "GET, HEAD, PUT";
const PAYLOAD_HASH = "UNSIGNED-PAYLOAD";

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function formatAmzDate(date) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export function signS3Request({
  method,
  host,
  canonicalUri,
  region,
  accessKeyId,
  secretAccessKey,
  date = new Date(),
}) {
  const { amzDate, dateStamp } = formatAmzDate(date);
  const service = "s3";
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${PAYLOAD_HASH}\n` +
    `x-amz-date:${amzDate}\n`;

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    PAYLOAD_HASH,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  return {
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": PAYLOAD_HASH,
    "x-amz-date": amzDate,
  };
}

function readAllChunks(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

function respondText(res, statusCode, body, extraHeaders = {}) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const buf = Buffer.from(body, "utf8");
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": String(buf.byteLength),
    ...extraHeaders,
  });
  res.end(buf);
}

export function formatStats(stats) {
  return (
    `GET ${stats.getHits} hit / ${stats.getMisses} miss, ` +
    `HEAD ${stats.headHits} hit / ${stats.headMisses} miss, ` +
    `PUT ${stats.putOk} ok / ${stats.putErr} err, ` +
    `upstream_err=${stats.upstreamErr}`
  );
}

export function createProxyServer({
  endpoint,
  bucket = "ducks-bazel-cache",
  region = "auto",
  accessKeyId,
  secretAccessKey,
  readOnly = false,
  maxSockets = 64,
}) {
  const cleanEndpoint = String(endpoint || "").trim();
  const cleanBucket = String(bucket || "ducks-bazel-cache").trim();
  const cleanRegion = String(region || "auto").trim();
  const cleanAccessKeyId = String(accessKeyId || "").trim();
  const cleanSecretAccessKey = String(secretAccessKey || "").trim();

  if (!cleanEndpoint) {
    throw new Error("R2_ENDPOINT is required");
  }
  if (!cleanAccessKeyId || !cleanSecretAccessKey) {
    throw new Error("R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required");
  }

  const endpointUrl = new URL(cleanEndpoint);
  const isHttps = endpointUrl.protocol === "https:";
  const transport = isHttps ? https : http;
  const agent = new transport.Agent({ keepAlive: true, maxSockets });
  const basePath = endpointUrl.pathname.replace(/\/+$/, "");

  const stats = {
    getHits: 0,
    getMisses: 0,
    headHits: 0,
    headMisses: 0,
    putOk: 0,
    putErr: 0,
    upstreamErr: 0,
  };

  const server = http.createServer(async (req, res) => {
    const method = (req.method || "GET").toUpperCase();
    const rawUrl = req.url || "/";
    let pathname;
    try {
      pathname = new URL(rawUrl, "http://127.0.0.1").pathname;
    } catch {
      respondText(res, 400, "Bad Request\n");
      return;
    }

    if (pathname === "/healthz") {
      if (method !== "GET" && method !== "HEAD") {
        respondText(res, 405, "Method Not Allowed\n", { Allow: "GET, HEAD" });
        return;
      }
      if (method === "HEAD") {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Content-Length": "3" });
        res.end();
        return;
      }
      respondText(res, 200, "ok\n");
      return;
    }

    if (method !== "GET" && method !== "HEAD" && method !== "PUT") {
      req.resume();
      respondText(res, 405, "Method Not Allowed\n", { Allow: ALLOWED_METHODS });
      return;
    }

    const match = pathname.match(CACHE_PATH_RE);
    if (!match) {
      req.resume();
      respondText(res, 404, "Not Found\n");
      return;
    }

    if (method === "PUT" && readOnly) {
      req.resume();
      stats.putErr++;
      respondText(res, 403, "Forbidden (read-only cache proxy)\n");
      return;
    }

    const canonicalUri = `${basePath}/${cleanBucket}/${match[1]}/${match[2]}`;
    const authHeaders = signS3Request({
      method,
      host: endpointUrl.host,
      canonicalUri,
      region: cleanRegion,
      accessKeyId: cleanAccessKeyId,
      secretAccessKey: cleanSecretAccessKey,
    });

    const upstreamHeaders = {
      Host: endpointUrl.host,
      ...authHeaders,
    };

    let bufferedBody = null;
    if (method === "PUT") {
      const contentLength = req.headers["content-length"];
      upstreamHeaders["Content-Type"] = "application/octet-stream";
      if (typeof contentLength === "string" && /^\d+$/.test(contentLength)) {
        upstreamHeaders["Content-Length"] = contentLength;
      } else {
        try {
          bufferedBody = await readAllChunks(req);
          upstreamHeaders["Content-Length"] = String(bufferedBody.byteLength);
        } catch (err) {
          stats.putErr++;
          console.error(`[r2-cache-proxy] failed reading PUT body for ${pathname}: ${err.message}`);
          respondText(res, 400, "Bad Request\n");
          return;
        }
      }
    }

    let upstreamReq;
    try {
      upstreamReq = transport.request(
        {
          protocol: endpointUrl.protocol,
          hostname: endpointUrl.hostname,
          port: endpointUrl.port || (isHttps ? 443 : 80),
          path: canonicalUri,
          method,
          headers: upstreamHeaders,
          agent,
        },
        (upstreamRes) => {
          const status = upstreamRes.statusCode || 502;
          if (method === "HEAD") {
            const headers = {};
            if (status === 200) {
              stats.headHits++;
              headers["Content-Type"] = "application/octet-stream";
              if (upstreamRes.headers["content-length"] !== undefined) {
                headers["Content-Length"] = String(upstreamRes.headers["content-length"]);
              }
            } else {
              stats.headMisses++;
            }
            res.writeHead(status, headers);
            res.end();
            upstreamRes.resume();
            return;
          }

          if (method === "GET") {
            if (status === 200) {
              stats.getHits++;
              const headers = { "Content-Type": "application/octet-stream" };
              if (upstreamRes.headers["content-length"] !== undefined) {
                headers["Content-Length"] = String(upstreamRes.headers["content-length"]);
              }
              res.writeHead(200, headers);
              upstreamRes.pipe(res);
            } else {
              stats.getMisses++;
              upstreamRes.resume();
              respondText(res, status, status === 404 ? "Not Found\n" : `Upstream returned ${status}\n`);
            }
            return;
          }

          // PUT
          if (status >= 200 && status < 300) {
            stats.putOk++;
            upstreamRes.resume();
            res.writeHead(200, { "Content-Length": "0" });
            res.end();
          } else {
            stats.putErr++;
            upstreamRes.resume();
            respondText(res, status, `Upstream PUT returned ${status}\n`);
          }
        },
      );
    } catch (err) {
      stats.upstreamErr++;
      console.error(`[r2-cache-proxy] request setup error ${method} ${pathname}: ${err.message}`);
      respondText(res, 502, "Bad Gateway\n");
      return;
    }

    upstreamReq.on("error", (err) => {
      stats.upstreamErr++;
      console.error(`[r2-cache-proxy] upstream error ${method} ${pathname}: ${err.message}`);
      respondText(res, 502, "Bad Gateway\n");
    });

    req.on("aborted", () => {
      upstreamReq.destroy();
    });

    if (method === "PUT") {
      if (bufferedBody !== null) {
        upstreamReq.end(bufferedBody);
      } else {
        req.pipe(upstreamReq);
      }
    } else {
      upstreamReq.end();
    }
  });

  server.stats = stats;
  server.on("close", () => {
    agent.destroy();
  });

  return server;
}

function runWrappedCommand(cmd, cmdArgs, server) {
  const child = spawn(cmd, cmdArgs, { stdio: "inherit" });
  const forwardSignal = (sig) => {
    if (!child.killed) {
      child.kill(sig);
    }
  };
  const onSigint = () => forwardSignal("SIGINT");
  const onSigterm = () => forwardSignal("SIGTERM");
  process.on("SIGINT", onSigint);
  process.on("SIGTERM", onSigterm);

  const finish = (code) => {
    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
    if (server) {
      console.log(`[r2-cache-proxy] stats: ${formatStats(server.stats)}`);
      server.close(() => process.exit(code));
    } else {
      process.exit(code);
    }
  };

  child.on("error", (err) => {
    console.error(`[r2-cache-proxy] failed to spawn ${cmd}: ${err.message}`);
    finish(1);
  });

  child.on("exit", (code, signal) => {
    if (typeof code === "number") {
      finish(code);
    } else {
      console.error(`[r2-cache-proxy] child exited via signal ${signal}`);
      finish(1);
    }
  });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMainModule()) {
  const rawArgs = process.argv.slice(2);
  const sep = rawArgs.indexOf("--");
  const hasWrapperCmd = sep !== -1 && rawArgs.length > sep + 1;
  const cmd = hasWrapperCmd ? rawArgs[sep + 1] : null;
  const cmdArgs = hasWrapperCmd ? rawArgs.slice(sep + 2) : [];

  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();

  if (cmd && (!accessKeyId || !secretAccessKey)) {
    console.log("[r2-cache-proxy] R2 credentials not set; running command without remote cache.");
    runWrappedCommand(cmd, cmdArgs, null);
  } else {
    const host = process.env.R2_PROXY_HOST || "127.0.0.1";
    const port = Number(process.env.R2_PROXY_PORT || "9092");
    const readOnly = /^(1|true|yes)$/i.test(process.env.R2_READ_ONLY || "");

    const server = createProxyServer({
      endpoint: process.env.R2_ENDPOINT,
      bucket: process.env.R2_BUCKET || "ducks-bazel-cache",
      region: process.env.R2_REGION || "auto",
      accessKeyId,
      secretAccessKey,
      readOnly,
    });

    server.listen(port, host, () => {
      console.log(
        `[r2-cache-proxy] listening on http://${host}:${port} (bucket=${process.env.R2_BUCKET || "ducks-bazel-cache"}, readOnly=${readOnly})`,
      );
      if (cmd) {
        runWrappedCommand(cmd, cmdArgs, server);
      }
    });

    if (!cmd) {
      for (const sig of ["SIGINT", "SIGTERM"]) {
        process.on(sig, () => {
          console.log(`[r2-cache-proxy] stats: ${formatStats(server.stats)}`);
          server.close(() => process.exit(0));
        });
      }
    }
  }
}
