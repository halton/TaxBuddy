import {
  AuthorizationGuard,
  computeFieldChangeDigest,
  type AutomationPlan,
  type ExecutionEvidence,
  type ProposedFieldChange
} from "@taxbuddy/automation-contracts";
import { DEMO_ADAPTER_VERSION, DEMO_FIXTURE_FIELD_MAPPINGS } from "@taxbuddy/browser-driver";
import { validateFilingPlan } from "@taxbuddy/filing-plan";
import {
  BoundedActivityStore,
  maskValueByClassification,
  type StorageAdapter
} from "@taxbuddy/privacy";
import { SystemClock } from "@taxbuddy/shared";
import {
  ALLOWED_EXTENSION_DEMO_ORIGINS,
  BackgroundRequestSchema,
  ContentScriptResponseSchema,
  type BackgroundResponse,
  type ContentScriptRequest
} from "./messages.js";

class ChromeLocalStorageAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    const out = await chrome.storage.local.get(key);
    const val = out[key];
    return typeof val === "string" ? val : null;
  }

  async setItem(key: string, value: string): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }

  async removeItem(key: string): Promise<void> {
    await chrome.storage.local.remove(key);
  }

  async clear(): Promise<void> {
    await chrome.storage.local.clear();
  }
}

const IN_FLIGHT_WRITE_MARKER_KEY = "taxbuddy.inFlightWriteMarker.v1";

const clock = new SystemClock();
const storage = new ChromeLocalStorageAdapter();
const activityStore = new BoundedActivityStore(storage, clock);
const authGuard = new AuthorizationGuard(clock);
let resetEpoch = 0;

if (chrome.sidePanel?.setPanelBehavior) {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

async function checkInterruptedInFlightMarker(): Promise<string | undefined> {
  const marker = await storage.getItem(IN_FLIGHT_WRITE_MARKER_KEY);
  if (!marker) {
    return undefined;
  }
  await storage.removeItem(IN_FLIGHT_WRITE_MARKER_KEY);
  await activityStore.append({
    eventId: `ev-interrupt-${clock.nowMs()}`,
    eventType: "execution_interrupted",
    summaryRedactedZh: "检测到上一次写入在后台挂起或页面切换中中断；未自动重放，请重新预览并确认。",
    sanitizedErrorCode: "EXECUTION_INTERRUPTED"
  });
  return "检测到上一次写入因后台休眠或中断未确认完成；系统已拒绝自动重放，请重新读取并预览。";
}

function isTrustedExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) {
    return false;
  }
  const baseUrl = chrome.runtime.getURL("");
  return Boolean(
    sender.url && sender.url.startsWith(baseUrl) && !sender.tab?.url?.startsWith("http")
  );
}

async function verifyAllowedDemoTabOrigin(tabId: number): Promise<string | null> {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return null;
    const origin = new URL(tab.url).origin;
    return (ALLOWED_EXTENSION_DEMO_ORIGINS as readonly string[]).includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

type SendContentResult =
  | Extract<BackgroundResponse, { ok: false }>
  | {
      ok: true;
      contentData: Extract<ReturnType<typeof ContentScriptResponseSchema.parse>, { ok: true }>;
    };

async function sendToDemoContentScript(
  tabId: number,
  payload: ContentScriptRequest
): Promise<SendContentResult> {
  const allowedOrigin = await verifyAllowedDemoTabOrigin(tabId);
  if (!allowedOrigin) {
    return {
      ok: false,
      errorCode: "PAGE_INCOMPATIBLE",
      messageZh: "当前目标标签页不是受支持的本地演示站点（http://127.0.0.1:4173），已拒绝访问。"
    };
  }

  try {
    const rawResp: unknown = await chrome.tabs.sendMessage(tabId, payload);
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
      messageZh: "无法连接到演示页面脚本（页面可能已关闭或不是受支持的演示页）。"
    };
  }
}

chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  if (!isTrustedExtensionPageSender(sender)) {
    sendResponse({
      ok: false,
      errorCode: "AUTHORIZATION_INVALID",
      messageZh: "拒绝来自非受信任扩展页面的调用请求。"
    } satisfies BackgroundResponse);
    return false;
  }

  const parsed = BackgroundRequestSchema.safeParse(rawMessage);
  if (!parsed.success) {
    sendResponse({
      ok: false,
      errorCode: "SCHEMA_VALIDATION_FAILED",
      messageZh: "后台请求消息结构校验失败。"
    } satisfies BackgroundResponse);
    return false;
  }

  const req = parsed.data;
  const requestEpoch = resetEpoch;

  void (async () => {
    if (req.type === "BG_RESET_ALL_DATA") {
      resetEpoch += 1;
      authGuard.revokeAll();
      await storage.clear();
      sendResponse({
        ok: true,
        messageZh: "已清除所有 TaxBuddy 本地活动记录、撤销所有确认令牌并重置会话状态。"
      } satisfies BackgroundResponse);
      return;
    }

    if (req.type === "BG_GET_ACTIVITY_LOGS") {
      const interruptedNotice = await checkInterruptedInFlightMarker();
      const logs = await activityStore.pruneAndLoad();
      sendResponse({
        ok: true,
        activityLogs: logs,
        interruptedRecoveryNoticeZh: interruptedNotice
      } satisfies BackgroundResponse);
      return;
    }

    if (req.type === "BG_DRY_RUN_PREVIEW") {
      if (!req.readConsentGranted) {
        sendResponse({
          ok: false,
          errorCode: "AUTHORIZATION_INVALID",
          messageZh: "读取演示页面字段前需先勾选本页读取授权。"
        } satisfies BackgroundResponse);
        return;
      }

      const planCheck = validateFilingPlan(req.plan, { targetEnvironment: "demo" });
      if (!planCheck.ok) {
        sendResponse({
          ok: false,
          errorCode: planCheck.error.code,
          messageZh: planCheck.error.userMessageZh
        } satisfies BackgroundResponse);
        return;
      }

      const inspectRes = await sendToDemoContentScript(req.tabId, {
        type: "CONTENT_INSPECT_DEMO_FORM",
        allowedOrigins: [...ALLOWED_EXTENSION_DEMO_ORIGINS]
      });
      if (requestEpoch !== resetEpoch) {
        sendResponse({
          ok: false,
          errorCode: "EXECUTION_INTERRUPTED",
          messageZh: "会话已重置，已丢弃在途预览响应。"
        } satisfies BackgroundResponse);
        return;
      }
      if (!inspectRes.ok) {
        sendResponse(inspectRes);
        return;
      }

      const snapshot = inspectRes.contentData.snapshot;
      if (!snapshot) {
        sendResponse({
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: "未能读取到有效的演示表单快照。"
        } satisfies BackgroundResponse);
        return;
      }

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
            sendResponse({
              ok: false,
              errorCode: "PAGE_INCOMPATIBLE",
              messageZh: `字段映射缺失或无解析值：${field.fieldId}`
            } satisfies BackgroundResponse);
            return;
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
      const target = {
        platform: "browser" as const,
        originOrPackage: snapshot.originOrPackage,
        pageOrScreenId: snapshot.pageOrScreenId,
        pageFingerprint: snapshot.pageFingerprint,
        adapterVersion: DEMO_ADAPTER_VERSION
      };

      const automationPlan: AutomationPlan = {
        automationPlanId: `auto-${req.plan.planId}-r${req.plan.revision}`,
        sourcePlanId: req.plan.planId,
        sourcePlanRevision: req.plan.revision,
        profileRevision: req.plan.profileRevision,
        ruleSetVersion: req.plan.ruleSetVersion,
        platform: "browser",
        target,
        createdAt: clock.nowIso(),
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

      await activityStore.append({
        eventId: `ev-preview-${clock.nowMs()}`,
        eventType: "preview_created",
        planId: req.plan.planId,
        summaryRedactedZh: `完成演示表单无副作用 Dry-run 预览（共 ${proposedChanges.length} 个拟填字段）`
      });

      sendResponse({
        ok: true,
        automationPlan
      } satisfies BackgroundResponse);
      return;
    }

    if (req.type === "BG_CONFIRM_AND_EXECUTE") {
      const action = req.automationPlan.actions[0];
      if (!action) {
        sendResponse({
          ok: false,
          errorCode: "INVALID_USER_INPUT",
          messageZh: "当前预览计划没有可执行的写入动作。"
        } satisfies BackgroundResponse);
        return;
      }

      const issuedAuth = authGuard.issueFromConfirmation(req.confirmation);
      if (!issuedAuth.ok) {
        sendResponse({
          ok: false,
          errorCode: issuedAuth.error.code,
          messageZh: issuedAuth.error.userMessageZh
        } satisfies BackgroundResponse);
        return;
      }

      // Re-inspect live tab right before writing to detect navigation or value drift
      const inspectRes = await sendToDemoContentScript(req.tabId, {
        type: "CONTENT_INSPECT_DEMO_FORM",
        allowedOrigins: [...ALLOWED_EXTENSION_DEMO_ORIGINS]
      });
      if (requestEpoch !== resetEpoch) {
        sendResponse({
          ok: false,
          errorCode: "EXECUTION_INTERRUPTED",
          messageZh: "会话已重置，已取消写入。"
        } satisfies BackgroundResponse);
        return;
      }
      if (!inspectRes.ok || !inspectRes.contentData.snapshot) {
        sendResponse(
          inspectRes.ok
            ? { ok: false, errorCode: "PAGE_INCOMPATIBLE", messageZh: "无法获取实时表单快照。" }
            : inspectRes
        );
        return;
      }

      const snapshot = inspectRes.contentData.snapshot;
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
          sendResponse({
            ok: false,
            errorCode: "PAGE_INCOMPATIBLE",
            messageZh: `写入前核验失败：缺少字段 ${fieldId}`
          } satisfies BackgroundResponse);
          return;
        }
        liveDigestEntries.push({
          fieldId,
          currentValue: snap.currentValue,
          proposedValue: rawProposed
        });
        valuesByDomKey[mapping.domFieldKey] = rawProposed;
      }

      const currentDigest = await computeFieldChangeDigest(liveDigestEntries);
      const authCheck = authGuard.authorizeAction(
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
        await activityStore.append({
          eventId: `ev-auth-fail-${clock.nowMs()}`,
          eventType: "write_failed",
          planId: req.automationPlan.sourcePlanId,
          sanitizedErrorCode: authCheck.error.code,
          summaryRedactedZh: `写入授权核验拒绝：${authCheck.error.code}`
        });
        sendResponse({
          ok: false,
          errorCode: authCheck.error.code,
          messageZh: authCheck.error.userMessageZh
        } satisfies BackgroundResponse);
        return;
      }

      await storage.setItem(
        IN_FLIGHT_WRITE_MARKER_KEY,
        JSON.stringify({ actionId: action.id, startedAt: clock.nowIso() })
      );

      const writeRes = await sendToDemoContentScript(req.tabId, {
        type: "CONTENT_WRITE_DEMO_FIELDS",
        allowedOrigins: [...ALLOWED_EXTENSION_DEMO_ORIGINS],
        expectedFingerprint: snapshot.pageFingerprint,
        valuesByDomKey
      });

      await storage.removeItem(IN_FLIGHT_WRITE_MARKER_KEY);

      if (requestEpoch !== resetEpoch) {
        sendResponse({
          ok: false,
          errorCode: "EXECUTION_INTERRUPTED",
          messageZh: "会话已在执行期间重置。"
        } satisfies BackgroundResponse);
        return;
      }

      if (!writeRes.ok) {
        await activityStore.append({
          eventId: `ev-write-err-${clock.nowMs()}`,
          eventType:
            writeRes.errorCode === "EXECUTION_INTERRUPTED"
              ? "execution_interrupted"
              : "write_failed",
          planId: req.automationPlan.sourcePlanId,
          sanitizedErrorCode: writeRes.errorCode,
          summaryRedactedZh: `演示表单写入未完成（${writeRes.errorCode}）`
        });
        sendResponse(writeRes);
        return;
      }

      const evidence: ExecutionEvidence = {
        evidenceId: `ev-exec-${clock.nowMs()}`,
        planId: req.automationPlan.sourcePlanId,
        planRevision: req.automationPlan.sourcePlanRevision,
        driverId: "mv3-demo-browser-driver",
        driverVersion: DEMO_ADAPTER_VERSION,
        platform: "browser",
        actionIds: [action.id],
        status: "succeeded",
        verificationPassed: Boolean(writeRes.contentData.verifiedReadback),
        redactedSummaryZh: `已向本地演示页写入并回读核验 ${writeRes.contentData.writtenDomKeys?.length ?? 0} 个字段（不含原始个人敏感值）`,
        recordedAt: clock.nowIso()
      };

      await activityStore.append({
        eventId: evidence.evidenceId,
        eventType: "write_verified",
        planId: evidence.planId,
        summaryRedactedZh: evidence.redactedSummaryZh
      });

      sendResponse({
        ok: true,
        evidence,
        messageZh: evidence.redactedSummaryZh
      } satisfies BackgroundResponse);
    }
  })();

  return true;
});
