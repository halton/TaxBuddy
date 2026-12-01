import type { AutomationPlan, ExecutionEvidence } from "@taxbuddy/automation-contracts";
import {
  exportRedactedPreparationSummary,
  generateFilingPlan,
  ProactiveQuestionnaireSession,
  SYNTHETIC_DEMO_PROFILES,
  type GeneratedPlanBundle
} from "@taxbuddy/core";
import type { ActivityEvent } from "@taxbuddy/privacy";
import {
  knownFact,
  MOCK_DATA_BANNER_EN,
  MOCK_DATA_BANNER_ZH,
  PRODUCT_DISCLAIMER_ZH,
  skippedFact,
  unknownFact,
  type FactValue,
  type FilingStage,
  type TaxProfile
} from "@taxbuddy/tax-domain";
import React, { useEffect, useMemo, useState } from "react";
import type { BackgroundRequest, BackgroundResponse } from "./messages.js";

function createBlankQuestionnaireProfile(taxYear: number, filingStage: FilingStage): TaxProfile {
  const nowIso = new Date().toISOString();
  return {
    schemaVersion: "1.0",
    profileId: `session-profile-${taxYear}`,
    revision: 1,
    taxYear,
    filingStage,
    jurisdiction: "CN",
    isSyntheticDemo: true,
    person: {
      displayLabel: "本地会话用户（演示）",
      residentStatus: "resident"
    },
    employment: {
      primaryWorkCity: knownFact("上海市")
    },
    household: {
      maritalStatus: "single",
      children: [],
      medicalRecords: []
    },
    alreadyClaimed: [],
    answers: [],
    evidence: [],
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

async function resolveTargetDemoTabId(): Promise<number | null> {
  const params = new URLSearchParams(window.location.search);
  const queryTabId = Number(params.get("tabId"));
  if (Number.isInteger(queryTabId) && queryTabId > 0) {
    return queryTabId;
  }
  const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeCandidate = activeTabs.find((t) => t.url?.startsWith("http://127.0.0.1"));
  if (activeCandidate?.id) {
    return activeCandidate.id;
  }
  const demoTabs = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
  return demoTabs[0]?.id ?? null;
}

async function sendBackgroundRequest(req: BackgroundRequest): Promise<BackgroundResponse> {
  return (await chrome.runtime.sendMessage(req)) as BackgroundResponse;
}

export function SidePanelApp(): React.JSX.Element {
  const [taxYear, setTaxYear] = useState<number>(2026);
  const [filingStage, setFilingStage] = useState<FilingStage>("annual_reconciliation");
  const [session, setSession] = useState(
    () =>
      new ProactiveQuestionnaireSession(
        createBlankQuestionnaireProfile(2026, "annual_reconciliation")
      )
  );
  const [profileVersionTick, setProfileVersionTick] = useState(0);
  const [readConsentGranted, setReadConsentGranted] = useState(false);
  const [exportPersonalValuesConsent, setExportPersonalValuesConsent] = useState(false);
  const [automationPlan, setAutomationPlan] = useState<AutomationPlan | null>(null);
  const [executionEvidence, setExecutionEvidence] = useState<ExecutionEvidence | null>(null);
  const [activityLogs, setActivityLogs] = useState<ActivityEvent[]>([]);
  const [statusBannerZh, setStatusBannerZh] = useState<string | null>(null);
  const [errorBannerZh, setErrorBannerZh] = useState<string | null>(null);
  const [exportedMarkdown, setExportedMarkdown] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"workflow" | "activity">("workflow");

  const profile = useMemo(() => {
    void profileVersionTick;
    return session.getProfile();
  }, [session, profileVersionTick]);

  const currentStep = useMemo(() => {
    void profileVersionTick;
    return session.getNextStep();
  }, [session, profileVersionTick]);

  const generatedBundle: GeneratedPlanBundle | null = useMemo(() => {
    const res = generateFilingPlan(profile);
    return res.ok ? res.value : null;
  }, [profile]);

  const refreshLogs = async () => {
    const res = await sendBackgroundRequest({ type: "BG_GET_ACTIVITY_LOGS" });
    if (res.ok) {
      setActivityLogs(res.activityLogs ?? []);
      if (res.interruptedRecoveryNoticeZh) {
        setErrorBannerZh(res.interruptedRecoveryNoticeZh);
      }
    }
  };

  useEffect(() => {
    void refreshLogs();
  }, []);

  const loadSyntheticFixture = () => {
    const fixture = structuredClone(SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!);
    fixture.taxYear = taxYear;
    fixture.filingStage = filingStage;
    setSession(new ProactiveQuestionnaireSession(fixture));
    setProfileVersionTick((v) => v + 1);
    setAutomationPlan(null);
    setExecutionEvidence(null);
    setErrorBannerZh(null);
    setStatusBannerZh("已载入上海租房 + 育儿满3岁衔接 + 独生赡养 + 年终奖合成演示档案。");
  };

  const handleAnswer = (questionId: string, fact: FactValue<boolean>) => {
    session.recordScreeningAnswer(questionId, fact);
    if (questionId === "q-housing-rent" && fact.state === "known" && fact.value) {
      session.updateProfile((curr) => ({
        ...curr,
        household: {
          ...(curr.household ?? { maritalStatus: "single", children: [], medicalRecords: [] }),
          rentsInPrimaryWorkCity: knownFact(true),
          ownsHomeInPrimaryWorkCity: knownFact(false),
          isLeaseSignatory: knownFact(true),
          rentCityTier: "tier_1500",
          rentEligibleMonths: knownFact(12)
        }
      }));
    }
    setProfileVersionTick((v) => v + 1);
    setAutomationPlan(null); // Invalidate stale preview on any profile change!
    setExecutionEvidence(null);
  };

  const handleDryRunPreview = async () => {
    setErrorBannerZh(null);
    setStatusBannerZh(null);
    if (!generatedBundle) {
      setErrorBannerZh("当前尚未生成有效的演示计划。");
      return;
    }
    const tabId = await resolveTargetDemoTabId();
    if (!tabId) {
      setErrorBannerZh("未找到已打开的本地演示页面（http://127.0.0.1:4173）。");
      return;
    }
    const res = await sendBackgroundRequest({
      type: "BG_DRY_RUN_PREVIEW",
      tabId,
      readConsentGranted,
      plan: generatedBundle.plan,
      resolvedValuesByFieldId: generatedBundle.resolvedValuesByFieldId
    });
    if (!res.ok) {
      setAutomationPlan(null);
      setErrorBannerZh(`[${res.errorCode}] ${res.messageZh}`);
      return;
    }
    setAutomationPlan(res.automationPlan ?? null);
    setStatusBannerZh("已完成无副作用 Dry-run 差异预览，请核对下方字段变更后显式确认。");
    await refreshLogs();
  };

  const handleConfirmAndExecute = async () => {
    setErrorBannerZh(null);
    if (!generatedBundle || !automationPlan || automationPlan.actions.length === 0) {
      setErrorBannerZh("没有待确认的可执行字段变更。");
      return;
    }
    const tabId = await resolveTargetDemoTabId();
    if (!tabId) {
      setErrorBannerZh("目标本地演示标签页已关闭或不可用。");
      return;
    }
    const action = automationPlan.actions[0]!;
    const res = await sendBackgroundRequest({
      type: "BG_CONFIRM_AND_EXECUTE",
      tabId,
      automationPlan,
      confirmation: {
        confirmationId: `ui-conf-${Date.now()}`,
        confirmedByTrustedUi: true,
        confirmedAt: new Date().toISOString(),
        planId: automationPlan.sourcePlanId,
        planRevision: automationPlan.sourcePlanRevision,
        profileRevision: automationPlan.profileRevision,
        ruleSetVersion: automationPlan.ruleSetVersion,
        actionIds: [action.id],
        targetOriginOrPackage: automationPlan.target.originOrPackage,
        pageFingerprint: automationPlan.target.pageFingerprint,
        fieldChangeDigest: automationPlan.fieldChangeDigest
      },
      resolvedValuesByFieldId: generatedBundle.resolvedValuesByFieldId
    });

    if (!res.ok) {
      setErrorBannerZh(`[${res.errorCode}] ${res.messageZh}`);
      await refreshLogs();
      return;
    }

    setExecutionEvidence(res.evidence ?? null);
    setAutomationPlan(null); // Single-use confirmation consumed
    setStatusBannerZh(res.messageZh ?? "已完成写入并通过 DOM 回读校验。");
    await refreshLogs();
  };

  const handleResetAll = async () => {
    await sendBackgroundRequest({ type: "BG_RESET_ALL_DATA" });
    setSession(
      new ProactiveQuestionnaireSession(createBlankQuestionnaireProfile(taxYear, filingStage))
    );
    setProfileVersionTick((v) => v + 1);
    setReadConsentGranted(false);
    setExportPersonalValuesConsent(false);
    setAutomationPlan(null);
    setExecutionEvidence(null);
    setExportedMarkdown(null);
    setActivityLogs([]);
    setErrorBannerZh(null);
    setStatusBannerZh("已清空当前会话内存与扩展本地活动记录，并撤销所有授权令牌。");
  };

  const plan = generatedBundle?.plan;

  return (
    <div
      style={{
        padding: "14px",
        fontFamily: "system-ui, -apple-system, sans-serif",
        color: "#0f172a",
        fontSize: "13px",
        lineHeight: 1.5
      }}
    >
      <div
        role="alert"
        data-testid="mock-warning-banner"
        style={{
          background: "#fef3c7",
          border: "1px solid #f59e0b",
          borderRadius: "8px",
          padding: "8px 10px",
          marginBottom: "10px"
        }}
      >
        <strong>⚠️ {MOCK_DATA_BANNER_ZH}</strong>
        <div style={{ fontSize: "11px" }}>{MOCK_DATA_BANNER_EN}</div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "10px"
        }}
      >
        <div>
          <strong style={{ fontSize: "16px", color: "#065f46" }}>TaxBuddy · 抵税棒棒棒</strong>
          <div style={{ fontSize: "11px", color: "#64748b" }}>
            无 Key 本地确定性规则模式（P0 演示）
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          <button
            type="button"
            data-testid="tab-workflow-btn"
            onClick={() => setActiveTab("workflow")}
            style={{
              padding: "4px 8px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              background: activeTab === "workflow" ? "#065f46" : "#fff",
              color: activeTab === "workflow" ? "#fff" : "#0f172a"
            }}
          >
            准备流程
          </button>
          <button
            type="button"
            data-testid="tab-activity-btn"
            onClick={() => {
              setActiveTab("activity");
              void refreshLogs();
            }}
            style={{
              padding: "4px 8px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              background: activeTab === "activity" ? "#065f46" : "#fff",
              color: activeTab === "activity" ? "#fff" : "#0f172a"
            }}
          >
            活动记录 ({activityLogs.length})
          </button>
          <button
            type="button"
            data-testid="reset-all-btn"
            onClick={() => void handleResetAll()}
            style={{
              padding: "4px 8px",
              borderRadius: "6px",
              border: "1px solid #ef4444",
              background: "#fff",
              color: "#b91c1c"
            }}
          >
            清空重置
          </button>
        </div>
      </div>

      {statusBannerZh && (
        <div
          role="status"
          data-testid="status-banner"
          style={{
            background: "#ecfdf5",
            border: "1px solid #10b981",
            borderRadius: "6px",
            padding: "8px",
            marginBottom: "10px",
            color: "#065f46"
          }}
        >
          {statusBannerZh}
        </div>
      )}

      {errorBannerZh && (
        <div
          role="alert"
          data-testid="error-banner"
          style={{
            background: "#fef2f2",
            border: "1px solid #ef4444",
            borderRadius: "6px",
            padding: "8px",
            marginBottom: "10px",
            color: "#991b1b"
          }}
        >
          {errorBannerZh}
        </div>
      )}

      {activeTab === "activity" ? (
        <section data-testid="activity-log-section">
          <h2 style={{ fontSize: "14px", margin: "0 0 8px 0" }}>
            脱敏活动与审计记录（最多保留 100 条 / 7 天）
          </h2>
          {activityLogs.length === 0 ? (
            <p style={{ color: "#64748b" }}>暂无活动记录。</p>
          ) : (
            <ul style={{ paddingLeft: "18px", margin: 0 }}>
              {activityLogs.map((ev) => (
                <li key={ev.eventId} style={{ marginBottom: "6px" }}>
                  <code>[{ev.eventType}]</code> {ev.summaryRedactedZh}{" "}
                  <span style={{ color: "#64748b", fontSize: "11px" }}>({ev.timestamp})</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div>
          <section
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "10px",
              marginBottom: "10px"
            }}
          >
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <label htmlFor="sp-tax-year">所得年度：</label>
              <select
                id="sp-tax-year"
                data-testid="select-tax-year"
                value={taxYear}
                onChange={(e) => {
                  const nextYear = Number(e.target.value);
                  setTaxYear(nextYear);
                  session.updateProfile((c) => ({ ...c, taxYear: nextYear }));
                  setProfileVersionTick((v) => v + 1);
                  setAutomationPlan(null);
                }}
              >
                <option value={2026}>2026 所得年度</option>
                <option value={2027}>2027 所得年度</option>
                <option value={2028}>2028 所得年度（检验超期阻断）</option>
              </select>

              <label htmlFor="sp-stage">阶段：</label>
              <select
                id="sp-stage"
                value={filingStage}
                onChange={(e) => {
                  const nextStage = e.target.value as FilingStage;
                  setFilingStage(nextStage);
                  session.updateProfile((c) => ({ ...c, filingStage: nextStage }));
                  setProfileVersionTick((v) => v + 1);
                  setAutomationPlan(null);
                }}
              >
                <option value="annual_reconciliation">年度汇算清缴</option>
                <option value="withholding">当年预扣预缴</option>
              </select>

              <button
                type="button"
                data-testid="load-synthetic-fixture-btn"
                onClick={loadSyntheticFixture}
                style={{
                  background: "#065f46",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "6px 10px",
                  cursor: "pointer"
                }}
              >
                载入合成演示档案
              </button>
            </div>
          </section>

          {currentStep && (
            <section
              data-testid="questionnaire-section"
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "10px",
                marginBottom: "10px"
              }}
            >
              <h2 style={{ fontSize: "14px", margin: "0 0 6px 0" }}>
                主动漏扣问诊（第 {currentStep.groupIndex} / {currentStep.totalGroups} 组）
              </h2>
              {currentStep.questions.map((q) => (
                <div
                  key={q.questionId}
                  style={{
                    borderTop: "1px solid #f1f5f9",
                    paddingTop: "8px",
                    marginTop: "8px"
                  }}
                >
                  <div>
                    <strong>{q.promptZh}</strong>
                  </div>
                  <div style={{ fontSize: "11px", color: "#64748b", marginBottom: "6px" }}>
                    {q.whyAskedZh}（来源：{q.sourceIds.join(", ")}）
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      data-testid={`ans-yes-${q.questionId}`}
                      onClick={() => handleAnswer(q.questionId, knownFact(true))}
                    >
                      是
                    </button>
                    <button
                      type="button"
                      data-testid={`ans-no-${q.questionId}`}
                      onClick={() => handleAnswer(q.questionId, knownFact(false))}
                    >
                      否
                    </button>
                    <button
                      type="button"
                      data-testid={`ans-unknown-${q.questionId}`}
                      onClick={() => handleAnswer(q.questionId, unknownFact())}
                    >
                      不确定
                    </button>
                    <button
                      type="button"
                      data-testid={`ans-skip-${q.questionId}`}
                      onClick={() => handleAnswer(q.questionId, skippedFact())}
                    >
                      跳过
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {plan && (
            <section
              data-testid="results-section"
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "10px",
                marginBottom: "10px"
              }}
            >
              <h2 style={{ fontSize: "14px", margin: "0 0 6px 0" }}>
                扣除候选与材料指引（计划状态：<span data-testid="plan-status">{plan.status}</span>）
              </h2>
              {plan.candidates.length === 0 ? (
                <p style={{ color: "#64748b", margin: 0 }}>
                  请回答上方问诊问题或点击“载入合成演示档案”。
                </p>
              ) : (
                <ul data-testid="candidates-list" style={{ paddingLeft: "18px", margin: "6px 0" }}>
                  {plan.candidates.map((c) => (
                    <li key={c.category} style={{ marginBottom: "4px" }}>
                      <strong>{c.titleZh}</strong>：<code>{c.status}</code>｜潜在年度额{" "}
                      <strong>{c.possibleAnnualDeductionYuan}</strong> 元｜已享{" "}
                      {c.alreadyClaimedDeductionYuan ?? "待确认"}｜待核{" "}
                      {c.unclaimedAmountToVerifyYuan ?? "待确认"}
                    </li>
                  ))}
                </ul>
              )}

              {plan.bonusComparison && (
                <div
                  data-testid="bonus-comparison-card"
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    padding: "8px",
                    marginTop: "8px"
                  }}
                >
                  <strong>全年一次性奖金计税方案对比：</strong>
                  {plan.bonusComparison.comparisonStatus === "compared" ? (
                    <div>
                      单独计税总税额{" "}
                      <strong>{plan.bonusComparison.separateScenario.totalAnnualTaxYuan}</strong> 元
                      vs 并入综合所得总税额{" "}
                      <strong>{plan.bonusComparison.mergedScenario.totalAnnualTaxYuan}</strong> 元 →
                      推荐：
                      <strong data-testid="bonus-recommended-option">
                        {plan.bonusComparison.lowerTaxOption}
                      </strong>
                      （差额 {plan.bonusComparison.differenceYuan} 元）
                    </div>
                  ) : (
                    <div>
                      已阻断（{plan.bonusComparison.reasonCode}）：
                      {plan.bonusComparison.explanationZh}
                    </div>
                  )}
                </div>
              )}

              {plan.evidenceChecklist.length > 0 && (
                <details style={{ marginTop: "8px" }} open>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                    证明材料与取得渠道（共 {plan.evidenceChecklist.length} 项）
                  </summary>
                  <ul data-testid="evidence-list" style={{ paddingLeft: "18px", margin: "6px 0" }}>
                    {plan.evidenceChecklist.map((ev) => (
                      <li key={ev.requirementId} style={{ marginBottom: "4px" }}>
                        <strong>{ev.titleZh}</strong>：{ev.acquisitionChannelZh}（
                        {ev.retentionRuleZh}）
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div style={{ marginTop: "10px", borderTop: "1px solid #e2e8f0", paddingTop: "8px" }}>
                <label
                  style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}
                >
                  <input
                    type="checkbox"
                    data-testid="read-consent-checkbox"
                    checked={readConsentGranted}
                    onChange={(e) => setReadConsentGranted(e.target.checked)}
                  />
                  我同意读取当前本地演示页面（127.0.0.1:4173）表单现值以生成无副作用差异预览
                </label>

                <label
                  style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}
                >
                  <input
                    type="checkbox"
                    data-testid="export-personal-consent-checkbox"
                    checked={exportPersonalValuesConsent}
                    onChange={(e) => setExportPersonalValuesConsent(e.target.checked)}
                  />
                  单独同意在导出的准备摘要中包含当前会话填写字段（证件号与手机号仍自动脱敏）
                </label>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    data-testid="dry-run-preview-btn"
                    onClick={() => void handleDryRunPreview()}
                    style={{
                      background: "#0284c7",
                      color: "#fff",
                      border: "none",
                      borderRadius: "6px",
                      padding: "6px 12px",
                      cursor: "pointer"
                    }}
                  >
                    生成表单差异预览（Dry-Run）
                  </button>

                  <button
                    type="button"
                    data-testid="export-summary-btn"
                    onClick={() =>
                      setExportedMarkdown(
                        exportRedactedPreparationSummary(plan, {
                          includePersonalValues: exportPersonalValuesConsent,
                          resolvedValuesByFieldId: generatedBundle?.resolvedValuesByFieldId
                        })
                      )
                    }
                    style={{
                      background: "#fff",
                      color: "#0f172a",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      padding: "6px 12px",
                      cursor: "pointer"
                    }}
                  >
                    生成脱敏准备摘要
                  </button>
                </div>
              </div>
            </section>
          )}

          {automationPlan && (
            <section
              data-testid="confirmation-panel"
              style={{
                background: "#fffbeb",
                border: "2px solid #f59e0b",
                borderRadius: "8px",
                padding: "10px",
                marginBottom: "10px"
              }}
            >
              <h2 style={{ fontSize: "14px", margin: "0 0 6px 0", color: "#92400e" }}>
                写入前显式确认（单次有效 · 5 分钟过期 · 不自动提交）
              </h2>
              <div style={{ fontSize: "12px", marginBottom: "6px" }}>
                目标页面：<code>{automationPlan.target.originOrPackage}</code>（指纹{" "}
                <code>{automationPlan.target.pageFingerprint}</code>）
              </div>
              {automationPlan.actions[0]?.proposedChanges.map((ch) => (
                <div
                  key={ch.fieldId}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    borderBottom: "1px dashed #fcd34d",
                    padding: "4px 0"
                  }}
                >
                  <span>{ch.labelZh}</span>
                  <span>
                    现值：<code>{ch.currentValueRedacted || "(空)"}</code> → 拟填：
                    <strong>{ch.proposedValueRedacted}</strong>
                    {ch.hasConflict && <strong style={{ color: "#b91c1c" }}> [冲突]</strong>}
                  </span>
                </div>
              ))}
              <button
                type="button"
                data-testid="confirm-write-btn"
                disabled={automationPlan.hasConflicts}
                onClick={() => void handleConfirmAndExecute()}
                style={{
                  marginTop: "10px",
                  background: automationPlan.hasConflicts ? "#9ca3af" : "#059669",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "8px 14px",
                  cursor: automationPlan.hasConflicts ? "not-allowed" : "pointer",
                  fontWeight: 600
                }}
              >
                确认无误，填入演示表单并回读校验
              </button>
            </section>
          )}

          {executionEvidence && (
            <section
              data-testid="execution-evidence-card"
              style={{
                background: "#ecfdf5",
                border: "1px solid #10b981",
                borderRadius: "8px",
                padding: "10px",
                marginBottom: "10px"
              }}
            >
              <strong>✅ 执行与回读核验结果：</strong>
              <div>
                状态：{executionEvidence.status}｜回读通过：
                {String(executionEvidence.verificationPassed)}
              </div>
              <div>{executionEvidence.redactedSummaryZh}</div>
            </section>
          )}

          {exportedMarkdown && (
            <section data-testid="exported-markdown-card" style={{ marginBottom: "10px" }}>
              <textarea
                readOnly
                rows={8}
                value={exportedMarkdown}
                style={{ width: "100%", fontFamily: "monospace", fontSize: "11px" }}
              />
            </section>
          )}
        </div>
      )}

      <footer style={{ marginTop: "12px", fontSize: "11px", color: "#64748b" }}>
        {PRODUCT_DISCLAIMER_ZH}
      </footer>
    </div>
  );
}
