import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { setLang } from "../lib/i18n";
import { loadOpenAtlas } from "./data";
import type { IdIndexFile } from "./localize";
import type { IndexFile } from "./types";

const SAMPLE_INDEX: IndexFile = {
  id: "word-atlas-open",
  name: "Word Atlas",
  count: 1,
  examples: 1,
  illustrated: 0,
  chunk: 100,
  topics: [["education", "教育"]],
  cefr: ["A1"],
  words: [["library", "library", "n. 图书馆", "/ˈlaɪbrəri/", 0, 0, 0, ""]],
};

const SAMPLE_ID_INDEX: IdIndexFile = {
  library: ["n. perpustakaan", "", 1],
};

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
  setLang("id");
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("loadOpenAtlas", () => {
  it("retries i18n/id/index.json once on network failure and applies Indonesian glosses", async () => {
    setLang("id");
    let idCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.endsWith("/i18n/id/index.json")) {
        idCalls++;
        if (idCalls === 1) throw new Error("temporary network glitch");
        return jsonResponse(SAMPLE_ID_INDEX);
      }
      if (u.endsWith("/index.json")) return jsonResponse(SAMPLE_INDEX);
      throw new Error(`unexpected fetch: ${u}`);
    }) as typeof fetch;

    const atlas = await loadOpenAtlas();
    assert.equal(idCalls, 2, "must retry i18n/id/index.json once after network failure");
    assert.equal(atlas.byId.get("library")?.zh, "n. perpustakaan");
    assert.equal(atlas.byId.get("library")?.translated, true);
  });

  it("retries i18n/id/index.json once on non-ok response and applies Indonesian glosses", async () => {
    setLang("id");
    let idCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.endsWith("/i18n/id/index.json")) {
        idCalls++;
        if (idCalls === 1) return new Response("service unavailable", { status: 503 });
        return jsonResponse(SAMPLE_ID_INDEX);
      }
      if (u.endsWith("/index.json")) return jsonResponse(SAMPLE_INDEX);
      throw new Error(`unexpected fetch: ${u}`);
    }) as typeof fetch;

    const atlas = await loadOpenAtlas();
    assert.equal(idCalls, 2, "must retry i18n/id/index.json once after non-ok status");
    assert.equal(atlas.byId.get("library")?.zh, "n. perpustakaan");
  });

  it("stops after one retry when both attempts fail and still returns an atlas", async () => {
    setLang("id");
    let idCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.endsWith("/i18n/id/index.json")) {
        idCalls++;
        return new Response("error", { status: 500 });
      }
      if (u.endsWith("/index.json")) return jsonResponse(SAMPLE_INDEX);
      throw new Error(`unexpected fetch: ${u}`);
    }) as typeof fetch;

    const atlas = await loadOpenAtlas();
    assert.equal(idCalls, 2, "must attempt at most twice (initial + 1 retry)");
    assert.equal(atlas.byId.get("library")?.zh, "");
    assert.equal(atlas.byId.get("library")?.translated, false);
  });

  it("does not retry on first-try success and skips i18n index in zh mode", async () => {
    setLang("id");
    let idCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.endsWith("/i18n/id/index.json")) {
        idCalls++;
        return jsonResponse(SAMPLE_ID_INDEX);
      }
      if (u.endsWith("/index.json")) return jsonResponse(SAMPLE_INDEX);
      throw new Error(`unexpected fetch: ${u}`);
    }) as typeof fetch;

    const idAtlas = await loadOpenAtlas();
    assert.equal(idCalls, 1);
    assert.equal(idAtlas.byId.get("library")?.zh, "n. perpustakaan");

    setLang("zh");
    idCalls = 0;
    const zhAtlas = await loadOpenAtlas();
    assert.equal(idCalls, 0);
    assert.equal(zhAtlas.byId.get("library")?.zh, "n. 图书馆");
  });
});
