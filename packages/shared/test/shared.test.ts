import { describe, expect, it } from "vitest";
import {
  err,
  fenToYuanString,
  ManualClock,
  maxFen,
  minFen,
  multiplyFenByBasisPoints,
  ok,
  sha256Hex,
  TaxBuddyError,
  yuanToFen
} from "../src/index.js";

describe("@taxbuddy/shared", () => {
  it("converts exact CNY strings to integer fen and back without float drift", () => {
    expect(yuanToFen("0")).toBe(0n);
    expect(yuanToFen("-0.00")).toBe(0n);
    expect(yuanToFen("36000")).toBe(3600000n);
    expect(yuanToFen("36000.01")).toBe(3600001n);
    expect(yuanToFen("-210.5")).toBe(-21050n);

    expect(fenToYuanString(0n)).toBe("0.00");
    expect(fenToYuanString(3600001n)).toBe("36000.01");
    expect(fenToYuanString(-21050n)).toBe("-210.50");
  });

  it("rejects malformed currency strings with typed TaxBuddyError", () => {
    expect(() => yuanToFen("36000.001")).toThrowError(TaxBuddyError);
    expect(() => yuanToFen("abc")).toThrowError(TaxBuddyError);
    expect(() => yuanToFen("")).toThrowError(TaxBuddyError);
  });

  it("applies ROUND_HALF_UP basis-point multiplication accurately at bonus boundaries", () => {
    // 36000.00 * 3% = 1080.00
    expect(fenToYuanString(multiplyFenByBasisPoints(yuanToFen("36000.00"), 300))).toBe("1080.00");
    // 36000.01 * 10% = 3600.001 -> rounds to 3600.00; minus 210.00 = 3390.00
    const rawTax = multiplyFenByBasisPoints(yuanToFen("36000.01"), 1000);
    expect(fenToYuanString(rawTax - yuanToFen("210.00"))).toBe("3390.00");
    // 0.05 fen * 50% -> 0.025 -> rounds half up to 0.03? 5 fen * 5000 bps = 25000 -> +5000 / 10000 = 3 fen
    expect(multiplyFenByBasisPoints(5n, 5000)).toBe(3n);
    expect(maxFen(10n, 20n)).toBe(20n);
    expect(minFen(10n, 20n)).toBe(10n);
  });

  it("advances ManualClock deterministically for expiry and retention checks", () => {
    const clock = new ManualClock("2026-05-01T00:00:00.000Z");
    const initial = clock.nowMs();
    clock.advanceMs(5 * 60 * 1000);
    expect(clock.nowMs() - initial).toBe(300_000);
    expect(clock.nowIso()).toBe("2026-05-01T00:05:00.000Z");
  });

  it("produces Result wrappers and portable SHA-256 digests", async () => {
    const success = ok(42);
    const failure = err(new TaxBuddyError("SUBMIT_BLOCKED", "禁止自动提交申报"));
    expect(success.ok).toBe(true);
    expect(failure.ok).toBe(false);

    const d1 = await sha256Hex("plan:demo-001:rev:1");
    const d2 = await sha256Hex("plan:demo-001:rev:1");
    const d3 = await sha256Hex("plan:demo-001:rev:2");
    expect(d1).toHaveLength(64);
    expect(d1).toBe(d2);
    expect(d1).not.toBe(d3);
  });
});
