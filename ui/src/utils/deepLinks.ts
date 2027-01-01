export const SHARE_WEB_BASE_URL = "https://duhruh.me/ducks/chain.html";
export const CREATOR_WEB_BASE_URL = "https://duhruh.me/ducks/creator.html";

const VALID_CHAIN_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

export type DucksDeepLink =
  | { kind: "chain"; uuid: string }
  | { kind: "discover"; creator?: string };

export function isValidChainId(id: string): boolean {
  return VALID_CHAIN_ID_RE.test(id);
}

export function buildChainShareWebUrl(uuid: string): string {
  return `${SHARE_WEB_BASE_URL}?id=${encodeURIComponent(uuid.trim())}`;
}

export function buildCreatorProfileWebUrl(creator: {
  uuid?: string;
  username?: string;
}): string {
  const uuid = (creator.uuid ?? "").trim();
  if (uuid && isValidChainId(uuid)) {
    return `${CREATOR_WEB_BASE_URL}?id=${encodeURIComponent(uuid)}`;
  }
  const username = (creator.username ?? "").trim();
  return `${CREATOR_WEB_BASE_URL}?u=${encodeURIComponent(username)}`;
}

export function buildChainDeepLinkUrl(uuid: string): string {
  return `ducks://chain/${encodeURIComponent(uuid.trim())}`;
}

export function parseDucksDeepLink(rawUrl: string): DucksDeepLink | null {
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol.toLowerCase() !== "ducks:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const pathSegments = parsed.pathname
    .split("/")
    .map((seg) => seg.trim())
    .filter(Boolean);

  if (host === "chain") {
    const rawId =
      pathSegments[0] ?? parsed.searchParams.get("id") ?? "";
    let decodedId = rawId;
    try {
      decodedId = decodeURIComponent(rawId);
    } catch {
      return null;
    }
    decodedId = decodedId.trim();
    if (!isValidChainId(decodedId)) {
      return null;
    }
    return { kind: "chain", uuid: decodedId };
  }

  if (host === "discover") {
    const creator = parsed.searchParams.get("creator")?.trim();
    if (creator) {
      return { kind: "discover", creator };
    }
    return { kind: "discover" };
  }

  return null;
}
