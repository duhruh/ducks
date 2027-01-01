import { describe, expect, it } from "vitest";
import {
  buildChainDeepLinkUrl,
  buildChainShareWebUrl,
  buildCreatorProfileWebUrl,
  isValidChainId,
  parseDucksDeepLink,
} from "./deepLinks";

describe("deepLinks", () => {
  it("validates chain IDs", () => {
    expect(isValidChainId("abc-123_XYZ")).toBe(true);
    expect(isValidChainId("ab")).toBe(false);
    expect(isValidChainId("bad/id")).toBe(false);
    expect(isValidChainId("bad id")).toBe(false);
    expect(isValidChainId("../escape")).toBe(false);
  });

  it("builds web share and desktop deep link URLs", () => {
    expect(buildChainShareWebUrl("abc-123")).toBe(
      "https://duhruh.me/ducks/chain.html?id=abc-123"
    );
    expect(buildChainDeepLinkUrl("abc-123")).toBe("ducks://chain/abc-123");
    expect(buildCreatorProfileWebUrl({ uuid: "owner-123", username: "alice" })).toBe(
      "https://duhruh.me/ducks/creator.html?id=owner-123"
    );
    expect(buildCreatorProfileWebUrl({ username: "DJ Quack" })).toBe(
      "https://duhruh.me/ducks/creator.html?u=DJ%20Quack"
    );
  });

  it("parses ducks://chain links in path and query forms", () => {
    expect(parseDucksDeepLink("ducks://chain/abc-123")).toEqual({
      kind: "chain",
      uuid: "abc-123",
    });
    expect(parseDucksDeepLink("ducks://chain?id=demo_chain-99")).toEqual({
      kind: "chain",
      uuid: "demo_chain-99",
    });
    expect(parseDucksDeepLink("ducks://chain/bad%20id")).toBeNull();
    expect(parseDucksDeepLink("ducks://chain/a")).toBeNull();
  });

  it("parses ducks://discover links with optional creator filter", () => {
    expect(parseDucksDeepLink("ducks://discover")).toEqual({
      kind: "discover",
    });
    expect(parseDucksDeepLink("ducks://discover?creator=DJ%20Quack")).toEqual({
      kind: "discover",
      creator: "DJ Quack",
    });
  });

  it("rejects non-ducks protocols and unknown hosts", () => {
    expect(parseDucksDeepLink("https://duhruh.me/ducks/chain.html?id=abc")).toBeNull();
    expect(parseDucksDeepLink("ducks://unknown/abc-123")).toBeNull();
    expect(parseDucksDeepLink("not a url")).toBeNull();
  });
});
