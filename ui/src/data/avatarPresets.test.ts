import { describe, expect, it } from "vitest";
import {
  AVATAR_PRESETS,
  buildGravatarUrl,
  findAvatarPresetByUrl,
  getUserInitials,
  isGravatarUrl,
  validateAvatarUrl,
} from "./avatarPresets";

describe("avatarPresets", () => {
  it("validates empty and HTTPS avatar URLs and rejects unsafe schemes or oversized values", () => {
    expect(validateAvatarUrl("")).toEqual({ valid: true, normalized: "" });
    expect(validateAvatarUrl("   ")).toEqual({ valid: true, normalized: "" });
    expect(
      validateAvatarUrl("  https://github.com/duhruh.png  ")
    ).toEqual({
      valid: true,
      normalized: "https://github.com/duhruh.png",
    });

    expect(validateAvatarUrl("http://example.com/a.png").valid).toBe(false);
    expect(validateAvatarUrl("javascript:alert(1)").valid).toBe(false);
    expect(validateAvatarUrl("data:image/png;base64,AAAA").valid).toBe(false);
    expect(validateAvatarUrl("not-a-url").valid).toBe(false);

    const tooLong = `https://example.com/${"a".repeat(2050)}.png`;
    expect(validateAvatarUrl(tooLong).valid).toBe(false);
    expect(validateAvatarUrl(tooLong).error).toContain("2048");
  });

  it("matches known avatar preset URLs with whitespace trimming", () => {
    const neon = AVATAR_PRESETS.find((p) => p.id === "neon-duck");
    expect(neon).toBeDefined();
    expect(findAvatarPresetByUrl(`  ${neon!.url}  `)?.id).toBe("neon-duck");
    expect(findAvatarPresetByUrl("https://example.com/unknown.png")).toBeUndefined();
    expect(findAvatarPresetByUrl("")).toBeUndefined();
  });

  it("builds a deterministic SHA-256 Gravatar URL", async () => {
    // SHA-256 of "test@example.com"
    const expectedHash =
      "973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b";
    const url = await buildGravatarUrl("  Test@Example.com ");
    expect(url).toBe(
      `https://www.gravatar.com/avatar/${expectedHash}?s=160&d=404`
    );
    expect(isGravatarUrl(url)).toBe(true);
    expect(isGravatarUrl("https://example.com/avatar/abc")).toBe(false);
  });

  it("computes user initials", () => {
    expect(getUserInitials("DJ Quack", "quack@ducks.audio")).toBe("DQ");
    expect(getUserInitials("duhruh", "d@duhruh.me")).toBe("DU");
    expect(getUserInitials("", "alice@example.com")).toBe("AL");
    expect(getUserInitials("", "")).toBe("DU");
  });
});
