import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EXPECTED_SIZES = [16, 24, 32, 48, 64, 128, 256];

describe("Windows taskbar icon configuration", () => {
  it("sets AppUserModelId to match Velopack's shortcut AUMID", () => {
    const electronMain = fs.readFileSync(
      path.join(PUBLIC_DIR, "electron.js"),
      "utf8"
    );

    expect(electronMain).toMatch(
      /if\s*\(\s*process\.platform\s*===\s*"win32"\s*\)\s*\{[\s\S]*?app\.setAppUserModelId\("velopack\.Ducks"\)/
    );
  });

  it("encodes favicon.ico with uncompressed 32bpp BMP layers up to 128px and PNG at 256px", () => {
    const ico = fs.readFileSync(path.join(PUBLIC_DIR, "favicon.ico"));

    // ICONDIR header
    expect(ico.readUInt16LE(0)).toBe(0); // idReserved
    expect(ico.readUInt16LE(2)).toBe(1); // idType (ICON)
    const count = ico.readUInt16LE(4);
    expect(count).toBeGreaterThanOrEqual(EXPECTED_SIZES.length);

    const seenSizes = new Set<number>();

    for (let i = 0; i < count; i++) {
      const entryOffset = 6 + i * 16;
      const width = ico[entryOffset] === 0 ? 256 : ico[entryOffset];
      const height = ico[entryOffset + 1] === 0 ? 256 : ico[entryOffset + 1];
      const planes = ico.readUInt16LE(entryOffset + 4);
      const bitCount = ico.readUInt16LE(entryOffset + 6);
      const bytesInRes = ico.readUInt32LE(entryOffset + 8);
      const imageOffset = ico.readUInt32LE(entryOffset + 12);

      expect(width).toBe(height);
      expect(planes).toBe(1);
      expect(bitCount).toBe(32);
      expect(imageOffset + bytesInRes).toBeLessThanOrEqual(ico.length);

      const payload = ico.subarray(imageOffset, imageOffset + bytesInRes);
      seenSizes.add(width);

      if (width <= 128) {
        expect(payload.subarray(0, 8).equals(PNG_MAGIC)).toBe(false);
        expect(payload.readUInt32LE(0)).toBe(40); // biSize (BITMAPINFOHEADER)
        expect(payload.readInt32LE(4)).toBe(width); // biWidth
        expect(payload.readInt32LE(8)).toBe(height * 2); // biHeight (XOR + AND)
        expect(payload.readUInt16LE(12)).toBe(1); // biPlanes
        expect(payload.readUInt16LE(14)).toBe(32); // biBitCount
        expect(payload.readUInt32LE(16)).toBe(0); // biCompression (BI_RGB)
        const expectedSize =
          40 + width * height * 4 + Math.ceil(width / 32) * 4 * height;
        expect(bytesInRes).toBe(expectedSize);
      } else {
        expect(payload.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      }
    }

    for (const size of EXPECTED_SIZES) {
      expect(seenSizes.has(size)).toBe(true);
    }
  });
});
