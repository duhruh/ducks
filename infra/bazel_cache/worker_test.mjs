import assert from "node:assert/strict";
import { describe, it } from "node:test";
import worker from "./worker.js";

const HELLO_SHA256 = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
const READ_TOKEN = "test-read-token-123";
const WRITE_TOKEN = "test-write-token-456";

function createMockBucket() {
  const store = new Map();
  return {
    async head(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return { size: entry.bytes.byteLength, httpEtag: `"${entry.bytes.byteLength}"` };
    },
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        size: entry.bytes.byteLength,
        httpEtag: `"${entry.bytes.byteLength}"`,
        body: new ReadableStream({
          start(controller) {
            if (entry.bytes.byteLength > 0) {
              controller.enqueue(entry.bytes);
            }
            controller.close();
          },
        }),
      };
    },
    async put(key, value) {
      let bytes;
      if (value instanceof Uint8Array) {
        bytes = value;
      } else if (value instanceof ReadableStream) {
        const reader = value.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value: chunk } = await reader.read();
          if (done) break;
          chunks.push(chunk);
          total += chunk.byteLength;
        }
        bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        bytes = new TextEncoder().encode(String(value));
      }
      store.set(key, { bytes });
    },
  };
}

function makeEnv() {
  return {
    CACHE_BUCKET: createMockBucket(),
    READ_TOKEN,
    WRITE_TOKEN,
  };
}

function makeReq(path, options = {}) {
  return new Request(`https://cache.ducks.duhruh.dev${path}`, options);
}

describe("ducks-bazel-cache worker", () => {
  it("responds 200 on GET and HEAD /healthz without auth", async () => {
    const env = makeEnv();
    const getRes = await worker.fetch(makeReq("/healthz"), env);
    assert.equal(getRes.status, 200);
    assert.equal(await getRes.text(), "ok\n");

    const headRes = await worker.fetch(makeReq("/healthz", { method: "HEAD" }), env);
    assert.equal(headRes.status, 200);
    assert.equal(await headRes.text(), "");
  });

  it("rejects missing or invalid bearer tokens with 401", async () => {
    const env = makeEnv();
    const noAuth = await worker.fetch(makeReq(`/cas/${HELLO_SHA256}`), env);
    assert.equal(noAuth.status, 401);

    const badAuth = await worker.fetch(
      makeReq(`/cas/${HELLO_SHA256}`, {
        headers: { Authorization: "Bearer wrong-token" },
      }),
      env,
    );
    assert.equal(badAuth.status, 401);
  });

  it("rejects invalid paths and unsupported methods", async () => {
    const env = makeEnv();
    const badPath = await worker.fetch(
      makeReq("/cas/not-a-hash", {
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(badPath.status, 404);

    const badKind = await worker.fetch(
      makeReq(`/other/${HELLO_SHA256}`, {
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(badKind.status, 404);

    const badMethod = await worker.fetch(
      makeReq(`/cas/${HELLO_SHA256}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${WRITE_TOKEN}` },
      }),
      env,
    );
    assert.equal(badMethod.status, 405);
    assert.equal(badMethod.headers.get("Allow"), "GET, HEAD, PUT");
  });

  it("allows READ_TOKEN to read and denies PUT with 403", async () => {
    const env = makeEnv();
    const missHead = await worker.fetch(
      makeReq(`/cas/${HELLO_SHA256}`, {
        method: "HEAD",
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(missHead.status, 404);

    const deniedPut = await worker.fetch(
      makeReq(`/cas/${HELLO_SHA256}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
        body: "hello",
      }),
      env,
    );
    assert.equal(deniedPut.status, 403);
  });

  it("round-trips binary payloads with WRITE_TOKEN and READ_TOKEN and no-transform header", async () => {
    const env = makeEnv();
    const payload = new Uint8Array([0x00, 0x01, 0x02, 0xff, 0x7f, 0x80, 0x10]);

    const putRes = await worker.fetch(
      makeReq(`/ac/${HELLO_SHA256}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${WRITE_TOKEN}` },
        body: payload,
      }),
      env,
    );
    assert.equal(putRes.status, 200);

    const headRes = await worker.fetch(
      makeReq(`/ac/${HELLO_SHA256}`, {
        method: "HEAD",
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get("Content-Type"), "application/octet-stream");
    assert.equal(headRes.headers.get("Content-Length"), String(payload.byteLength));
    assert.equal(headRes.headers.get("Cache-Control"), "no-transform");

    const getRes = await worker.fetch(
      makeReq(`/ac/${HELLO_SHA256}`, {
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get("Content-Type"), "application/octet-stream");
    assert.equal(getRes.headers.get("Content-Length"), String(payload.byteLength));
    assert.equal(getRes.headers.get("Cache-Control"), "no-transform");
    const gotBytes = new Uint8Array(await getRes.arrayBuffer());
    assert.deepEqual(gotBytes, payload);
  });

  it("rejects PUT with Content-Length over 100 MiB with 413", async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      makeReq(`/cas/${HELLO_SHA256}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${WRITE_TOKEN}`,
          "Content-Length": String(101 * 1024 * 1024),
        },
        body: "tiny",
      }),
      env,
    );
    assert.equal(res.status, 413);
  });

  it("stores empty body PUT cleanly", async () => {
    const env = makeEnv();
    const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const putRes = await worker.fetch(
      makeReq(`/cas/${emptyHash}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${WRITE_TOKEN}` },
      }),
      env,
    );
    assert.equal(putRes.status, 200);

    const getRes = await worker.fetch(
      makeReq(`/cas/${emptyHash}`, {
        headers: { Authorization: `Bearer ${READ_TOKEN}` },
      }),
      env,
    );
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get("Content-Length"), "0");
    assert.equal((await getRes.arrayBuffer()).byteLength, 0);
  });
});
