import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  BoundedActivityStore,
  ConsentRegistry,
  containsUnredactedPiiOrSecret,
  InMemoryStorageAdapter,
  maskValueByClassification,
  scrubFreeTextPii
} from "../src/index.js";

describe("@taxbuddy/privacy", () => {
  it("scrubs ID numbers, phone numbers, and API keys and masks sensitive classifications", () => {
    const syntheticKey = `sk-${"a".repeat(24)}`;
    const raw = `身份证 110101199001011234 手机 13812345678 key ${syntheticKey}`;
    const scrubbed = scrubFreeTextPii(raw);
    expect(containsUnredactedPiiOrSecret(scrubbed)).toBe(false);
    expect(scrubbed).toContain("1101**********1234");
    expect(scrubbed).toContain("138****5678");
    expect(scrubbed).toContain("[REDACTED_KEY]");

    expect(maskValueByClassification("secret123", "CREDENTIAL")).toBe("[FORBIDDEN_CREDENTIAL]");
    expect(maskValueByClassification("上海市浦东新区世纪大道100号2001室", "SENSITIVE")).toContain(
      "已脱敏"
    );
  });

  it("prunes activity history to at most 100 events and 7 days retention", async () => {
    const clock = new ManualClock("2026-04-01T00:00:00.000Z");
    const storage = new InMemoryStorageAdapter();
    const store = new BoundedActivityStore(storage, clock);

    await store.append({
      eventId: "ev-old",
      eventType: "intake_updated",
      summaryRedactedZh: "旧记录 110101199001011234"
    });

    clock.advanceMs(8 * 24 * 60 * 60 * 1000); // +8 days -> ev-old expires

    for (let i = 1; i <= 105; i += 1) {
      await store.append({
        eventId: `ev-${i}`,
        eventType: "plan_generated",
        summaryRedactedZh: `生成演示计划 #${i}`
      });
    }

    const loaded = await store.pruneAndLoad();
    expect(loaded).toHaveLength(100);
    expect(loaded[0]?.eventId).toBe("ev-6");
    expect(loaded.some((e) => e.eventId === "ev-old")).toBe(false);
  });

  it("separates consent scopes and revokes all on reset", () => {
    const clock = new ManualClock("2026-04-01T00:00:00.000Z");
    const consents = new ConsentRegistry(clock);

    consents.grant("read_demo_page", "http://127.0.0.1:4173", 60_000);
    expect(consents.hasActiveConsent("read_demo_page", "http://127.0.0.1:4173")).toBe(true);
    expect(consents.hasActiveConsent("write_demo_fields", "http://127.0.0.1:4173")).toBe(false);

    consents.revokeAll();
    expect(consents.hasActiveConsent("read_demo_page", "http://127.0.0.1:4173")).toBe(false);
  });
});
