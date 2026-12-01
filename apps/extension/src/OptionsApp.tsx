import { MOCK_DATA_BANNER_ZH, PRODUCT_DISCLAIMER_ZH } from "@taxbuddy/tax-domain";
import React, { useState } from "react";
import type { BackgroundResponse } from "./messages.js";

export function OptionsApp(): React.JSX.Element {
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleReset = async () => {
    const res = (await chrome.runtime.sendMessage({
      type: "BG_RESET_ALL_DATA"
    })) as BackgroundResponse;
    if (res.ok) {
      setResetMessage(res.messageZh ?? "已清空所有本地数据。");
    }
  };

  return (
    <main
      style={{
        maxWidth: "720px",
        margin: "24px auto",
        padding: "20px",
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: "12px",
        fontFamily: "system-ui, -apple-system, sans-serif",
        color: "#0f172a"
      }}
    >
      <h1 style={{ marginTop: 0, color: "#065f46" }}>TaxBuddy · 设置、AI 边界与隐私控制</h1>
      <p style={{ background: "#fef3c7", padding: "10px", borderRadius: "6px" }}>
        ⚠️ {MOCK_DATA_BANNER_ZH}
      </p>

      <section style={{ marginBottom: "18px" }}>
        <h2 style={{ fontSize: "16px" }}>AI Provider 模式（P0 明确状态）</h2>
        <div
          data-testid="ai-mode-disclosure"
          style={{
            background: "#f8fafc",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            padding: "12px"
          }}
        >
          <div>
            <strong>当前激活提供方：</strong>
            <code>Local Rules Mode + MockAIProvider（纯本地模拟，无外部网络请求）</code>
          </div>
          <div>
            <strong>数据是否离开本机：</strong>否（P0 不收集 API Key，不向任何第三方发送纳税人信息）
          </div>
          <div>
            <strong>规则权威边界：</strong>所有资格评估、金额计算与写入授权均由本地确定性引擎裁决
          </div>
        </div>
      </section>

      <section style={{ marginBottom: "18px" }}>
        <h2 style={{ fontSize: "16px" }}>数据保留与一键清空</h2>
        <ul>
          <li>敏感税务档案与字段解析值仅驻留当前侧边栏活动内存，关闭侧边栏即释放。</li>
          <li>本地仅保留最多 100 条、不超过 7 天的脱敏活动摘要（从不使用浏览器同步存储）。</li>
          <li>清空本地数据不会删除您此前手动导出的文件。</li>
        </ul>
        <button
          type="button"
          data-testid="options-reset-btn"
          onClick={() => void handleReset()}
          style={{
            background: "#b91c1c",
            color: "#fff",
            border: "none",
            borderRadius: "6px",
            padding: "8px 14px",
            cursor: "pointer"
          }}
        >
          清空所有 TaxBuddy 本地记录并撤销授权
        </button>
        {resetMessage && (
          <p role="status" data-testid="options-reset-status" style={{ color: "#065f46" }}>
            {resetMessage}
          </p>
        )}
      </section>

      <footer style={{ fontSize: "12px", color: "#64748b" }}>{PRODUCT_DISCLAIMER_ZH}</footer>
    </main>
  );
}
