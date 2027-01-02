import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createProxyServer, signS3Request } from "./r2_cache_proxy.mjs";

const HELLO_SHA256 = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const PROXY_SCRIPT = fileURLToPath(new URL("./r2_cache_proxy.mjs", import.meta.url));

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

describe("signS3Request", () => {
  it("produces valid AWS4-HMAC-SHA256 headers", () => {
    const headers = signS3Request({
      method: "GET",
      host: "acct.r2.cloudflarestorage.com",
      canonicalUri: `/ducks-bazel-cache/cas/${HELLO_SHA256}`,
      region: "auto",
      accessKeyId: "AKID123",
      secretAccessKey: "SECRET456",
      date: new Date("2027-01-01T12:34:56.789Z"),
    });
    assert.equal(headers["x-amz-date"], "20270101T123456Z");
    assert.equal(headers["x-amz-content-sha256"], "UNSIGNED-PAYLOAD");
    assert.match(
      headers.Authorization,
      /^AWS4-HMAC-SHA256 Credential=AKID123\/20270101\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });
});

describe("r2_cache_proxy server", () => {
  const store = new Map();
  const seenRequests = [];
  let mockS3;
  let mockPort;
  let rwProxy;
  let rwPort;
  let roProxy;
  let roPort;

  before(async () => {
    mockS3 = http.createServer(async (req, res) => {
      seenRequests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
      });

      if (req.method === "PUT") {
        const body = await readBody(req);
        store.set(req.url, body);
        res.writeHead(200);
        res.end();
        return;
      }

      if (req.method === "HEAD") {
        const val = store.get(req.url);
        if (!val) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Length": String(val.byteLength) });
        res.end();
        return;
      }

      if (req.method === "GET") {
        const val = store.get(req.url);
        if (!val) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Length": String(val.byteLength) });
        res.end(val);
        return;
      }

      res.writeHead(405);
      res.end();
    });
    mockPort = await listen(mockS3);

    rwProxy = createProxyServer({
      endpoint: `http://127.0.0.1:${mockPort}`,
      bucket: "ducks-bazel-cache",
      region: "auto",
      accessKeyId: "test-ak",
      secretAccessKey: "test-sk",
      readOnly: false,
    });
    rwPort = await listen(rwProxy);

    roProxy = createProxyServer({
      endpoint: `http://127.0.0.1:${mockPort}`,
      bucket: "ducks-bazel-cache",
      region: "auto",
      accessKeyId: "test-ak-ro",
      secretAccessKey: "test-sk-ro",
      readOnly: true,
    });
    roPort = await listen(roProxy);
  });

  after(async () => {
    await Promise.all([close(rwProxy), close(roProxy), close(mockS3)]);
  });

  it("responds 200 on GET and HEAD /healthz", async () => {
    const getRes = await fetch(`http://127.0.0.1:${rwPort}/healthz`);
    assert.equal(getRes.status, 200);
    assert.equal(await getRes.text(), "ok\n");

    const headRes = await fetch(`http://127.0.0.1:${rwPort}/healthz`, { method: "HEAD" });
    assert.equal(headRes.status, 200);
  });

  it("rejects invalid paths and unsupported methods", async () => {
    const badPath = await fetch(`http://127.0.0.1:${rwPort}/cas/not-a-hash`);
    assert.equal(badPath.status, 404);

    const badMethod = await fetch(`http://127.0.0.1:${rwPort}/cas/${HELLO_SHA256}`, {
      method: "DELETE",
    });
    assert.equal(badMethod.status, 405);
    assert.equal(badMethod.headers.get("allow"), "GET, HEAD, PUT");
  });

  it("returns 404 on cache miss, signs upstream requests with SigV4, and updates stats", async () => {
    seenRequests.length = 0;
    const beforeMisses = rwProxy.stats.getMisses;
    const miss = await fetch(`http://127.0.0.1:${rwPort}/cas/${HELLO_SHA256}`);
    assert.equal(miss.status, 404);
    assert.equal(rwProxy.stats.getMisses, beforeMisses + 1);
    assert.equal(seenRequests.length, 1);
    assert.equal(seenRequests[0].url, `/ducks-bazel-cache/cas/${HELLO_SHA256}`);
    assert.equal(seenRequests[0].headers["x-amz-content-sha256"], "UNSIGNED-PAYLOAD");
    assert.match(seenRequests[0].headers.authorization, /^AWS4-HMAC-SHA256 /);
  });

  it("round-trips binary payloads on /ac and /cas and updates hit/put stats", async () => {
    const payload = new Uint8Array([0x00, 0x01, 0x7f, 0x80, 0xfe, 0xff]);
    const beforePut = rwProxy.stats.putOk;
    const beforeHead = rwProxy.stats.headHits;
    const beforeGet = rwProxy.stats.getHits;

    for (const kind of ["ac", "cas"]) {
      const putRes = await fetch(`http://127.0.0.1:${rwPort}/${kind}/${HELLO_SHA256}`, {
        method: "PUT",
        body: payload,
      });
      assert.equal(putRes.status, 200);

      const headRes = await fetch(`http://127.0.0.1:${rwPort}/${kind}/${HELLO_SHA256}`, {
        method: "HEAD",
      });
      assert.equal(headRes.status, 200);
      assert.equal(headRes.headers.get("content-length"), String(payload.byteLength));
      assert.equal(headRes.headers.get("content-type"), "application/octet-stream");

      const getRes = await fetch(`http://127.0.0.1:${rwPort}/${kind}/${HELLO_SHA256}`);
      assert.equal(getRes.status, 200);
      const got = new Uint8Array(await getRes.arrayBuffer());
      assert.deepEqual(got, payload);
    }

    assert.equal(rwProxy.stats.putOk, beforePut + 2);
    assert.equal(rwProxy.stats.headHits, beforeHead + 2);
    assert.equal(rwProxy.stats.getHits, beforeGet + 2);
  });

  it("handles empty PUT cleanly", async () => {
    const putRes = await fetch(`http://127.0.0.1:${rwPort}/cas/${EMPTY_SHA256}`, {
      method: "PUT",
      headers: { "Content-Length": "0" },
    });
    assert.equal(putRes.status, 200);

    const getRes = await fetch(`http://127.0.0.1:${rwPort}/cas/${EMPTY_SHA256}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get("content-length"), "0");
    assert.equal((await getRes.arrayBuffer()).byteLength, 0);
  });

  it("rejects PUT with 403 locally in read-only mode without hitting upstream", async () => {
    seenRequests.length = 0;
    const beforeErr = roProxy.stats.putErr;
    const res = await fetch(`http://127.0.0.1:${roPort}/cas/${HELLO_SHA256}`, {
      method: "PUT",
      body: "should-be-blocked",
    });
    assert.equal(res.status, 403);
    assert.equal(roProxy.stats.putErr, beforeErr + 1);
    assert.equal(seenRequests.length, 0);
  });

  it("serves requests in wrapper mode and prints stats before exiting with child status", () => {
    const wrapperPort = 19193;
    const childCode = `
      fetch("http://127.0.0.1:${wrapperPort}/healthz")
        .then(r => process.exit(r.status === 200 ? 0 : 2))
        .catch(() => process.exit(3));
    `;
    const result = spawnSync(
      process.execPath,
      [PROXY_SCRIPT, "--", process.execPath, "-e", childCode],
      {
        env: {
          ...process.env,
          R2_ENDPOINT: `http://127.0.0.1:${mockPort}`,
          R2_BUCKET: "ducks-bazel-cache",
          R2_ACCESS_KEY_ID: "test-ak",
          R2_SECRET_ACCESS_KEY: "test-sk",
          R2_PROXY_PORT: String(wrapperPort),
        },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, `stderr=${result.stderr} stdout=${result.stdout}`);
    assert.match(result.stdout, /\[r2-cache-proxy\] stats: GET /);
  });

  it("propagates non-zero child exit code in wrapper mode without credentials", () => {
    const result = spawnSync(
      process.execPath,
      [PROXY_SCRIPT, "--", process.execPath, "-e", "process.exit(7)"],
      {
        env: {
          ...process.env,
          R2_ACCESS_KEY_ID: "",
          R2_SECRET_ACCESS_KEY: "",
        },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 7);
    assert.match(result.stdout, /R2 credentials not set/);
  });
});
