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
  type PageCompatibilityResult,
  type ProposedFieldChange,
  type UISnapshot,
  type VerificationResult
} from "@taxbuddy/automation-contracts";
import { validateFilingPlan, type FilingPlan } from "@taxbuddy/filing-plan";
import { maskValueByClassification } from "@taxbuddy/privacy";
import { err, ok, SystemClock, TaxBuddyError, type Clock, type Result } from "@taxbuddy/shared";
import {
  DEFAULT_ALLOWED_DEMO_ORIGINS,
  DEMO_ADAPTER_VERSION,
  DEMO_FIXTURE_FIELD_MAPPINGS,
  DEMO_FIXTURE_FINGERPRINT,
  DEMO_FIXTURE_PAGE_ID
} from "./adapters/demo-fixture/manifest.js";

export * from "./adapters/demo-fixture/manifest.js";

export interface DomControlSnapshot {
  readonly domFieldKey: string;
  readonly labelText: string;
  readonly currentValue: string;
  readonly readonly: boolean;
  readonly triggersAutosave: boolean;
}

export interface DomSurface {
  getOrigin(): string;
  isTopLevelWindow(): boolean;
  getFixturePageId(): string | null;
  getFixtureFingerprint(): string | null;
  readMappedControl(domFieldKey: string): DomControlSnapshot | null;
  writeMappedControl(domFieldKey: string, nextValue: string): boolean;
}

/**
 * Real browser DOM implementation used inside the MV3 content script on the local demo fixture.
 * Reads values without firing input/change/blur events; writes only approved `[data-taxbuddy-field]` controls.
 */
export class BrowserDocumentDomSurface implements DomSurface {
  private readonly doc: Document;
  private readonly win: Window;

  constructor(doc: Document = document, win: Window = window) {
    this.doc = doc;
    this.win = win;
  }

  getOrigin(): string {
    return this.win.location.origin;
  }

  isTopLevelWindow(): boolean {
    try {
      return this.win.self === this.win.top;
    } catch {
      return false;
    }
  }

  getFixturePageId(): string | null {
    const form = this.doc.querySelector<HTMLFormElement>("form[data-taxbuddy-fixture]");
    return form?.getAttribute("data-taxbuddy-fixture") ?? null;
  }

  getFixtureFingerprint(): string | null {
    const meta = this.doc.querySelector<HTMLMetaElement>('meta[name="taxbuddy-fingerprint"]');
    return meta?.getAttribute("content") ?? null;
  }

  readMappedControl(domFieldKey: string): DomControlSnapshot | null {
    const el = this.doc.querySelector<HTMLInputElement | HTMLSelectElement>(
      `[data-taxbuddy-field="${domFieldKey}"]`
    );
    if (!el || el.type === "password" || el.type === "hidden") {
      return null;
    }
    const id = el.getAttribute("id");
    const explicitLabel = id
      ? this.doc.querySelector<HTMLLabelElement>(`label[for="${id}"]`)
      : el.closest("label");
    const labelText = explicitLabel?.textContent?.trim() ?? "";
    const readonly = el instanceof HTMLInputElement ? el.readOnly || el.disabled : el.disabled;
    const triggersAutosave = el.getAttribute("data-autosave") === "true";

    return {
      domFieldKey,
      labelText,
      currentValue: el.value,
      readonly,
      triggersAutosave
    };
  }

  writeMappedControl(domFieldKey: string, nextValue: string): boolean {
    const el = this.doc.querySelector<HTMLInputElement | HTMLSelectElement>(
      `[data-taxbuddy-field="${domFieldKey}"]`
    );
    if (!el || el.type === "password" || el.type === "hidden" || el.disabled) {
      return false;
    }
    if (el instanceof HTMLInputElement) {
      if (el.readOnly) return false;
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      descriptor?.set?.call(el, nextValue);
    } else if (el instanceof HTMLSelectElement) {
      const hasOption = Array.from(el.options).some((opt) => opt.value === nextValue);
      if (!hasOption) return false;
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
      descriptor?.set?.call(el, nextValue);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
}

export interface DemoBrowserDriverOptions {
  readonly surface: DomSurface;
  readonly allowedOrigins?: readonly string[];
  readonly guard?: AuthorizationGuard;
  readonly clock?: Clock;
  readonly allowOverwriteConflicts?: boolean;
}

export class DemoBrowserAutomationDriver implements AutomationDriver {
  readonly platform = "browser" as const;
  private readonly surface: DomSurface;
  private readonly allowedOrigins: Set<string>;
  private readonly guard: AuthorizationGuard;
  private readonly clock: Clock;
  private readonly allowOverwriteConflicts: boolean;
  private lastPlanContext: {
    planId: string;
    planRevision: number;
    profileRevision: number;
    ruleSetVersion: string;
    resolvedValuesByFieldId: Readonly<Record<string, string>>;
  } | null = null;
  private lastEvidence: ExecutionEvidence | null = null;

  constructor(options: DemoBrowserDriverOptions) {
    this.surface = options.surface;
    this.allowedOrigins = new Set(options.allowedOrigins ?? DEFAULT_ALLOWED_DEMO_ORIGINS);
    this.clock = options.clock ?? new SystemClock();
    this.guard = options.guard ?? new AuthorizationGuard(this.clock);
    this.allowOverwriteConflicts = options.allowOverwriteConflicts ?? false;
  }

  getAuthorizationGuard(): AuthorizationGuard {
    return this.guard;
  }

  getCapabilities(): DriverCapabilities {
    return {
      platform: "browser",
      driverId: "demo-fixture-browser-driver",
      driverVersion: DEMO_ADAPTER_VERSION,
      supportsDryRun: true,
      supportsWrite: true,
      supportsReadbackVerification: true,
      supportsMultiScreenWizard: false,
      supportsSubmit: false
    };
  }

  checkPageCompatibility(): PageCompatibilityResult {
    if (!this.surface.isTopLevelWindow()) {
      return {
        compatible: false,
        reasonCode: "CROSS_FRAME_FORBIDDEN",
        messageZh: "拒绝在嵌套 iframe 中运行，仅支持顶层受支持页面。"
      };
    }

    const origin = this.surface.getOrigin();
    if (!this.allowedOrigins.has(origin)) {
      return {
        compatible: false,
        reasonCode: "UNSUPPORTED_ORIGIN",
        messageZh: `当前页面来源（${origin}）不在受支持的本地演示白名单内，已停止操作。`
      };
    }

    const pageId = this.surface.getFixturePageId();
    const fingerprint = this.surface.getFixtureFingerprint();
    if (pageId !== DEMO_FIXTURE_PAGE_ID || fingerprint !== DEMO_FIXTURE_FINGERPRINT) {
      return {
        compatible: false,
        reasonCode: "UNKNOWN_PAGE_FINGERPRINT",
        messageZh: "当前页面不是受支持的 TaxBuddy 本地演示表单或布局版本已变化，已安全停止。"
      };
    }

    return {
      compatible: true,
      pageOrScreenId: pageId,
      pageFingerprint: fingerprint,
      adapterVersion: DEMO_ADAPTER_VERSION
    };
  }

  async connect(): Promise<Result<ConnectionResult>> {
    const compat = this.checkPageCompatibility();
    if (!compat.compatible) {
      return err(new TaxBuddyError("PAGE_INCOMPATIBLE", compat.messageZh));
    }
    return ok({
      connected: true,
      capabilities: this.getCapabilities(),
      messageZh: "已连接本地受控演示表单页面。"
    });
  }

  async inspect(): Promise<Result<UISnapshot>> {
    const compat = this.checkPageCompatibility();
    if (!compat.compatible) {
      return err(new TaxBuddyError("PAGE_INCOMPATIBLE", compat.messageZh));
    }

    const fields: UISnapshot["fields"] = [];
    for (const mapping of DEMO_FIXTURE_FIELD_MAPPINGS) {
      const snap = this.surface.readMappedControl(mapping.domFieldKey);
      if (!snap) {
        continue;
      }
      if (!snap.labelText.includes(mapping.expectedLabelSubstringZh)) {
        return err(
          new TaxBuddyError(
            "PAGE_INCOMPATIBLE",
            `字段 ${mapping.domFieldKey} 的页面标签（"${snap.labelText}"）与预期语义（"${mapping.expectedLabelSubstringZh}"）不匹配，已停止映射。`
          )
        );
      }
      fields.push({
        locatorKey: mapping.domFieldKey,
        semanticLabel: snap.labelText,
        currentValue: snap.currentValue,
        readonly: snap.readonly,
        triggersAutosave: snap.triggersAutosave
      });
    }

    return ok({
      platform: "browser",
      originOrPackage: this.surface.getOrigin(),
      pageOrScreenId: compat.pageOrScreenId,
      pageFingerprint: compat.pageFingerprint,
      capturedAt: this.clock.nowIso(),
      isTopLevelDocument: true,
      screenStack: [compat.pageOrScreenId],
      fields
    });
  }

  async plan(
    filingPlan: FilingPlan,
    resolvedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<AutomationPlan>> {
    const validRes = validateFilingPlan(filingPlan, { targetEnvironment: "demo" });
    if (!validRes.ok) {
      return validRes;
    }

    const snapshotRes = await this.inspect();
    if (!snapshotRes.ok) {
      return snapshotRes;
    }
    const snapshot = snapshotRes.value;
    const snapshotByLocator = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
    const mappingByFieldId = new Map(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.fieldId, m]));

    const proposedChanges: ProposedFieldChange[] = [];
    const digestEntries: Array<{ fieldId: string; currentValue: string; proposedValue: string }> =
      [];
    const fieldRefs: string[] = [];
    const ruleRefs = new Set<string>();
    let anyAutosave = false;
    let hasConflicts = false;

    for (const task of filingPlan.tasks) {
      if (task.status === "blocked") {
        continue;
      }
      for (const field of task.fields) {
        const mapping = mappingByFieldId.get(field.fieldId);
        if (!mapping) {
          return err(
            new TaxBuddyError(
              "UNSUPPORTED_CAPABILITY",
              `当前演示表单不支持字段映射：${field.fieldId}`
            )
          );
        }
        const domSnap = snapshotByLocator.get(mapping.domFieldKey);
        if (!domSnap || domSnap.readonly) {
          return err(
            new TaxBuddyError(
              "PAGE_INCOMPATIBLE",
              `页面缺少可编辑控件或控件只读：${mapping.expectedLabelSubstringZh}`
            )
          );
        }
        const rawProposed = resolvedValuesByFieldId[field.fieldId];
        if (rawProposed === undefined) {
          return err(
            new TaxBuddyError("SCHEMA_VALIDATION_FAILED", `缺少字段解析值：${field.fieldId}`)
          );
        }

        const conflict = domSnap.currentValue !== "" && domSnap.currentValue !== rawProposed;
        if (conflict) {
          hasConflicts = true;
        }
        if (domSnap.triggersAutosave) {
          anyAutosave = true;
        }

        proposedChanges.push({
          fieldId: field.fieldId,
          platformFieldLocatorKey: mapping.domFieldKey,
          labelZh: field.labelZh,
          classification: mapping.classification,
          currentValueRedacted: domSnap.currentValue
            ? maskValueByClassification(domSnap.currentValue, mapping.classification)
            : "",
          proposedValueRedacted: maskValueByClassification(rawProposed, mapping.classification),
          hasConflict: conflict
        });
        digestEntries.push({
          fieldId: field.fieldId,
          currentValue: domSnap.currentValue,
          proposedValue: rawProposed
        });
        fieldRefs.push(field.fieldId);
      }
      for (const r of task.ruleReferences) {
        ruleRefs.add(r);
      }
    }

    const digest = await computeFieldChangeDigest(digestEntries);
    const target = {
      platform: "browser" as const,
      originOrPackage: snapshot.originOrPackage,
      pageOrScreenId: snapshot.pageOrScreenId,
      pageFingerprint: snapshot.pageFingerprint,
      adapterVersion: DEMO_ADAPTER_VERSION
    };

    const actions: AutomationAction[] =
      proposedChanges.length === 0
        ? []
        : [
            {
              id: `act-browser-write-${filingPlan.planId}-r${filingPlan.revision}`,
              taskId: "batch-demo-fields",
              operation: "write_fields",
              riskLevel: "WRITE",
              target,
              fieldReferences: fieldRefs,
              proposedChanges,
              triggersAutosave: anyAutosave,
              redactedDescription: `向本地演示表单写入 ${proposedChanges.length} 个已核对字段`,
              reason: "根据用户确认的 FilingPlan 填写本地演示表单",
              ruleReferences: Array.from(ruleRefs),
              expectedResult: "所有获批字段写入后经 DOM 回读校验一致",
              rollbackPossible: false
            }
          ];

    this.lastPlanContext = {
      planId: filingPlan.planId,
      planRevision: filingPlan.revision,
      profileRevision: filingPlan.profileRevision,
      ruleSetVersion: filingPlan.ruleSetVersion,
      resolvedValuesByFieldId: { ...resolvedValuesByFieldId }
    };

    const warningsZh: string[] = [];
    if (hasConflicts) {
      warningsZh.push("检测到页面部分字段已有不同非空值，默认禁止静默覆盖。");
    }
    if (anyAutosave) {
      warningsZh.push(
        "部分演示字段带有自动保存监听；Dry-run 预览未触发任何事件，确认写入后将触发页面保存计数。"
      );
    }

    return ok({
      automationPlanId: `auto-browser-${filingPlan.planId}-r${filingPlan.revision}`,
      sourcePlanId: filingPlan.planId,
      sourcePlanRevision: filingPlan.revision,
      profileRevision: filingPlan.profileRevision,
      ruleSetVersion: filingPlan.ruleSetVersion,
      platform: "browser",
      target,
      createdAt: this.clock.nowIso(),
      actions,
      fieldChangeDigest: digest,
      hasConflicts,
      warningsZh
    });
  }

  async execute(
    action: AutomationAction,
    authorization?: ExecutionAuthorization
  ): Promise<Result<ActionResult>> {
    if (action.operation === "submit_declaration" || action.riskLevel === "SUBMIT") {
      return err(new TaxBuddyError("SUBMIT_BLOCKED", "MVP 严禁自动执行申报提交（SUBMIT）操作。"));
    }

    if (!this.lastPlanContext) {
      return err(
        new TaxBuddyError("AUTHORIZATION_INVALID", "尚未执行 Dry-run 预览，禁止直接写入。")
      );
    }

    // Re-inspect live DOM right before writing to catch navigation, label drift, or value changes!
    const snapshotRes = await this.inspect();
    if (!snapshotRes.ok) {
      this.recordEvidence(action.id, "interrupted", false, snapshotRes.error.code);
      return snapshotRes;
    }
    const snapshot = snapshotRes.value;
    const snapshotByLocator = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
    const mappingByFieldId = new Map(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.fieldId, m]));

    const liveDigestEntries: Array<{
      fieldId: string;
      currentValue: string;
      proposedValue: string;
    }> = [];

    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId);
      const proposed = this.lastPlanContext.resolvedValuesByFieldId[fieldId];
      const liveField = mapping ? snapshotByLocator.get(mapping.domFieldKey) : undefined;
      if (!mapping || proposed === undefined || !liveField) {
        this.recordEvidence(action.id, "failed", false, "PAGE_INCOMPATIBLE");
        return err(
          new TaxBuddyError("PAGE_INCOMPATIBLE", `执行前复检失败：找不到受支持字段 ${fieldId}`)
        );
      }
      if (
        !this.allowOverwriteConflicts &&
        liveField.currentValue !== "" &&
        liveField.currentValue !== proposed
      ) {
        this.recordEvidence(action.id, "failed", false, "FIELD_CONFLICT");
        return err(
          new TaxBuddyError(
            "FIELD_CONFLICT",
            `字段“${mapping.expectedLabelSubstringZh}”已有冲突值，拒绝静默覆盖。`
          )
        );
      }
      liveDigestEntries.push({
        fieldId,
        currentValue: liveField.currentValue,
        proposedValue: proposed
      });
    }

    const currentDigest = await computeFieldChangeDigest(liveDigestEntries);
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

    // Write approved fields one by one and stop immediately if a DOM write fails
    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId)!;
      const proposed = this.lastPlanContext.resolvedValuesByFieldId[fieldId]!;
      const wrote = this.surface.writeMappedControl(mapping.domFieldKey, proposed);
      if (!wrote) {
        this.recordEvidence(action.id, "interrupted", false, "EXECUTION_INTERRUPTED");
        return err(
          new TaxBuddyError(
            "EXECUTION_INTERRUPTED",
            `写入字段“${mapping.expectedLabelSubstringZh}”中断，已停止后续字段写入，请重新检查并预览。`
          )
        );
      }
    }

    // Mandatory post-write read-back verification!
    const verifyRes = await this.verify(action, this.lastPlanContext.resolvedValuesByFieldId);
    if (!verifyRes.ok) {
      this.recordEvidence(action.id, "failed", false, verifyRes.error.code);
      return verifyRes;
    }
    if (!verifyRes.value.matched) {
      this.recordEvidence(action.id, "failed", false, "READBACK_MISMATCH");
      return err(
        new TaxBuddyError(
          "READBACK_MISMATCH",
          `写入后回读校验不一致（${verifyRes.value.mismatchedFieldIds.join(", ")}），已停止操作。`
        )
      );
    }

    this.recordEvidence(action.id, "succeeded", true);
    return ok({
      actionId: action.id,
      status: "succeeded",
      verifiedReadback: true,
      messageZh: `已完成 ${action.fieldReferences.length} 个字段写入并通过 DOM 回读校验。`,
      completedAt: this.clock.nowIso()
    });
  }

  async verify(
    action: AutomationAction,
    expectedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<VerificationResult>> {
    const compat = this.checkPageCompatibility();
    if (!compat.compatible) {
      return err(new TaxBuddyError("EXECUTION_INTERRUPTED", compat.messageZh));
    }
    const mappingByFieldId = new Map(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.fieldId, m]));
    const mismatchedFieldIds: string[] = [];

    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId);
      const expected = expectedValuesByFieldId[fieldId];
      if (!mapping || expected === undefined) {
        mismatchedFieldIds.push(fieldId);
        continue;
      }
      const readback = this.surface.readMappedControl(mapping.domFieldKey);
      if (!readback || readback.currentValue !== expected) {
        mismatchedFieldIds.push(fieldId);
      }
    }

    return ok({
      actionId: action.id,
      matched: mismatchedFieldIds.length === 0,
      mismatchedFieldIds,
      verifiedAt: this.clock.nowIso(),
      messageZh:
        mismatchedFieldIds.length === 0
          ? "所有写入字段回读值与计划一致。"
          : `发现 ${mismatchedFieldIds.length} 个字段回读值不一致。`
    });
  }

  async captureEvidence(): Promise<Result<ExecutionEvidence>> {
    if (!this.lastEvidence) {
      return err(new TaxBuddyError("INVALID_USER_INPUT", "当前尚无执行证据记录。"));
    }
    return ok(this.lastEvidence);
  }

  async disconnect(): Promise<void> {
    this.lastPlanContext = null;
  }

  private recordEvidence(
    actionId: string,
    status: ExecutionEvidence["status"],
    verificationPassed: boolean,
    sanitizedErrorCode?: string
  ): void {
    this.lastEvidence = {
      evidenceId: `ev-${actionId}-${this.clock.nowMs()}`,
      planId: this.lastPlanContext?.planId ?? "unknown-plan",
      planRevision: this.lastPlanContext?.planRevision ?? 1,
      driverId: "demo-fixture-browser-driver",
      driverVersion: DEMO_ADAPTER_VERSION,
      platform: "browser",
      actionIds: [actionId],
      status,
      verificationPassed,
      sanitizedErrorCode,
      redactedSummaryZh: verificationPassed
        ? `浏览器演示驱动执行成功并通过回读校验（${actionId}）`
        : `浏览器演示驱动停止：${sanitizedErrorCode ?? status}（${actionId}）`,
      recordedAt: this.clock.nowIso()
    };
  }
}
