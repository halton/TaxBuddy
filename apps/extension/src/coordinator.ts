import {
  AuthorizationGuard,
  computeFieldChangeDigest,
  DEFAULT_AUTHORIZATION_TTL_MS,
  type AutomationPlan,
  type ExecutionEvidence,
  type ProposedFieldChange
} from "@taxbuddy/automation-contracts";
import { DEMO_ADAPTER_VERSION, DEMO_FIXTURE_FIELD_MAPPINGS } from "@taxbuddy/browser-driver";
import { validateFilingPlan } from "@taxbuddy/filing-plan";
import {
  BoundedActivityStore,
  ConsentRegistry,
  maskValueByClassification,
  type StorageAdapter
} from "@taxbuddy/privacy";
import { SystemClock, type Clock } from "@taxbuddy/shared";
import {
  ALLOWED_EXTENSION_DEMO_ORIGINS,
  BackgroundRequestSchema,
  ContentScriptResponseSchema,
  type BackgroundResponse,
  type ContentScriptRequest
} from "./messages.js";

export const IN_FLIGHT_WRITE_MARKER_KEY = "taxbuddy.inFlightWriteMarker.v1" as const;

export interface SenderDescriptor {
  readonly id?: string;
  readonly url?: string;
  readonly tabUrl?: string;
}

export function isTrustedExtensionSender(
  sender: SenderDescriptor,
  expectedExtensionId: string,
  extensionBaseUrl: string
): boolean {
  if (sender.id !== expectedExtensionId) {
    return false;
  }
  if (!sender.url || !sender.url.startsWith(extensionBaseUrl)) {
    return false;
  }
  if (sender.tabUrl && (sender.tabUrl.startsWith("http:") || sender.tabUrl.startsWith("https:"))) {
    return false;
  }
  return true;
}

export interface TabBridge {
  getTabUrl(tabId: number): Promise<string | null>;
  sendContentRequest(tabId: number, payload: ContentScriptRequest): Promise<unknown>;
}

interface IssuedPreviewSession {
  readonly automationPlanId: string;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
  consumed: boolean;
}

export interface ExtensionCoordinatorOptions {
  readonly expectedExtensionId: string;
  readonly extensionBaseUrl: string;
  readonly storage: StorageAdapter;
  readonly tabBridge: TabBridge;
  readonly clock?: Clock;
  readonly allowedOrigins?: readonly string[];
  readonly authorizationTtlMs?: number;
}

export class ExtensionCoordinator {
  private readonly expectedExtensionId: string;
  private readonly extensionBaseUrl: string;
  private readonly storage: StorageAdapter;
  private readonly tabBridge: TabBridge;
  private readonly clock: Clock;
  private readonly allowedOrigins: readonly string[];
  private readonly ttlMs: number;
  private readonly activityStore: BoundedActivityStore;
  private readonly authGuard: AuthorizationGuard;
  private readonly consents: ConsentRegistry;
  private readonly previewSessions = new Map<string, IssuedPreviewSession>();
  private resetEpoch = 0;

  constructor(options: ExtensionCoordinatorOptions) {
    this.expectedExtensionId = options.expectedExtensionId;
    this.extensionBaseUrl = options.extensionBaseUrl;
    this.storage = options.storage;
    this.tabBridge = options.tabBridge;
    this.clock = options.clock ?? new SystemClock();
    this.allowedOrigins = options.allowedOrigins ?? ALLOWED_EXTENSION_DEMO_ORIGINS;
    this.ttlMs = options.authorizationTtlMs ?? DEFAULT_AUTHORIZATION_TTL_MS;
    this.activityStore = new BoundedActivityStore(this.storage, this.clock);
    this.authGuard = new AuthorizationGuard(this.clock, this.ttlMs);
    this.consents = new ConsentRegistry(this.clock);
  }

  async handleMessage(rawMessage: unknown, sender: SenderDescriptor): Promise<BackgroundResponse> {
    if (!isTrustedExtensionSender(sender, this.expectedExtensionId, this.extensionBaseUrl)) {
      return {
        ok: false,
        errorCode: "AUTHORIZATION_INVALID",
        messageZh: "拒绝来自非受信任扩展页面的调用请求。"
      };
    }

    const parsed = BackgroundRequestSchema.safeParse(rawMessage);
    if (!parsed.success) {
      return {
        ok: false,
        errorCode: "SCHEMA_VALIDATION_FAILED",
        messageZh: "后台请求消息结构校验失败。"
      };
    }

    const req = parsed.data;
    const requestEpoch = this.resetEpoch;

    if (req.type === "BG_RESET_ALL_DATA") {
      this.resetEpoch += 1;
      this.authGuard.revokeAll();
      this.consents.revokeAll();
      this.previewSessions.clear();
      await this.storage.clear();
      return {
        ok: true,
        messageZh: "已清除所有 TaxBuddy 本地活动记录、撤销所有确认令牌并重置会话状态。"
      };
    }

    if (req.type === "BG_GET_ACTIVITY_LOGS") {
      const interruptedNotice = await this.recoverInterruptedInFlightMarker();
      const logs = await this.activityStore.pruneAndLoad();
      return {
        ok: true,
        activityLogs: logs,
        interruptedRecoveryNoticeZh: interruptedNotice
      };
    }

    if (req.type === "BG_DRY_RUN_PREVIEW") {
      if (!req.readConsentGranted) {
        return {
          ok: false,
          errorCode: "AUTHORIZATION_INVALID",
          messageZh: "读取演示页面字段前需先勾选本页读取授权。"
        };
      }

      const planCheck = validateFilingPlan(req.plan, { targetEnvironment: "demo" });
      if (!planCheck.ok) {
        return {
          ok: false,
          errorCode: planCheck.error.code,
          messageZh: planCheck.error.userMessageZh
        };
      }

      const inspectRes = await this.sendToAllowedContentScript(req.tabId, {
        type: "CONTENT_INSPECT_DEMO_FORM",
        allowedOrigins: [...this.allowedOrigins]
      });
      if (requestEpoch !== this.resetEpoch) {
        return {
          ok: false,
          errorCode: "EXECUTION_INTERRUPTED",
          messageZh: "会话已重置，已丢弃在途预览响应，不回填已清空状态。"
        };
      }
      if (!inspectRes.ok) {
        return inspectRes;
      }

      const snapshot = inspectRes.contentData.snapshot;
      if (!snapshot) {
        return {
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: "未能读取到有效的演示表单快照。"
        };
      }

      this.consents.grant("read_demo_page", snapshot.originOrPackage, this.ttlMs);

      const snapByKey = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
      const mappingByFieldId = new Map(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.fieldId, m]));

      const proposedChanges: ProposedFieldChange[] = [];
      const digestEntries: Array<{ fieldId: string; currentValue: string; proposedValue: string }> =
        [];
      const fieldRefs: string[] = [];
      const ruleRefs = new Set<string>();
      let hasConflicts = false;
      let anyAutosave = false;

      for (const task of req.plan.tasks) {
        if (task.status === "blocked") continue;
        for (const field of task.fields) {
          const mapping = mappingByFieldId.get(field.fieldId);
          const snap = mapping ? snapByKey.get(mapping.domFieldKey) : undefined;
          const rawProposed = req.resolvedValuesByFieldId[field.fieldId];
          if (!mapping || !snap || rawProposed === undefined) {
            return {
              ok: false,
              errorCode: "PAGE_INCOMPATIBLE",
              messageZh: `字段映射缺失或无解析值：${field.fieldId}`
            };
          }
          const conflict = snap.currentValue !== "" && snap.currentValue !== rawProposed;
          if (conflict) hasConflicts = true;
          if (snap.triggersAutosave) anyAutosave = true;

          proposedChanges.push({
            fieldId: field.fieldId,
            platformFieldLocatorKey: mapping.domFieldKey,
            labelZh: field.labelZh,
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
      const nowMs = this.clock.nowMs();
      const automationPlanId = `auto-${req.plan.planId}-r${req.plan.revision}-${nowMs}`;
      const target = {
        platform: "browser" as const,
        originOrPackage: snapshot.originOrPackage,
        pageOrScreenId: snapshot.pageOrScreenId,
        pageFingerprint: snapshot.pageFingerprint,
        adapterVersion: DEMO_ADAPTER_VERSION
      };

      const automationPlan: AutomationPlan = {
        automationPlanId,
        sourcePlanId: req.plan.planId,
        sourcePlanRevision: req.plan.revision,
        profileRevision: req.plan.profileRevision,
        ruleSetVersion: req.plan.ruleSetVersion,
        platform: "browser",
        target,
        createdAt: this.clock.nowIso(),
        actions:
          proposedChanges.length === 0
            ? []
            : [
                {
                  id: `act-write-${req.plan.planId}-r${req.plan.revision}`,
                  taskId: "batch-demo-fields",
                  operation: "write_fields",
                  riskLevel: "WRITE",
                  target,
                  fieldReferences: fieldRefs,
                  proposedChanges,
                  triggersAutosave: anyAutosave,
                  redactedDescription: `准备向本地演示表单填入 ${proposedChanges.length} 个字段`,
                  reason: "执行用户核对的本地演示 FilingPlan",
                  ruleReferences: Array.from(ruleRefs),
                  expectedResult: "写入全部字段并通过回读验证",
                  rollbackPossible: false
                }
              ],
        fieldChangeDigest: digest,
        hasConflicts,
        warningsZh: hasConflicts ? ["检测到演示表单部分字段已有不同非空值，将阻止静默覆盖。"] : []
      };

      this.previewSessions.set(automationPlanId, {
        automationPlanId,
        issuedAtMs: nowMs,
        expiresAtMs: nowMs + this.ttlMs,
        consumed: false
      });

      if (requestEpoch === this.resetEpoch) {
        await this.activityStore.append({
          eventId: `ev-preview-${nowMs}`,
          eventType: "preview_created",
          planId: req.plan.planId,
          summaryRedactedZh: `完成演示表单无副作用 Dry-run 预览（共 ${proposedChanges.length} 个拟填字段）`
        });
      }

      return {
        ok: true,
        automationPlan
      };
    }

    // BG_CONFIRM_AND_EXECUTE
    const action = req.automationPlan.actions[0];
    if (!action) {
      return {
        ok: false,
        errorCode: "INVALID_USER_INPUT",
        messageZh: "当前预览计划没有可执行的写入动作。"
      };
    }

    if (action.operation === "submit_declaration" || action.riskLevel === "SUBMIT") {
      return {
        ok: false,
        errorCode: "SUBMIT_BLOCKED",
        messageZh: "MVP 已禁用最终申报提交（SUBMIT），请本人在官方页面核对后自行提交。"
      };
    }

    const previewSession = this.previewSessions.get(req.automationPlan.automationPlanId);
    if (!previewSession) {
      return {
        ok: false,
        errorCode: "AUTHORIZATION_INVALID",
        messageZh: "未找到对应的本会话预览记录（可能已重置或非本会话签发），请重新预览。"
      };
    }

    if (previewSession.consumed) {
      return {
        ok: false,
        errorCode: "AUTHORIZATION_REPLAYED",
        messageZh: "该预览确认已使用过（单次有效），重复写入必须重新预览并确认。"
      };
    }

    if (this.clock.nowMs() > previewSession.expiresAtMs) {
      return {
        ok: false,
        errorCode: "AUTHORIZATION_EXPIRED",
        messageZh: "预览确认已超过 5 分钟有效期，请重新生成预览并确认。"
      };
    }

    const issuedAuth = this.authGuard.issueFromConfirmation(req.confirmation);
    if (!issuedAuth.ok) {
      return {
        ok: false,
        errorCode: issuedAuth.error.code,
        messageZh: issuedAuth.error.userMessageZh
      };
    }

    const inspectRes = await this.sendToAllowedContentScript(req.tabId, {
      type: "CONTENT_INSPECT_DEMO_FORM",
      allowedOrigins: [...this.allowedOrigins]
    });
    if (requestEpoch !== this.resetEpoch) {
      return {
        ok: false,
        errorCode: "EXECUTION_INTERRUPTED",
        messageZh: "会话已重置，已取消写入。"
      };
    }
    if (!inspectRes.ok) {
      return inspectRes;
    }
    const snapshot = inspectRes.contentData.snapshot;
    if (!snapshot) {
      return {
        ok: false,
        errorCode: "PAGE_INCOMPATIBLE",
        messageZh: "无法获取实时表单快照。"
      };
    }

    const snapByKey = new Map(snapshot.fields.map((f) => [f.locatorKey, f]));
    const mappingByFieldId = new Map(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.fieldId, m]));
    const liveDigestEntries: Array<{
      fieldId: string;
      currentValue: string;
      proposedValue: string;
    }> = [];
    const valuesByDomKey: Record<string, string> = {};

    for (const fieldId of action.fieldReferences) {
      const mapping = mappingByFieldId.get(fieldId);
      const snap = mapping ? snapByKey.get(mapping.domFieldKey) : undefined;
      const rawProposed = req.resolvedValuesByFieldId[fieldId];
      if (!mapping || !snap || rawProposed === undefined) {
        return {
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: `写入前核验失败：缺少字段 ${fieldId}`
        };
      }
      if (snap.currentValue !== "" && snap.currentValue !== rawProposed) {
        await this.recordFailureLog(
          req.automationPlan.sourcePlanId,
          "FIELD_CONFLICT",
          `字段“${mapping.expectedLabelSubstringZh}”出现冲突现值，已停止写入`
        );
        return {
          ok: false,
          errorCode: "FIELD_CONFLICT",
          messageZh: `字段“${mapping.expectedLabelSubstringZh}”已有冲突值，已拒绝静默覆盖。`
        };
      }
      liveDigestEntries.push({
        fieldId,
        currentValue: snap.currentValue,
        proposedValue: rawProposed
      });
      valuesByDomKey[mapping.domFieldKey] = rawProposed;
    }

    const currentDigest = await computeFieldChangeDigest(liveDigestEntries);
    const authCheck = this.authGuard.authorizeAction(
      action,
      {
        planId: req.automationPlan.sourcePlanId,
        planRevision: req.automationPlan.sourcePlanRevision,
        profileRevision: req.automationPlan.profileRevision,
        ruleSetVersion: req.automationPlan.ruleSetVersion,
        targetOriginOrPackage: snapshot.originOrPackage,
        pageFingerprint: snapshot.pageFingerprint,
        currentFieldChangeDigest: currentDigest
      },
      issuedAuth.value
    );

    if (!authCheck.ok) {
      await this.recordFailureLog(
        req.automationPlan.sourcePlanId,
        authCheck.error.code,
        `写入授权核验拒绝：${authCheck.error.code}`
      );
      return {
        ok: false,
        errorCode: authCheck.error.code,
        messageZh: authCheck.error.userMessageZh
      };
    }

    // Mark single-use preview consumed BEFORE executing write so it can never be replayed
    previewSession.consumed = true;
    this.consents.grant("write_demo_fields", snapshot.originOrPackage, this.ttlMs);

    await this.storage.setItem(
      IN_FLIGHT_WRITE_MARKER_KEY,
      JSON.stringify({ actionId: action.id, startedAt: this.clock.nowIso() })
    );

    const writeRes = await this.sendToAllowedContentScript(req.tabId, {
      type: "CONTENT_WRITE_DEMO_FIELDS",
      allowedOrigins: [...this.allowedOrigins],
      expectedFingerprint: snapshot.pageFingerprint,
      valuesByDomKey
    });

    if (requestEpoch !== this.resetEpoch) {
      return {
        ok: false,
        errorCode: "EXECUTION_INTERRUPTED",
        messageZh: "会话已在执行期间重置，已丢弃在途响应。"
      };
    }

    await this.storage.removeItem(IN_FLIGHT_WRITE_MARKER_KEY);

    if (!writeRes.ok) {
      await this.activityStore.append({
        eventId: `ev-write-err-${this.clock.nowMs()}`,
        eventType:
          writeRes.errorCode === "EXECUTION_INTERRUPTED" ? "execution_interrupted" : "write_failed",
        planId: req.automationPlan.sourcePlanId,
        sanitizedErrorCode: writeRes.errorCode,
        summaryRedactedZh: `演示表单写入未完成（${writeRes.errorCode}）`
      });
      return writeRes;
    }

    const evidence: ExecutionEvidence = {
      evidenceId: `ev-exec-${this.clock.nowMs()}`,
      planId: req.automationPlan.sourcePlanId,
      planRevision: req.automationPlan.sourcePlanRevision,
      driverId: "mv3-demo-browser-driver",
      driverVersion: DEMO_ADAPTER_VERSION,
      platform: "browser",
      actionIds: [action.id],
      status: "succeeded",
      verificationPassed: Boolean(writeRes.contentData.verifiedReadback),
      redactedSummaryZh: `已向本地演示页写入并回读核验 ${writeRes.contentData.writtenDomKeys?.length ?? 0} 个字段（不含原始个人敏感值）`,
      recordedAt: this.clock.nowIso()
    };

    await this.activityStore.append({
      eventId: evidence.evidenceId,
      eventType: "write_verified",
      planId: evidence.planId,
      summaryRedactedZh: evidence.redactedSummaryZh
    });

    return {
      ok: true,
      evidence,
      messageZh: evidence.redactedSummaryZh
    };
  }

  private async recoverInterruptedInFlightMarker(): Promise<string | undefined> {
    const marker = await this.storage.getItem(IN_FLIGHT_WRITE_MARKER_KEY);
    if (!marker) {
      return undefined;
    }
    await this.storage.removeItem(IN_FLIGHT_WRITE_MARKER_KEY);
    await this.activityStore.append({
      eventId: `ev-interrupt-${this.clock.nowMs()}`,
      eventType: "execution_interrupted",
      summaryRedactedZh: "检测到上一次写入在后台休眠或异常中中断；未自动重放，请重新预览并确认。",
      sanitizedErrorCode: "EXECUTION_INTERRUPTED"
    });
    return "检测到上一次写入因后台休眠或页面异常中断未确认完成；系统已拒绝自动重放，请重新读取并预览。";
  }

  private async recordFailureLog(
    planId: string,
    errorCode: string,
    summaryRedactedZh: string
  ): Promise<void> {
    await this.activityStore.append({
      eventId: `ev-fail-${this.clock.nowMs()}`,
      eventType: "write_failed",
      planId,
      sanitizedErrorCode: errorCode,
      summaryRedactedZh
    });
  }

  private async sendToAllowedContentScript(
    tabId: number,
    payload: ContentScriptRequest
  ): Promise<
    | Extract<BackgroundResponse, { ok: false }>
    | {
        ok: true;
        contentData: Extract<ReturnType<typeof ContentScriptResponseSchema.parse>, { ok: true }>;
      }
  > {
    const tabUrl = await this.tabBridge.getTabUrl(tabId);
    let originAllowed = false;
    if (tabUrl) {
      try {
        const origin = new URL(tabUrl).origin;
        originAllowed = this.allowedOrigins.includes(origin);
      } catch {
        originAllowed = false;
      }
    }
    if (!originAllowed) {
      return {
        ok: false,
        errorCode: "PAGE_INCOMPATIBLE",
        messageZh: "当前目标标签页不是受支持的本地演示站点（http://127.0.0.1:4173），已拒绝访问。"
      };
    }

    try {
      const rawResp = await this.tabBridge.sendContentRequest(tabId, payload);
      const parsed = ContentScriptResponseSchema.safeParse(rawResp);
      if (!parsed.success) {
        return {
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: "演示页面未返回有效响应，请刷新本地演示页后重试。"
        };
      }
      if (!parsed.data.ok) {
        return {
          ok: false,
          errorCode: parsed.data.errorCode,
          messageZh: parsed.data.messageZh
        };
      }
      return { ok: true, contentData: parsed.data };
    } catch {
      return {
        ok: false,
        errorCode: "PAGE_INCOMPATIBLE",
        messageZh: "无法连接到演示页面脚本（页面可能已关闭或已导航离开）。"
      };
    }
  }
}
