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

export function createProxyServer({
  endpoint,
  bucket = "ducks-bazel-cache",
  region = "auto",
  accessKeyId,
  secretAccessKey,
  readOnly = false,
  maxSockets = 64,
}) {
  if (!endpoint) {
    throw new Error("R2_ENDPOINT is required");
  }
  if (!accessKeyId || !secretAccessKey) {
    throw new Error("R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required");
  }

  const endpointUrl = new URL(endpoint);
  const isHttps = endpointUrl.protocol === "https:";
  const transport = isHttps ? https : http;
  const agent = new transport.Agent({ keepAlive: true, maxSockets });
  const basePath = endpointUrl.pathname.replace(/\/+$/, "");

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
      respondText(res, 403, "Forbidden (read-only cache proxy)\n");
      return;
    }

    const canonicalUri = `${basePath}/${bucket}/${match[1]}/${match[2]}`;
    const authHeaders = signS3Request({
      method,
      host: endpointUrl.host,
      canonicalUri,
      region,
      accessKeyId,
      secretAccessKey,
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
          console.error(`[r2-cache-proxy] failed reading PUT body for ${pathname}: ${err.message}`);
          respondText(res, 400, "Bad Request\n");
          return;
        }
      }
    }

    const upstreamReq = transport.request(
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
            headers["Content-Type"] = "application/octet-stream";
            if (upstreamRes.headers["content-length"] !== undefined) {
              headers["Content-Length"] = String(upstreamRes.headers["content-length"]);
            }
          }
          res.writeHead(status, headers);
          res.end();
          upstreamRes.resume();
          return;
        }

        if (method === "GET") {
          if (status === 200) {
            const headers = { "Content-Type": "application/octet-stream" };
            if (upstreamRes.headers["content-length"] !== undefined) {
              headers["Content-Length"] = String(upstreamRes.headers["content-length"]);
            }
            res.writeHead(200, headers);
            upstreamRes.pipe(res);
          } else {
            upstreamRes.resume();
            respondText(res, status, status === 404 ? "Not Found\n" : `Upstream returned ${status}\n`);
          }
          return;
        }

        // PUT
        if (status >= 200 && status < 300) {
          upstreamRes.resume();
          res.writeHead(200, { "Content-Length": "0" });
          res.end();
        } else {
          upstreamRes.resume();
          respondText(res, status, `Upstream PUT returned ${status}\n`);
        }
      },
    );

    upstreamReq.on("error", (err) => {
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

  server.on("close", () => {
    agent.destroy();
  });

  return server;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMainModule()) {
  const host = process.env.R2_PROXY_HOST || "127.0.0.1";
  const port = Number(process.env.R2_PROXY_PORT || "9092");
  const readOnly = /^(1|true|yes)$/i.test(process.env.R2_READ_ONLY || "");

  const server = createProxyServer({
    endpoint: process.env.R2_ENDPOINT,
    bucket: process.env.R2_BUCKET || "ducks-bazel-cache",
    region: process.env.R2_REGION || "auto",
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    readOnly,
  });

  server.listen(port, host, () => {
    console.log(
      `[r2-cache-proxy] listening on http://${host}:${port} (bucket=${process.env.R2_BUCKET || "ducks-bazel-cache"}, readOnly=${readOnly})`,
    );
  });

  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => {
      server.close(() => process.exit(0));
    });
  }
}
