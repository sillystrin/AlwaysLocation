/**
 * Offline Morton-order (Z-order) spatial hash encoder & decoder.
 *
 * Uses 25-bit quantized latitude and longitude interleaved into a 50-bit
 * Morton code, encoded as 10 Crockford Base32 characters (grouped 5-5 for
 * clear voice/radio readback). Avoids visually/phonetically ambiguous
 * characters (I, L, O, U).
 *
 * Resolution at equator: ~0.60 m latitude × ~1.19 m longitude (sub-meter at mid-latitudes).
 */

const AXIS_BITS = 25;
const AXIS_MAX = (1 << AXIS_BITS) - 1; // 33,554,431
const TOTAL_CHARS = 10; // 10 × 5 bits = 50 bits

// Crockford Base32 alphabet (32 characters, no I, L, O, U)
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const CHAR_TO_VAL: Record<string, number> = {};
for (let i = 0; i < ALPHABET.length; i += 1) {
  CHAR_TO_VAL[ALPHABET[i]] = i;
}
// Tolerate common human transcription swaps on decode
CHAR_TO_VAL['O'] = 0;
CHAR_TO_VAL['I'] = 1;
CHAR_TO_VAL['L'] = 1;

const NATO_PHONETIC: Record<string, string> = {
  '0': 'Zero',
  '1': 'One',
  '2': 'Two',
  '3': 'Three',
  '4': 'Four',
  '5': 'Five',
  '6': 'Six',
  '7': 'Seven',
  '8': 'Eight',
  '9': 'Nine',
  A: 'Alpha',
  B: 'Bravo',
  C: 'Charlie',
  D: 'Delta',
  E: 'Echo',
  F: 'Foxtrot',
  G: 'Golf',
  H: 'Hotel',
  J: 'Juliett',
  K: 'Kilo',
  M: 'Mike',
  N: 'November',
  P: 'Papa',
  Q: 'Quebec',
  R: 'Romeo',
  S: 'Sierra',
  T: 'Tango',
  V: 'Victor',
  W: 'Whiskey',
  X: 'X-ray',
  Y: 'Yankee',
  Z: 'Zulu',
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function quantize(value: number, min: number, max: number): number {
  const clamped = clamp(value, min, max);
  const ratio = (clamped - min) / (max - min);
  return Math.min(AXIS_MAX, Math.max(0, Math.floor(ratio * (AXIS_MAX + 1))));
}

function dequantize(q: number, min: number, max: number): number {
  // Return center of quantized cell to minimize round-trip error
  return min + ((q + 0.5) / (AXIS_MAX + 1)) * (max - min);
}

/** Interleave 25-bit lat (odd bits) and 25-bit lon (even bits) into a 50-bit BigInt */
function interleaveBits(latQ: number, lonQ: number): bigint {
  let code = 0n;
  for (let bit = AXIS_BITS - 1; bit >= 0; bit -= 1) {
    const latBit = BigInt((latQ >>> bit) & 1);
    const lonBit = BigInt((lonQ >>> bit) & 1);
    code = (code << 1n) | latBit;
    code = (code << 1n) | lonBit;
  }
  return code;
}

/** De-interleave a 50-bit Morton BigInt back into quantized (latQ, lonQ) */
function deinterleaveBits(code: bigint): { latQ: number; lonQ: number } {
  let latQ = 0;
  let lonQ = 0;
  for (let bit = AXIS_BITS - 1; bit >= 0; bit -= 1) {
    const shift = BigInt(bit * 2);
    const latBit = Number((code >> (shift + 1n)) & 1n);
    const lonBit = Number((code >> shift) & 1n);
    latQ = (latQ << 1) | latBit;
    lonQ = (lonQ << 1) | lonBit;
  }
  return { latQ, lonQ };
}

/** Format a raw 10-char Crockford Base32 string as XXXXX-XXXXX */
export function formatMortonHash(raw: string): string {
  const clean = normalizeHashInput(raw);
  if (clean.length <= 5) return clean;
  return `${clean.slice(0, 5)}-${clean.slice(5, 10)}`;
}

/** Strip spaces, hyphens, optional LH prefix, and uppercase */
export function normalizeHashInput(input: string): string {
  let cleaned = input.toUpperCase().replace(/[\s-]/g, '');
  if (cleaned.startsWith('LH') && cleaned.length === TOTAL_CHARS + 2) {
    cleaned = cleaned.slice(2);
  }
  return cleaned;
}

/** Encode latitude/longitude into a formatted 10-character Morton-order hash */
export function encodeMortonHash(lat: number, lon: number): string {
  const safeLat = Number.isFinite(lat) ? lat : 0;
  const safeLon = Number.isFinite(lon) ? lon : 0;

  const latQ = quantize(safeLat, -90, 90);
  const lonQ = quantize(safeLon, -180, 180);
  const code = interleaveBits(latQ, lonQ);

  const chars = new Array<string>(TOTAL_CHARS);
  let remaining = code;
  for (let i = TOTAL_CHARS - 1; i >= 0; i -= 1) {
    const idx = Number(remaining & 31n);
    chars[i] = ALPHABET[idx];
    remaining >>= 5n;
  }

  const raw = chars.join('');
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

/** Check whether a string is a valid 10-character Morton-order hash */
export function isValidMortonHash(hash: string): boolean {
  const cleaned = normalizeHashInput(hash);
  if (cleaned.length !== TOTAL_CHARS) return false;
  for (let i = 0; i < cleaned.length; i += 1) {
    if (CHAR_TO_VAL[cleaned[i]] === undefined) {
      return false;
    }
  }
  return true;
}

/** Decode a formatted or raw Morton-order hash back into latitude/longitude */
export function decodeMortonHash(hash: string): { lat: number; lon: number } | null {
  const cleaned = normalizeHashInput(hash);
  if (cleaned.length !== TOTAL_CHARS) return null;

  let code = 0n;
  for (let i = 0; i < cleaned.length; i += 1) {
    const val = CHAR_TO_VAL[cleaned[i]];
    if (val === undefined) return null;
    code = (code << 5n) | BigInt(val);
  }

  const { latQ, lonQ } = deinterleaveBits(code);
  return {
    lat: dequantize(latQ, -90, 90),
    lon: dequantize(lonQ, -180, 180),
  };
}

/** Convert a Morton hash into grouped NATO phonetic words for radio/phone callouts */
export function hashToPhonetic(hash: string): string[] {
  const cleaned = normalizeHashInput(hash);
  const words: string[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const mapped =
      ch === 'O' ? '0' : ch === 'I' || ch === 'L' ? '1' : ch;
    if (NATO_PHONETIC[mapped]) {
      words.push(NATO_PHONETIC[mapped]);
    }
  }
  return words;
}

/** Approximate cell dimensions in meters at a given latitude */
export function getCellResolutionMeters(lat: number): { latMeters: number; lonMeters: number } {
  const latDeg = 180 / (AXIS_MAX + 1);
  const lonDeg = 360 / (AXIS_MAX + 1);
  const latMeters = latDeg * 111320;
  const lonMeters = lonDeg * 111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  return {
    latMeters: Number(latMeters.toFixed(2)),
    lonMeters: Number(lonMeters.toFixed(2)),
  };
}
