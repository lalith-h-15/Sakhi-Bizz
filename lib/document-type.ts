/** The database keeps no larger file. The phone makes photos smaller before it sends them. */
export const MAX_DOCUMENT_BYTES = 700_000;

const STARTS: [string, number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
];

/** Reads the type from the first bytes. Null for anything but a photo or a PDF. */
export function documentType(bytes: Uint8Array): string | null {
  return STARTS.find(([, start]) => start.every((byte, n) => bytes[n] === byte))?.[0] ?? null;
}
