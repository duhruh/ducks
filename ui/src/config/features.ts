export function isCloudAccountsEnabled(): boolean {
  return (
    String(import.meta.env.VITE_ENABLE_CLOUD_ACCOUNTS ?? "").toLowerCase() ===
    "true"
  );
}
