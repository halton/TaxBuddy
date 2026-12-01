import type { FilingPlan } from "@taxbuddy/filing-plan";
import {
  err,
  ok,
  sha256Hex,
  SystemClock,
  TaxBuddyError,
  type Clock,
  type Result
} from "@taxbuddy/shared";
import { NonCredentialClassificationSchema } from "@taxbuddy/tax-domain";
import { z } from "zod";

export const DEFAULT_AUTHORIZATION_TTL_MS = 5 * 60 * 1000;

export const PlatformKindSchema = z.enum(["browser", "android", "ios", "mock"]);
export type PlatformKind = z.infer<typeof PlatformKindSchema>;

export const RiskLevelSchema = z.enum(["READ", "PREPARE", "WRITE", "SUBMIT"]);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const ActionOperationKindSchema = z.enum([
  "inspect_fields",
  "preview_diff",
  "write_fields",
  "verify_readback",
  "submit_declaration"
]);
export type ActionOperationKind = z.infer<typeof ActionOperationKindSchema>;

export const ActionExecutionStatusSchema = z.enum([
  "pending",
  "awaiting_confirmation",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "interrupted"
]);
export type ActionExecutionStatus = z.infer<typeof ActionExecutionStatusSchema>;

export const AutomationTargetSchema = z
  .object({
    platform: PlatformKindSchema,
    originOrPackage: z.string().min(1),
    pageOrScreenId: z.string().min(1),
    pageFingerprint: z.string().min(1),
    adapterVersion: z.string().min(1)
  })
  .strict();
export type AutomationTarget = z.infer<typeof AutomationTargetSchema>;

export const ProposedFieldChangeSchema = z
  .object({
    fieldId: z.string().min(1),
    platformFieldLocatorKey: z.string().min(1),
    labelZh: z.string().min(1),
    classification: NonCredentialClassificationSchema,
    currentValueRedacted: z.string(),
    proposedValueRedacted: z.string(),
    hasConflict: z.boolean()
  })
  .strict();
export type ProposedFieldChange = z.infer<typeof ProposedFieldChangeSchema>;

export const AutomationActionSchema = z
  .object({
    id: z.string().min(1),
    taskId: z.string().min(1),
    operation: ActionOperationKindSchema,
    riskLevel: RiskLevelSchema,
    target: AutomationTargetSchema,
    fieldReferences: z.array(z.string().min(1)),
    proposedChanges: z.array(ProposedFieldChangeSchema).default([]),
    triggersAutosave: z.boolean().default(false),
    redactedDescription: z.string().min(1),
    reason: z.string().min(1),
    ruleReferences: z.array(z.string()).default([]),
    expectedResult: z.string().min(1),
    rollbackPossible: z.boolean()
  })
  .strict();
export type AutomationAction = z.infer<typeof AutomationActionSchema>;

export const AutomationPlanSchema = z
  .object({
    automationPlanId: z.string().min(1),
    sourcePlanId: z.string().min(1),
    sourcePlanRevision: z.number().int().min(1),
    profileRevision: z.number().int().min(1),
    ruleSetVersion: z.string().min(1),
    platform: PlatformKindSchema,
    target: AutomationTargetSchema,
    createdAt: z.string().datetime(),
    actions: z.array(AutomationActionSchema),
    fieldChangeDigest: z.string().length(64),
    hasConflicts: z.boolean(),
    warningsZh: z.array(z.string()).default([])
  })
  .strict();
export type AutomationPlan = z.infer<typeof AutomationPlanSchema>;

export const DriverCapabilitiesSchema = z
  .object({
    platform: PlatformKindSchema,
    driverId: z.string().min(1),
    driverVersion: z.string().min(1),
    supportsDryRun: z.boolean(),
    supportsWrite: z.boolean(),
    supportsReadbackVerification: z.boolean(),
    supportsMultiScreenWizard: z.boolean(),
    supportsSubmit: z.literal(false)
  })
  .strict();
export type DriverCapabilities = z.infer<typeof DriverCapabilitiesSchema>;

export const UISnapshotFieldSchema = z
  .object({
    locatorKey: z.string().min(1),
    semanticLabel: z.string().min(1),
    currentValue: z.string(),
    readonly: z.boolean().default(false),
    triggersAutosave: z.boolean().default(false)
  })
  .strict();
export type UISnapshotField = z.infer<typeof UISnapshotFieldSchema>;

export const UISnapshotSchema = z
  .object({
    platform: PlatformKindSchema,
    originOrPackage: z.string().min(1),
    pageOrScreenId: z.string().min(1),
    pageFingerprint: z.string().min(1),
    capturedAt: z.string().datetime(),
    isTopLevelDocument: z.boolean().default(true),
    screenStack: z.array(z.string()).default([]),
    fields: z.array(UISnapshotFieldSchema)
  })
  .strict();
export type UISnapshot = z.infer<typeof UISnapshotSchema>;

export const PageCompatibilityResultSchema = z.discriminatedUnion("compatible", [
  z.object({
    compatible: z.literal(true),
    pageOrScreenId: z.string().min(1),
    pageFingerprint: z.string().min(1),
    adapterVersion: z.string().min(1)
  }),
  z.object({
    compatible: z.literal(false),
    reasonCode: z.string().min(1),
    messageZh: z.string().min(1)
  })
]);
export type PageCompatibilityResult = z.infer<typeof PageCompatibilityResultSchema>;

export const UserConfirmationSchema = z
  .object({
    confirmationId: z.string().min(1),
    confirmedByTrustedUi: z.literal(true),
    confirmedAt: z.string().datetime(),
    planId: z.string().min(1),
    planRevision: z.number().int().min(1),
    profileRevision: z.number().int().min(1),
    ruleSetVersion: z.string().min(1),
    actionIds: z.array(z.string().min(1)).min(1),
    targetOriginOrPackage: z.string().min(1),
    pageFingerprint: z.string().min(1),
    fieldChangeDigest: z.string().length(64)
  })
  .strict();
export type UserConfirmation = z.infer<typeof UserConfirmationSchema>;

export const ExecutionAuthorizationSchema = z
  .object({
    authorizationId: z.string().min(1),
    nonce: z.string().min(16),
    issuedAtMs: z.number().int().nonnegative(),
    expiresAtMs: z.number().int().nonnegative(),
    planId: z.string().min(1),
    planRevision: z.number().int().min(1),
    profileRevision: z.number().int().min(1),
    ruleSetVersion: z.string().min(1),
    actionIds: z.array(z.string().min(1)).min(1),
    targetOriginOrPackage: z.string().min(1),
    pageFingerprint: z.string().min(1),
    fieldChangeDigest: z.string().length(64)
  })
  .strict();
export type ExecutionAuthorization = z.infer<typeof ExecutionAuthorizationSchema>;

export const ActionResultSchema = z
  .object({
    actionId: z.string().min(1),
    status: ActionExecutionStatusSchema,
    verifiedReadback: z.boolean(),
    errorCode: z.string().optional(),
    messageZh: z.string().min(1),
    completedAt: z.string().datetime()
  })
  .strict();
export type ActionResult = z.infer<typeof ActionResultSchema>;

export const VerificationResultSchema = z
  .object({
    actionId: z.string().min(1),
    matched: z.boolean(),
    mismatchedFieldIds: z.array(z.string()),
    verifiedAt: z.string().datetime(),
    messageZh: z.string().min(1)
  })
  .strict();
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

export const ExecutionEvidenceSchema = z
  .object({
    evidenceId: z.string().min(1),
    planId: z.string().min(1),
    planRevision: z.number().int().min(1),
    driverId: z.string().min(1),
    driverVersion: z.string().min(1),
    platform: PlatformKindSchema,
    actionIds: z.array(z.string().min(1)),
    status: ActionExecutionStatusSchema,
    verificationPassed: z.boolean(),
    sanitizedErrorCode: z.string().optional(),
    redactedSummaryZh: z.string().min(1),
    recordedAt: z.string().datetime()
  })
  .strict();
export type ExecutionEvidence = z.infer<typeof ExecutionEvidenceSchema>;

export interface ConnectionResult {
  readonly connected: boolean;
  readonly capabilities: DriverCapabilities;
  readonly messageZh: string;
}

export interface AutomationDriver {
  readonly platform: PlatformKind;
  getCapabilities(): DriverCapabilities;
  connect(): Promise<Result<ConnectionResult>>;
  inspect(): Promise<Result<UISnapshot>>;
  plan(
    filingPlan: FilingPlan,
    resolvedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<AutomationPlan>>;
  execute(
    action: AutomationAction,
    authorization?: ExecutionAuthorization
  ): Promise<Result<ActionResult>>;
  verify(
    action: AutomationAction,
    expectedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<VerificationResult>>;
  captureEvidence(): Promise<Result<ExecutionEvidence>>;
  disconnect(): Promise<void>;
}

/**
 * Policy-authoritative risk classification: never trust an imported action's riskLevel alone.
 */
export function deriveMandatoryRiskLevel(
  action: Pick<AutomationAction, "operation" | "triggersAutosave">
): RiskLevel {
  switch (action.operation) {
    case "submit_declaration":
      return "SUBMIT";
    case "write_fields":
      return "WRITE";
    case "inspect_fields":
    case "verify_readback":
      return action.triggersAutosave ? "WRITE" : "READ";
    case "preview_diff":
      return action.triggersAutosave ? "WRITE" : "PREPARE";
  }
}

export interface DigestFieldEntry {
  readonly fieldId: string;
  readonly currentValue: string;
  readonly proposedValue: string;
}

export async function computeFieldChangeDigest(
  entries: readonly DigestFieldEntry[]
): Promise<string> {
  const canonical = [...entries]
    .sort((a, b) => a.fieldId.localeCompare(b.fieldId))
    .map(
      (item) =>
        `${item.fieldId}:${JSON.stringify(item.currentValue)}->${JSON.stringify(item.proposedValue)}`
    )
    .join("|");
  return sha256Hex(canonical);
}

export interface ExpectedAuthorizationBinding {
  readonly planId: string;
  readonly planRevision: number;
  readonly profileRevision: number;
  readonly ruleSetVersion: string;
  readonly targetOriginOrPackage: string;
  readonly pageFingerprint: string;
  readonly currentFieldChangeDigest: string;
}

export class AuthorizationGuard {
  private readonly clock: Clock;
  private readonly ttlMs: number;
  private readonly issuedById = new Map<string, ExecutionAuthorization>();
  private readonly consumedNonces = new Set<string>();
  private generation = 0;

  constructor(clock: Clock = new SystemClock(), ttlMs: number = DEFAULT_AUTHORIZATION_TTL_MS) {
    this.clock = clock;
    this.ttlMs = ttlMs;
  }

  issueFromConfirmation(confirmationInput: unknown): Result<ExecutionAuthorization> {
    const parsed = UserConfirmationSchema.safeParse(confirmationInput);
    if (!parsed.success) {
      return err(
        new TaxBuddyError(
          "AUTHORIZATION_INVALID",
          "确认凭证无效：必须来自受信任的 TaxBuddy 确认界面"
        )
      );
    }
    const confirmation = parsed.data;
    const nowMs = this.clock.nowMs();
    const randomBytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(randomBytes);
    const nonce = `${this.generation}:${Array.from(randomBytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;

    const auth: ExecutionAuthorization = {
      authorizationId: `auth-${confirmation.confirmationId}`,
      nonce,
      issuedAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
      planId: confirmation.planId,
      planRevision: confirmation.planRevision,
      profileRevision: confirmation.profileRevision,
      ruleSetVersion: confirmation.ruleSetVersion,
      actionIds: [...confirmation.actionIds],
      targetOriginOrPackage: confirmation.targetOriginOrPackage,
      pageFingerprint: confirmation.pageFingerprint,
      fieldChangeDigest: confirmation.fieldChangeDigest
    };
    this.issuedById.set(auth.authorizationId, auth);
    return ok(auth);
  }

  authorizeAction(
    action: AutomationAction,
    binding: ExpectedAuthorizationBinding,
    authorization?: ExecutionAuthorization,
    options?: { consume?: boolean }
  ): Result<void> {
    const mandatoryRisk = deriveMandatoryRiskLevel(action);

    if (mandatoryRisk === "SUBMIT" || action.riskLevel === "SUBMIT") {
      return err(
        new TaxBuddyError(
          "SUBMIT_BLOCKED",
          "MVP 已禁用最终申报提交（SUBMIT），请本人在官方页面核对后自行提交"
        )
      );
    }

    if (mandatoryRisk === "READ" || mandatoryRisk === "PREPARE") {
      return ok(undefined);
    }

    if (!authorization) {
      return err(new TaxBuddyError("AUTHORIZATION_INVALID", "写入表单前必须先完成预览并显式确认"));
    }

    const parsedAuth = ExecutionAuthorizationSchema.safeParse(authorization);
    if (!parsedAuth.success) {
      return err(new TaxBuddyError("AUTHORIZATION_INVALID", "授权令牌结构不合法"));
    }

    const stored = this.issuedById.get(authorization.authorizationId);
    if (!stored || stored.nonce !== authorization.nonce) {
      return err(new TaxBuddyError("AUTHORIZATION_INVALID", "授权令牌非本会话签发或已被清除重置"));
    }

    if (this.consumedNonces.has(authorization.nonce)) {
      return err(
        new TaxBuddyError(
          "AUTHORIZATION_REPLAYED",
          "该确认令牌已使用过，重复写入必须重新预览并确认"
        )
      );
    }

    if (this.clock.nowMs() > authorization.expiresAtMs) {
      return err(
        new TaxBuddyError("AUTHORIZATION_EXPIRED", "确认已超过 5 分钟有效期，请重新预览并确认")
      );
    }

    if (
      authorization.planId !== binding.planId ||
      authorization.planRevision !== binding.planRevision ||
      authorization.profileRevision !== binding.profileRevision ||
      authorization.ruleSetVersion !== binding.ruleSetVersion
    ) {
      return err(
        new TaxBuddyError("AUTHORIZATION_INVALID", "答案、规则或计划版本已发生变更，原确认已失效")
      );
    }

    if (
      authorization.targetOriginOrPackage !== binding.targetOriginOrPackage ||
      authorization.pageFingerprint !== binding.pageFingerprint ||
      action.target.originOrPackage !== binding.targetOriginOrPackage ||
      action.target.pageFingerprint !== binding.pageFingerprint
    ) {
      return err(new TaxBuddyError("PAGE_INCOMPATIBLE", "目标页面或窗口指纹已变化，原确认已失效"));
    }

    if (!authorization.actionIds.includes(action.id)) {
      return err(
        new TaxBuddyError("AUTHORIZATION_INVALID", `动作 ${action.id} 不在已确认的授权范围内`)
      );
    }

    if (authorization.fieldChangeDigest !== binding.currentFieldChangeDigest) {
      return err(
        new TaxBuddyError(
          "AUTHORIZATION_INVALID",
          "页面字段当前值或拟写入值已发生变化，请重新预览确认"
        )
      );
    }

    if (options?.consume ?? true) {
      this.consumedNonces.add(authorization.nonce);
    }

    return ok(undefined);
  }

  revokeAll(): void {
    this.generation += 1;
    this.issuedById.clear();
    this.consumedNonces.clear();
  }
}
