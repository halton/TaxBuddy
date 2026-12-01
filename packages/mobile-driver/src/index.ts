import { composeSurfaceSkillContract } from "@taxbuddy/ai-provider";
import {
  AuthorizationGuard,
  computeFieldChangeDigest,
  type ActionResult,
  type AutomationAction,
  type AutomationDriver,
  type AutomationPlan,
  type ConnectionResult,
  type DriverCapabilities,
  type ExecutionAuthorization,
  type ExecutionEvidence,
  type ProposedFieldChange,
  type UISnapshot,
  type VerificationResult
} from "@taxbuddy/automation-contracts";
import { validateFilingPlan, type FilingPlan } from "@taxbuddy/filing-plan";
import { maskValueByClassification } from "@taxbuddy/privacy";
import { err, ok, SystemClock, TaxBuddyError, type Clock, type Result } from "@taxbuddy/shared";
import type { SensitiveDataClassification } from "@taxbuddy/tax-domain";

export const MOCK_MOBILE_APP_PACKAGE = "cn.taxbuddy.synthetic.mobile.fixture" as const;
export const MOCK_MOBILE_WIZARD_SCREEN_ID = "screen.deduction_and_bonus_wizard_v1" as const;
export const MOCK_MOBILE_FINGERPRINT = "fp-mobile-a11y-tree-v1-2026" as const;
export const MOCK_MOBILE_DRIVER_VERSION = "0.1.0" as const;

export interface MobileAccessibilityFieldMapping {
  readonly fieldId: string;
  readonly accessibilityId: string;
  readonly wizardStepScreen: string;
  readonly controlKind: "text_field" | "wheel_picker" | "segmented_option";
  readonly labelZh: string;
  readonly classification: Exclude<SensitiveDataClassification, "CREDENTIAL">;
}

export const MOCK_MOBILE_A11Y_MAPPINGS: readonly MobileAccessibilityFieldMapping[] = [
  {
    fieldId: "housing_rent.workCity",
    accessibilityId: "a11y.rent.work_city",
    wizardStepScreen: "screen.housing_rent",
    controlKind: "wheel_picker",
    labelZh: "主要工作城市",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_rent.cityTier",
    accessibilityId: "a11y.rent.city_tier",
    wizardStepScreen: "screen.housing_rent",
    controlKind: "segmented_option",
    labelZh: "住房租金城市档次",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_rent.eligibleMonths",
    accessibilityId: "a11y.rent.months",
    wizardStepScreen: "screen.housing_rent",
    controlKind: "wheel_picker",
    labelZh: "本年实际租赁月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_loan.eligibleMonths",
    accessibilityId: "a11y.loan.months",
    wizardStepScreen: "screen.housing_loan",
    controlKind: "wheel_picker",
    labelZh: "本年首套房贷还息月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "elderly_support.allocationMode",
    accessibilityId: "a11y.elderly.mode",
    wizardStepScreen: "screen.elderly_support",
    controlKind: "segmented_option",
    labelZh: "赡养分摊方式",
    classification: "PERSONAL"
  },
  {
    fieldId: "elderly_support.monthlyAmountYuan",
    accessibilityId: "a11y.elderly.monthly_amount",
    wizardStepScreen: "screen.elderly_support",
    controlKind: "text_field",
    labelZh: "月扣除标准（元）",
    classification: "PERSONAL"
  },
  {
    fieldId: "infant_care.childBirthYearMonth",
    accessibilityId: "a11y.infant.birth_ym",
    wizardStepScreen: "screen.infant_care",
    controlKind: "wheel_picker",
    labelZh: "婴幼儿出生年月",
    classification: "SENSITIVE"
  },
  {
    fieldId: "infant_care.parentalSplit",
    accessibilityId: "a11y.infant.split",
    wizardStepScreen: "screen.infant_care",
    controlKind: "segmented_option",
    labelZh: "婴幼儿父母分配比例",
    classification: "PERSONAL"
  },
  {
    fieldId: "child_education.childBirthYearMonth",
    accessibilityId: "a11y.child_edu.birth_ym",
    wizardStepScreen: "screen.child_education",
    controlKind: "wheel_picker",
    labelZh: "子女出生年月",
    classification: "SENSITIVE"
  },
  {
    fieldId: "child_education.parentalSplit",
    accessibilityId: "a11y.child_edu.split",
    wizardStepScreen: "screen.child_education",
    controlKind: "segmented_option",
    labelZh: "子女教育父母分配比例",
    classification: "PERSONAL"
  },
  {
    fieldId: "continuing_edu.academicMonths",
    accessibilityId: "a11y.cont_edu.months",
    wizardStepScreen: "screen.continuing_edu",
    controlKind: "wheel_picker",
    labelZh: "学历继续教育在读月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "continuing_edu.hasCatalogCert",
    accessibilityId: "a11y.cont_edu.has_cert",
    wizardStepScreen: "screen.continuing_edu",
    controlKind: "segmented_option",
    labelZh: "本年取得目录内职业资格证书",
    classification: "PERSONAL"
  },
  {
    fieldId: "serious_illness.catalogOutOfPocketYuan",
    accessibilityId: "a11y.medical.oop",
    wizardStepScreen: "screen.serious_illness",
    controlKind: "text_field",
    labelZh: "医保目录内个人自付金额（元）",
    classification: "HIGHLY_SENSITIVE"
  },
  {
    fieldId: "personal_pension.contributionYuan",
    accessibilityId: "a11y.pension.amount",
    wizardStepScreen: "screen.personal_pension",
    controlKind: "text_field",
    labelZh: "个人养老金年度实缴金额（元）",
    classification: "SENSITIVE"
  },
  {
    fieldId: "tax_health_ins.paidYuan",
    accessibilityId: "a11y.health_ins.paid",
    wizardStepScreen: "screen.tax_health_ins",
    controlKind: "text_field",
    labelZh: "税优健康险年度保费（元）",
    classification: "SENSITIVE"
  },
  {
    fieldId: "annual_bonus.taxElection",
    accessibilityId: "a11y.bonus.election",
    wizardStepScreen: "screen.bonus_election",
    controlKind: "segmented_option",
    labelZh: "全年一次性奖金计税方式",
    classification: "PERSONAL"
  }
];

export interface MockMobileDriverOptions {
  readonly clock?: Clock;
  readonly guard?: AuthorizationGuard;
  readonly supportsWrite?: boolean;
}

/**
 * In-process synthetic Mobile AutomationDriver (P0).
 * Never enumerates real USB/Wi-Fi devices, never opens listening sockets, and never invokes ADB/Appium/XCUITest.
 */
export class MockMobileAutomationDriver implements AutomationDriver {
  readonly platform = "mock" as const;
  readonly skillContract = composeSurfaceSkillContract("mobile");
  private readonly clock: Clock;
  private readonly guard: AuthorizationGuard;
  private readonly supportsWrite: boolean;
  private connected = false;
  private interruptedByExternalEvent: string | null = null;
  private readonly fieldValuesByA11yId = new Map<string, string>();
  private lastPlanContext: {
    planId: string;
    planRevision: number;
    profileRevision: number;
    ruleSetVersion: string;
    resolvedValuesByFieldId: Readonly<Record<string, string>>;
  } | null = null;
  private lastEvidence: ExecutionEvidence | null = null;

  constructor(options: MockMobileDriverOptions = {}) {
    this.clock = options.clock ?? new SystemClock();
    this.guard = options.guard ?? new AuthorizationGuard(this.clock);
    this.supportsWrite = options.supportsWrite ?? true;
  }

  getAuthorizationGuard(): AuthorizationGuard {
    return this.guard;
  }

  getFieldValueByAccessibilityId(a11yId: string): string | undefined {
    return this.fieldValuesByA11yId.get(a11yId);
  }

  simulateExternalInterruption(
    reason: "incoming_call" | "screen_locked" | "app_backgrounded"
  ): void {
    this.interruptedByExternalEvent = reason;
  }

  clearExternalInterruption(): void {
    this.interruptedByExternalEvent = null;
  }

  getCapabilities(): DriverCapabilities {
    return {
      platform: "mock",
      driverId: "in-process-mock-mobile-driver",
      driverVersion: MOCK_MOBILE_DRIVER_VERSION,
      supportsDryRun: true,
      supportsWrite: this.supportsWrite,
      supportsReadbackVerification: true,
      supportsMultiScreenWizard: true,
      supportsSubmit: false
    };
  }

  async connect(): Promise<Result<ConnectionResult>> {
    this.connected = true;
    return ok({
      connected: true,
      capabilities: this.getCapabilities(),
      messageZh: "已连接进程内模拟移动设备（无真实设备访问或网络端口监听）。"
    });
  }

  async inspect(): Promise<Result<UISnapshot>> {
    if (!this.connected) {
      return err(new TaxBuddyError("PAGE_INCOMPATIBLE", "模拟移动驱动尚未建立进程内会话。"));
    }
    if (this.interruptedByExternalEvent) {
      return err(
        new TaxBuddyError(
          "EXECUTION_INTERRUPTED",
          `检测到移动端外部打断（${this.interruptedByExternalEvent}），屏幕焦点已变更，请恢复界面后重新采样无障碍树快照。`
        )
      );
    }

    return ok({
      platform: "mock",
      originOrPackage: MOCK_MOBILE_APP_PACKAGE,
      pageOrScreenId: MOCK_MOBILE_WIZARD_SCREEN_ID,
      pageFingerprint: MOCK_MOBILE_FINGERPRINT,
      capturedAt: this.clock.nowIso(),
      isTopLevelDocument: true,
      screenStack: [
        "screen.home",
        "screen.annual_reconciliation_2026",
        MOCK_MOBILE_WIZARD_SCREEN_ID
      ],
      fields: MOCK_MOBILE_A11Y_MAPPINGS.map((m) => ({
        locatorKey: m.accessibilityId,
        semanticLabel: `${m.wizardStepScreen}:${m.labelZh}`,
        currentValue: this.fieldValuesByA11yId.get(m.accessibilityId) ?? "",
        readonly: false,
        triggersAutosave: false
      }))
    });
  }

  async plan(
    filingPlan: FilingPlan,
    resolvedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<AutomationPlan>> {
    if (!this.supportsWrite) {
      return err(
        new TaxBuddyError(
          "UNSUPPORTED_CAPABILITY",
          "当前移动连接器处于只读能力模式，不支持生成写入计划。"
        )
      );
    }

    const validPlan = validateFilingPlan(filingPlan, { targetEnvironment: "demo" });
    if (!validPlan.ok) {
      return validPlan;
    }

    const snapRes = await this.inspect();
    if (!snapRes.ok) {
      return snapRes;
    }
    const snapshot = snapRes.value;
    const snapByA11y = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
    const mappingByFieldId = new Map(MOCK_MOBILE_A11Y_MAPPINGS.map((m) => [m.fieldId, m]));

    const proposedChanges: ProposedFieldChange[] = [];
    const digestEntries: Array<{ fieldId: string; currentValue: string; proposedValue: string }> =
      [];
    const fieldRefs: string[] = [];
    const ruleRefs = new Set<string>();
    let hasConflicts = false;

    for (const task of filingPlan.tasks) {
      if (task.status === "blocked") continue;
      for (const field of task.fields) {
        const mapping = mappingByFieldId.get(field.fieldId);
        if (!mapping) {
          return err(
            new TaxBuddyError(
              "UNSUPPORTED_CAPABILITY",
              `移动端无障碍映射不支持字段：${field.fieldId}`
            )
          );
        }
        const rawProposed = resolvedValuesByFieldId[field.fieldId];
        const snap = snapByA11y.get(mapping.accessibilityId);
        if (!snap || rawProposed === undefined) {
          return err(
            new TaxBuddyError("PAGE_INCOMPATIBLE", `移动端快照缺少节点：${mapping.accessibilityId}`)
          );
        }
        const conflict = snap.currentValue !== "" && snap.currentValue !== rawProposed;
        if (conflict) hasConflicts = true;

        proposedChanges.push({
          fieldId: field.fieldId,
          platformFieldLocatorKey: mapping.accessibilityId,
          labelZh: `${mapping.labelZh}（${mapping.wizardStepScreen}）`,
          classification: mapping.classification,
          currentValueRedacted: snap.currentValue
            ? maskValueByClassification(snap.currentValue, mapping.classification)
            : "",
          proposedValueRedacted: maskValueByClassification(rawProposed, mapping.classification),
          hasConflict: conflict
        });
        digestEntries.push({
          fieldId: field.fieldId,
          currentValue: snap.currentValue,
          proposedValue: rawProposed
        });
        fieldRefs.push(field.fieldId);
      }
      for (const r of task.ruleReferences) ruleRefs.add(r);
    }

    const digest = await computeFieldChangeDigest(digestEntries);
    const target = {
      platform: "mock" as const,
      originOrPackage: MOCK_MOBILE_APP_PACKAGE,
      pageOrScreenId: MOCK_MOBILE_WIZARD_SCREEN_ID,
      pageFingerprint: MOCK_MOBILE_FINGERPRINT,
      adapterVersion: MOCK_MOBILE_DRIVER_VERSION
    };

    this.lastPlanContext = {
      planId: filingPlan.planId,
      planRevision: filingPlan.revision,
      profileRevision: filingPlan.profileRevision,
      ruleSetVersion: filingPlan.ruleSetVersion,
      resolvedValuesByFieldId: { ...resolvedValuesByFieldId }
    };

    return ok({
      automationPlanId: `auto-mobile-${filingPlan.planId}-r${filingPlan.revision}`,
      sourcePlanId: filingPlan.planId,
      sourcePlanRevision: filingPlan.revision,
      profileRevision: filingPlan.profileRevision,
      ruleSetVersion: filingPlan.ruleSetVersion,
      platform: "mock",
      target,
      createdAt: this.clock.nowIso(),
      actions:
        proposedChanges.length === 0
          ? []
          : [
              {
                id: `act-mobile-write-${filingPlan.planId}-r${filingPlan.revision}`,
                taskId: "batch-mobile-wizard-screens",
                operation: "write_fields",
                riskLevel: "WRITE",
                target,
                fieldReferences: fieldRefs,
                proposedChanges,
                triggersAutosave: false,
                redactedDescription: `按移动端多屏向导语义节点准备写入 ${proposedChanges.length} 个字段`,
                reason: "在进程内模拟移动端消费共享 FilingPlan",
                ruleReferences: Array.from(ruleRefs),
                expectedResult: "逐屏匹配无障碍节点并完成选择器/输入框回读校验",
                rollbackPossible: false
              }
            ],
      fieldChangeDigest: digest,
      hasConflicts,
      warningsZh: ["P0 进程内模拟移动驱动：未连接真实手机，未监听任何本地端口。"]
    });
  }

  async execute(
    action: AutomationAction,
    authorization?: ExecutionAuthorization
  ): Promise<Result<ActionResult>> {
    if (action.operation === "submit_declaration" || action.riskLevel === "SUBMIT") {
      return err(new TaxBuddyError("SUBMIT_BLOCKED", "移动端严禁自动执行最终申报提交（SUBMIT）。"));
    }
    if (!this.lastPlanContext) {
      return err(new TaxBuddyError("AUTHORIZATION_INVALID", "尚未执行移动端 Dry-run 预览。"));
    }

    const snapRes = await this.inspect();
    if (!snapRes.ok) {
      this.recordEvidence(action.id, "interrupted", false, snapRes.error.code);
      return snapRes;
    }
    const snapshot = snapRes.value;
    const snapByA11y = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
    const mappingByFieldId = new Map(MOCK_MOBILE_A11Y_MAPPINGS.map((m) => [m.fieldId, m]));
    const digestEntries: Array<{ fieldId: string; currentValue: string; proposedValue: string }> =
      [];

    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId);
      const proposed = this.lastPlanContext.resolvedValuesByFieldId[fieldId];
      const liveNode = mapping ? snapByA11y.get(mapping.accessibilityId) : undefined;
      if (!mapping || proposed === undefined || !liveNode) {
        this.recordEvidence(action.id, "failed", false, "PAGE_INCOMPATIBLE");
        return err(new TaxBuddyError("PAGE_INCOMPATIBLE", `缺少无障碍节点：${fieldId}`));
      }
      if (liveNode.currentValue !== "" && liveNode.currentValue !== proposed) {
        this.recordEvidence(action.id, "failed", false, "FIELD_CONFLICT");
        return err(
          new TaxBuddyError("FIELD_CONFLICT", `移动端字段“${mapping.labelZh}”存在冲突现值。`)
        );
      }
      digestEntries.push({
        fieldId,
        currentValue: liveNode.currentValue,
        proposedValue: proposed
      });
    }

    const currentDigest = await computeFieldChangeDigest(digestEntries);
    const authRes = this.guard.authorizeAction(
      action,
      {
        planId: this.lastPlanContext.planId,
        planRevision: this.lastPlanContext.planRevision,
        profileRevision: this.lastPlanContext.profileRevision,
        ruleSetVersion: this.lastPlanContext.ruleSetVersion,
        targetOriginOrPackage: snapshot.originOrPackage,
        pageFingerprint: snapshot.pageFingerprint,
        currentFieldChangeDigest: currentDigest
      },
      authorization
    );
    if (!authRes.ok) {
      this.recordEvidence(action.id, "failed", false, authRes.error.code);
      return authRes;
    }

    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId)!;
      const proposed = this.lastPlanContext.resolvedValuesByFieldId[fieldId]!;
      this.fieldValuesByA11yId.set(mapping.accessibilityId, proposed);
    }

    const verifyRes = await this.verify(action, this.lastPlanContext.resolvedValuesByFieldId);
    if (!verifyRes.ok || !verifyRes.value.matched) {
      this.recordEvidence(action.id, "failed", false, "READBACK_MISMATCH");
      return err(new TaxBuddyError("READBACK_MISMATCH", "移动端原生控件回读校验不一致。"));
    }

    this.recordEvidence(action.id, "succeeded", true);
    return ok({
      actionId: action.id,
      status: "succeeded",
      verifiedReadback: true,
      messageZh: `模拟移动端已完成 ${action.fieldReferences.length} 个无障碍控件填入与回读核验。`,
      completedAt: this.clock.nowIso()
    });
  }

  async verify(
    action: AutomationAction,
    expectedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<VerificationResult>> {
    if (this.interruptedByExternalEvent) {
      return err(new TaxBuddyError("EXECUTION_INTERRUPTED", "回读阶段检测到外部锁屏/来电打断。"));
    }
    const mappingByFieldId = new Map(MOCK_MOBILE_A11Y_MAPPINGS.map((m) => [m.fieldId, m]));
    const mismatchedFieldIds: string[] = [];
    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId);
      const expected = expectedValuesByFieldId[fieldId];
      if (!mapping || expected === undefined) {
        mismatchedFieldIds.push(fieldId);
        continue;
      }
      if (this.fieldValuesByA11yId.get(mapping.accessibilityId) !== expected) {
        mismatchedFieldIds.push(fieldId);
      }
    }
    return ok({
      actionId: action.id,
      matched: mismatchedFieldIds.length === 0,
      mismatchedFieldIds,
      verifiedAt: this.clock.nowIso(),
      messageZh:
        mismatchedFieldIds.length === 0 ? "移动端控件回读全部一致。" : "部分移动端控件回读不匹配。"
    });
  }

  async captureEvidence(): Promise<Result<ExecutionEvidence>> {
    if (!this.lastEvidence) {
      return err(new TaxBuddyError("INVALID_USER_INPUT", "尚无移动端模拟执行证据。"));
    }
    return ok(this.lastEvidence);
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.lastPlanContext = null;
  }

  private recordEvidence(
    actionId: string,
    status: ExecutionEvidence["status"],
    verificationPassed: boolean,
    sanitizedErrorCode?: string
  ): void {
    this.lastEvidence = {
      evidenceId: `ev-mobile-${actionId}-${this.clock.nowMs()}`,
      planId: this.lastPlanContext?.planId ?? "unknown",
      planRevision: this.lastPlanContext?.planRevision ?? 1,
      driverId: "in-process-mock-mobile-driver",
      driverVersion: MOCK_MOBILE_DRIVER_VERSION,
      platform: "mock",
      actionIds: [actionId],
      status,
      verificationPassed,
      sanitizedErrorCode,
      redactedSummaryZh: verificationPassed
        ? `进程内模拟移动端完成多屏无障碍映射与回读核验（${actionId}）`
        : `进程内模拟移动端停止：${sanitizedErrorCode ?? status}（${actionId}）`,
      recordedAt: this.clock.nowIso()
    };
  }
}
