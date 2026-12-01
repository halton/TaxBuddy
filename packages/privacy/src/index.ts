import { SystemClock, TaxBuddyError, type Clock } from "@taxbuddy/shared";
import {
  ConsentRecordSchema,
  type ConsentRecord,
  type ConsentScope,
  type SensitiveDataClassification
} from "@taxbuddy/tax-domain";
import { z } from "zod";

export const MAX_ACTIVITY_EVENTS = 100;
export const MAX_ACTIVITY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const CN_ID_PATTERN = /\b\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g;
const CN_MOBILE_PATTERN = /\b1[3-9]\d{9}\b/g;
const API_KEY_LIKE_PATTERN = /\b(?:sk-|ghp_|gho_|github_pat_)[A-Za-z0-9_]{12,}\b/g;

export function scrubFreeTextPii(text: string): string {
  return text
    .replace(API_KEY_LIKE_PATTERN, "[REDACTED_KEY]")
    .replace(CN_ID_PATTERN, (match) => `${match.slice(0, 4)}**********${match.slice(-4)}`)
    .replace(CN_MOBILE_PATTERN, (match) => `${match.slice(0, 3)}****${match.slice(-4)}`);
}

export function maskValueByClassification(
  rawValue: string,
  classification: SensitiveDataClassification
): string {
  const trimmed = rawValue.trim();
  if (classification === "CREDENTIAL") {
    return "[FORBIDDEN_CREDENTIAL]";
  }
  if (!trimmed) {
    return "";
  }
  const scrubbed = scrubFreeTextPii(trimmed);
  if (classification === "HIGHLY_SENSITIVE") {
    if (trimmed.length >= 8) {
      return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
    }
    return `${trimmed.slice(0, 1)}*`;
  }
  if (classification === "SENSITIVE") {
    if (trimmed.length > 6) {
      return `${trimmed.slice(0, 6)}***（已脱敏）`;
    }
    return "***（已脱敏）";
  }
  return scrubbed;
}

export function containsUnredactedPiiOrSecret(text: string): boolean {
  CN_ID_PATTERN.lastIndex = 0;
  CN_MOBILE_PATTERN.lastIndex = 0;
  API_KEY_LIKE_PATTERN.lastIndex = 0;
  return (
    CN_ID_PATTERN.test(text) || CN_MOBILE_PATTERN.test(text) || API_KEY_LIKE_PATTERN.test(text)
  );
}

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  clear(): Promise<void>;
}

export class InMemoryStorageAdapter implements StorageAdapter {
  private readonly map = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }

  async clear(): Promise<void> {
    this.map.clear();
  }
}

export const ActivityEventSchema = z
  .object({
    eventId: z.string().min(1),
    timestamp: z.string().datetime(),
    eventType: z.enum([
      "intake_updated",
      "plan_generated",
      "preview_created",
      "confirmation_granted",
      "write_verified",
      "write_failed",
      "execution_interrupted",
      "export_created",
      "session_reset"
    ]),
    summaryRedactedZh: z.string().min(1).max(300),
    planId: z.string().optional(),
    sanitizedErrorCode: z.string().optional()
  })
  .strict();
export type ActivityEvent = z.infer<typeof ActivityEventSchema>;

const ACTIVITY_STORAGE_KEY = "taxbuddy.redactedActivityHistory.v1";

export class BoundedActivityStore {
  private readonly storage: StorageAdapter;
  private readonly clock: Clock;

  constructor(storage: StorageAdapter, clock: Clock = new SystemClock()) {
    this.storage = storage;
    this.clock = clock;
  }

  private filterRetained(events: readonly ActivityEvent[]): ActivityEvent[] {
    const cutoffMs = this.clock.nowMs() - MAX_ACTIVITY_RETENTION_MS;
    const valid = events.filter((event) => {
      const ts = Date.parse(event.timestamp);
      return !Number.isNaN(ts) && ts >= cutoffMs;
    });
    return valid.slice(-MAX_ACTIVITY_EVENTS);
  }

  async pruneAndLoad(): Promise<ActivityEvent[]> {
    const raw = await this.storage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      await this.storage.removeItem(ACTIVITY_STORAGE_KEY);
      return [];
    }
    const arraySchema = z.array(ActivityEventSchema);
    const parsed = arraySchema.safeParse(parsedJson);
    if (!parsed.success) {
      await this.storage.removeItem(ACTIVITY_STORAGE_KEY);
      return [];
    }
    const retained = this.filterRetained(parsed.data);
    if (retained.length !== parsed.data.length) {
      await this.storage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(retained));
    }
    return retained;
  }

  async append(
    input: Omit<ActivityEvent, "timestamp"> & { timestamp?: string }
  ): Promise<ActivityEvent> {
    const sanitizedSummary = scrubFreeTextPii(input.summaryRedactedZh);
    if (containsUnredactedPiiOrSecret(sanitizedSummary)) {
      throw new TaxBuddyError(
        "SCHEMA_VALIDATION_FAILED",
        "活动日志包含未脱敏敏感信息，已拒绝持久化"
      );
    }
    const event: ActivityEvent = ActivityEventSchema.parse({
      ...input,
      timestamp: input.timestamp ?? this.clock.nowIso(),
      summaryRedactedZh: sanitizedSummary
    });
    const existing = await this.pruneAndLoad();
    const updated = this.filterRetained([...existing, event]);
    await this.storage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(updated));
    return event;
  }

  async clear(): Promise<void> {
    await this.storage.removeItem(ACTIVITY_STORAGE_KEY);
  }
}

export class ConsentRegistry {
  private readonly clock: Clock;
  private readonly records = new Map<string, ConsentRecord>();

  constructor(clock: Clock = new SystemClock()) {
    this.clock = clock;
  }

  grant(scope: ConsentScope, targetOrigin?: string, ttlMs?: number): ConsentRecord {
    const nowMs = this.clock.nowMs();
    const record: ConsentRecord = ConsentRecordSchema.parse({
      consentId: `consent-${scope}-${nowMs}`,
      scope,
      grantedAt: new Date(nowMs).toISOString(),
      expiresAt: ttlMs !== undefined ? new Date(nowMs + ttlMs).toISOString() : undefined,
      targetOrigin
    });
    this.records.set(this.keyFor(scope, targetOrigin), record);
    return record;
  }

  hasActiveConsent(scope: ConsentScope, targetOrigin?: string): boolean {
    const record = this.records.get(this.keyFor(scope, targetOrigin));
    if (!record || record.revokedAt) {
      return false;
    }
    if (record.expiresAt && this.clock.nowMs() > Date.parse(record.expiresAt)) {
      return false;
    }
    return true;
  }

  revokeAll(): void {
    const revokedAt = this.clock.nowIso();
    for (const [key, record] of this.records.entries()) {
      this.records.set(key, { ...record, revokedAt });
    }
    this.records.clear();
  }

  private keyFor(scope: ConsentScope, targetOrigin?: string): string {
    return `${scope}::${targetOrigin ?? "*"}`;
  }
}
