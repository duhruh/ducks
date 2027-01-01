export type AvatarPresetId =
  | "classic-duck"
  | "gold-duck"
  | "neon-duck"
  | "studio-mic"
  | "mixer-faders"
  | "headphones"
  | "waveform"
  | "vinyl";

export interface AvatarPreset {
  id: AvatarPresetId;
  label: string;
  url: string;
  bgGradient: string;
  accent: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "classic-duck",
    label: "Classic Duck",
    url: "https://duhruh.me/ducks/assets/ducks-icon.png",
    bgGradient: "linear-gradient(135deg, #10203a 0%, #091324 100%)",
    accent: "#ffd43b",
  },
  {
    id: "gold-duck",
    label: "Gold Duck",
    url: "https://duhruh.me/ducks/assets/avatars/gold-duck.svg",
    bgGradient: "linear-gradient(135deg, #ffd43b 0%, #f59e0b 100%)",
    accent: "#0b1322",
  },
  {
    id: "neon-duck",
    label: "Cyber Duck",
    url: "https://duhruh.me/ducks/assets/avatars/neon-duck.svg",
    bgGradient: "linear-gradient(135deg, #0b1c36 0%, #082f49 55%, #164e63 100%)",
    accent: "#00e5ff",
  },
  {
    id: "studio-mic",
    label: "Studio Mic",
    url: "https://duhruh.me/ducks/assets/avatars/studio-mic.svg",
    bgGradient: "linear-gradient(135deg, #1e3a8a 0%, #2979ff 100%)",
    accent: "#e0f2fe",
  },
  {
    id: "mixer-faders",
    label: "Mixer Console",
    url: "https://duhruh.me/ducks/assets/avatars/mixer-faders.svg",
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
    accent: "#22c55e",
  },
  {
    id: "headphones",
    label: "Monitor Cans",
    url: "https://duhruh.me/ducks/assets/avatars/headphones.svg",
    bgGradient: "linear-gradient(135deg, #312e81 0%, #4f46e5 100%)",
    accent: "#f8fafc",
  },
  {
    id: "waveform",
    label: "Waveform",
    url: "https://duhruh.me/ducks/assets/avatars/waveform.svg",
    bgGradient: "linear-gradient(135deg, #064e3b 0%, #059669 100%)",
    accent: "#a7f3d0",
  },
  {
    id: "vinyl",
    label: "Vinyl Deck",
    url: "https://duhruh.me/ducks/assets/avatars/vinyl.svg",
    bgGradient: "linear-gradient(135deg, #3f1d38 0%, #1e1b4b 100%)",
    accent: "#fb7185",
  },
];

export interface AvatarUrlValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function findAvatarPresetByUrl(
  url?: string | null
): AvatarPreset | undefined {
  if (!url) {
    return undefined;
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return undefined;
  }
  return AVATAR_PRESETS.find((preset) => preset.url === trimmed);
}

export function validateAvatarUrl(raw: string): AvatarUrlValidationResult {
  const normalized = raw.trim();
  if (normalized === "") {
    return { valid: true, normalized: "" };
  }
  if (normalized.length > 2048) {
    return {
      valid: false,
      normalized,
      error: "Image URL must be 2048 characters or fewer.",
    };
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "https:" || !parsed.hostname) {
      return {
        valid: false,
        normalized,
        error: "Avatar URL must be a valid https:// image link.",
      };
    }
    return { valid: true, normalized };
  } catch {
    return {
      valid: false,
      normalized,
      error: "Avatar URL must be a valid https:// image link.",
    };
  }
}

export async function buildGravatarUrl(
  email: string,
  size = 160
): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `https://www.gravatar.com/avatar/${hex}?s=${size}&d=404`;
}

export function isGravatarUrl(url?: string | null): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "www.gravatar.com" ||
        parsed.hostname === "gravatar.com") &&
      parsed.pathname.startsWith("/avatar/")
    );
  } catch {
    return false;
  }
}

export function getUserInitials(name?: string, email?: string): string {
  const source = (name || email || "DU").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
