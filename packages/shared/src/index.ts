export interface Clock {
  nowMs(): number;
  nowIso(): string;
}

export class SystemClock implements Clock {
  nowMs(): number {
    return Date.now();
  }

  nowIso(): string {
    return new Date(this.nowMs()).toISOString();
  }
}

export class ManualClock implements Clock {
  private currentMs: number;

  constructor(initialIsoOrMs: string | number = "2026-03-15T09:00:00.000Z") {
    this.currentMs =
      typeof initialIsoOrMs === "number" ? initialIsoOrMs : Date.parse(initialIsoOrMs);
    if (Number.isNaN(this.currentMs)) {
      throw new Error(`Invalid initial timestamp: ${String(initialIsoOrMs)}`);
    }
  }

  nowMs(): number {
    return this.currentMs;
  }

  nowIso(): string {
    return new Date(this.currentMs).toISOString();
  }

  advanceMs(deltaMs: number): void {
    this.currentMs += deltaMs;
  }

  set(isoOrMs: string | number): void {
    const parsed = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
    if (Number.isNaN(parsed)) {
      throw new Error(`Invalid timestamp: ${String(isoOrMs)}`);
    }
    this.currentMs = parsed;
  }
}

export type TaxBuddyErrorCode =
  | "INVALID_USER_INPUT"
  | "SCHEMA_VALIDATION_FAILED"
  | "UNSUPPORTED_SCHEMA_VERSION"
  | "UNSUPPORTED_CAPABILITY"
  | "UNSUPPORTED_TAX_YEAR"
  | "UNREVIEWED_LIVE_RULE"
  | "AUTHORIZATION_INVALID"
  | "AUTHORIZATION_EXPIRED"
  | "AUTHORIZATION_REPLAYED"
  | "PAGE_INCOMPATIBLE"
  | "FIELD_CONFLICT"
  | "READBACK_MISMATCH"
  | "EXECUTION_INTERRUPTED"
  | "SUBMIT_BLOCKED"
  | "TRANSIENT_FAILURE";

export class TaxBuddyError extends Error {
  readonly code: TaxBuddyErrorCode;
  readonly userMessageZh: string;
  readonly details?: Record<string, string | number | boolean>;

  constructor(
    code: TaxBuddyErrorCode,
    userMessageZh: string,
    message?: string,
    details?: Record<string, string | number | boolean>
  ) {
    super(message ?? userMessageZh);
    this.name = "TaxBuddyError";
    this.code = code;
    this.userMessageZh = userMessageZh;
    this.details = details;
  }
}

export type Result<T, E = TaxBuddyError> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

const DECIMAL_YUAN_PATTERN = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Converts a CNY decimal string (up to 2 decimal places) into exact integer fen (bigint).
 */
export function yuanToFen(amountYuan: string): bigint {
  const trimmed = amountYuan.trim();
  const match = DECIMAL_YUAN_PATTERN.exec(trimmed);
  if (!match) {
    throw new TaxBuddyError(
      "INVALID_USER_INPUT",
      `金额格式无效：${amountYuan}（需为最多两位小数的数字字符串）`,
      `Invalid CNY decimal string: ${amountYuan}`
    );
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2] ?? "0");
  const fractionRaw = (match[3] ?? "").padEnd(2, "0");
  const fraction = BigInt(fractionRaw);
  const combined = whole * 100n + fraction;
  return combined === 0n ? 0n : sign * combined;
}

/**
 * Formats integer fen (bigint) back into a canonical 2-decimal CNY string (e.g. "36000.01").
 */
export function fenToYuanString(amountFen: bigint): string {
  const isNegative = amountFen < 0n;
  const absFen = isNegative ? -amountFen : amountFen;
  const whole = absFen / 100n;
  const fraction = (absFen % 100n).toString().padStart(2, "0");
  return `${isNegative ? "-" : ""}${whole.toString()}.${fraction}`;
}

/**
 * Multiplies integer fen by basis points (1% = 100 bps) using exact ROUND_HALF_UP to 1 fen.
 */
export function multiplyFenByBasisPoints(amountFen: bigint, basisPoints: number): bigint {
  if (!Number.isInteger(basisPoints) || basisPoints < 0) {
    throw new TaxBuddyError(
      "INVALID_USER_INPUT",
      "税率基点必须为非负整数",
      `Invalid basis points: ${basisPoints}`
    );
  }
  const bps = BigInt(basisPoints);
  const isNegative = amountFen < 0n;
  const absProduct = (isNegative ? -amountFen : amountFen) * bps;
  const rounded = (absProduct + 5000n) / 10000n;
  return isNegative && rounded !== 0n ? -rounded : rounded;
}

export function maxFen(a: bigint, b: bigint): bigint {
  return a >= b ? a : b;
}

export function minFen(a: bigint, b: bigint): bigint {
  return a <= b ? a : b;
}

/**
 * Computes a portable SHA-256 hex digest using standard Web Crypto API (supported in Node >=20 and MV3 browsers).
 */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digestBuffer = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hashArray = Array.from(new Uint8Array(digestBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
