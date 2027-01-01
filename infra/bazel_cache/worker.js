import { timingSafeEqual } from "node:crypto";

const CACHE_PATH_RE = /^\/(ac|cas)\/([0-9a-f]{64})$/;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB
const ALLOWED_METHODS = "GET, HEAD, PUT";
const encoder = new TextEncoder();

async function secretsEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || expected.length === 0) {
    return false;
  }
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return timingSafeEqual(new Uint8Array(providedHash), new Uint8Array(expectedHash));
}

function parseBearerToken(request) {
  const header = request.headers.get("Authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

function objectHeaders(obj) {
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Length": String(obj.size),
    "Cache-Control": "no-transform",
  });
  if (obj.httpEtag) {
    headers.set("ETag", obj.httpEtag);
  }
  return headers;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { method } = request;

    try {
      if (url.pathname === "/healthz") {
        if (method !== "GET" && method !== "HEAD") {
          return new Response("Method Not Allowed\n", {
            status: 405,
            headers: { Allow: "GET, HEAD" },
          });
        }
        return new Response(method === "HEAD" ? null : "ok\n", {
          status: 200,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }

      if (method !== "GET" && method !== "HEAD" && method !== "PUT") {
        return new Response("Method Not Allowed\n", {
          status: 405,
          headers: { Allow: ALLOWED_METHODS },
        });
      }

      const match = url.pathname.match(CACHE_PATH_RE);
      if (!match) {
        return new Response("Not Found\n", { status: 404 });
      }

      const token = parseBearerToken(request);
      if (!token) {
        return new Response("Unauthorized\n", {
          status: 401,
          headers: { "WWW-Authenticate": 'Bearer realm="ducks-bazel-cache"' },
        });
      }

      const [isWrite, isRead] = await Promise.all([
        secretsEqual(token, env.WRITE_TOKEN),
        secretsEqual(token, env.READ_TOKEN),
      ]);

      if (!isWrite && !isRead) {
        return new Response("Unauthorized\n", {
          status: 401,
          headers: { "WWW-Authenticate": 'Bearer realm="ducks-bazel-cache"' },
        });
      }

      const key = `${match[1]}/${match[2]}`;

      if (method === "HEAD") {
        const obj = await env.CACHE_BUCKET.head(key);
        if (!obj) {
          return new Response(null, { status: 404 });
        }
        return new Response(null, {
          status: 200,
          headers: objectHeaders(obj),
        });
      }

      if (method === "GET") {
        const obj = await env.CACHE_BUCKET.get(key);
        if (!obj) {
          return new Response("Not Found\n", { status: 404 });
        }
        return new Response(obj.body, {
          status: 200,
          headers: objectHeaders(obj),
        });
      }

      // PUT requires WRITE_TOKEN
      if (!isWrite) {
        return new Response("Forbidden\n", { status: 403 });
      }

      const contentLengthHeader = request.headers.get("Content-Length");
      if (contentLengthHeader !== null) {
        const contentLength = Number(contentLengthHeader);
        if (!Number.isFinite(contentLength) || contentLength < 0) {
          return new Response("Invalid Content-Length\n", { status: 400 });
        }
        if (contentLength > MAX_UPLOAD_BYTES) {
          return new Response("Payload Too Large\n", { status: 413 });
        }
      }

      const payload = request.body ?? new Uint8Array(0);
      await env.CACHE_BUCKET.put(key, payload, {
        httpMetadata: { contentType: "application/octet-stream" },
      });
      return new Response(null, { status: 200 });
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "cache request failed",
          method,
          path: url.pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return new Response("Internal Server Error\n", { status: 500 });
    }
  },
};
