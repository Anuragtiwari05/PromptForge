import { createHash } from "node:crypto";

/**
 * The visitor's IP from the platform's headers. On Vercel the platform sets
 * these itself, so a visitor cannot spoof them. Locally there may be no header
 * at all, which falls back to a shared "unknown" bucket.
 */
export function getClientIp(headers: Headers): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const candidate of candidates) {
    const ip = candidate?.trim();
    if (ip) return ip;
  }
  return "unknown";
}

/**
 * sha256 of the IP plus the secret salt, as hex. Raw IPs are never stored; the
 * salt stops anyone reversing the hash by trying every IPv4 address.
 */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}
