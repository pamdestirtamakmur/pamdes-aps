export function normalizeAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function hashAccessCode(raw: string): Promise<string> {
  const normalized = normalizeAccessCode(raw);
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateRandomAccessCode(prefix = ''): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2);
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${cleanPrefix}${digits}`;
}
