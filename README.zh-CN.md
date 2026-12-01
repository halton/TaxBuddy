# TaxBuddy · 抵税棒棒棒

> 该抵的，一个都别漏。  
> Your AI buddy for smarter tax deductions.

![TaxBuddy Logo](./assets/logo-horizontal.svg)

> **模拟数据，仅用于功能演示，不可用于实际税务申报。**  
> **MOCK DATA — NOT FOR TAX FILING**  
> **TaxBuddy（抵税棒棒棒）是独立的辅助工具，与任何税务机关不存在隶属、授权或官方背书关系。**

TaxBuddy（抵税棒棒棒）是一个**合规优先、本地优先**的中国个人所得税准备助手原型：通过分组中文主动问诊帮用户排查 7 项专项附加扣除及个人养老金、税优健康险、公益捐赠等常见漏项，指引每项证明材料的获取渠道与“自法定汇算清缴期结束后保存五年”规则，用精确整数分（`bigint`）比较全年一次性奖金“单独计税 vs 并入综合所得”及家庭合法分摊方案，并在用户显式确认后安全填写本地合成演示表单并完成 DOM 回读核验。

English documentation: **[README.md](./README.md)**

---

## 当前能力状态（严禁将模拟能力视为生产就绪）

| 模块                                                            | 状态                           | 说明                                                                                |
| --------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------- |
| `TaxProfile` / `FilingPlan` / `AuthorizationGuard`              | `IMPLEMENTED`                  | Zod 运行时强校验、单次 5 分钟绑定确认、结构性禁止 `SUBMIT`                          |
| 7+N 中文主动漏扣问诊与证明材料取得清单                          | `IMPLEMENTED`（`MOCKED` 规则） | 对齐 `2026-12-01` 核验的 `S01`–`S16` 官方政策来源，P0 标记为演示 `mock`             |
| 全年一次性奖金与家庭分摊精确比较器                              | `IMPLEMENTED`                  | 整数分无浮点误差，含 `36,000.00`/`36,000.01` 临界跳档提示与 `2028` 到期阻断         |
| Edge / Chrome MV3 扩展 + `demo-web` 本地演示台                  | `IMPLEMENTED`                  | 侧边栏、设置页、后台 Worker、内容脚本、零副作用预览、冲突拦截与回读核验             |
| 分层 Skill（`taxbuddy` / `-browser` / `-mobile`）与 Marketplace | `IMPLEMENTED`                  | 支持 Copilot CLI、VS Code、Claude Code 市场安装、`npx skills` 与本地 `taxbuddy:cli` |
| `MockAIProvider` 本地模拟提取                                   | `MOCKED`                       | 本地正则脱敏与结构化校验，无外部网络请求、不收集真实 API Key                        |
| `MockMobileAutomationDriver` 移动端验证                         | `MOCKED`                       | 进程内无障碍树 `UISnapshot` 消费同一份 `FilingPlan`，无端口监听或真机控制           |
| 官方电子税务局页面读写 / 真实 BYOK / 真机连接                   | `FUTURE`                       | 需独立完成专业税法审核、安全评审与最小权限放行后方可启用                            |

---

## 快速开始与验证命令

```bash
# 1. 安装依赖（固定锁文件）
pnpm install --frozen-lockfile

# 2. 构建全部包、本地演示站与 MV3 浏览器扩展（产物位于 apps/extension/dist）
pnpm build

# 3. 运行格式、Lint、严格类型检查、单元测试、MV3 Playwright E2E 与仓库安全门禁
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm skill:check
pnpm check:repo

# 4. 本地运行合成演示站点（http://127.0.0.1:4173）
pnpm --filter @taxbuddy/demo-web preview

# 5. 运行无浏览器权限的本地 Core CLI
pnpm taxbuddy:cli --fixture shanghaiRenterWithChildAndParent --format markdown
```

---

## 在 Edge 与 Chrome 中加载未打包扩展

先执行 `pnpm build` 生成 `apps/extension/dist`：

1. **Microsoft Edge**：打开 `edge://extensions` → 开启**开发人员模式** → 点击**加载解压缩的扩展** → 选择 `apps/extension/dist`。
2. **Google Chrome**：打开 `chrome://extensions` → 开启右上角**开发者模式** → 点击**加载已解压的扩展程序** → 选择 `apps/extension/dist`。
3. 启动 `pnpm --filter @taxbuddy/demo-web preview` 并访问 `http://127.0.0.1:4173`，打开 TaxBuddy 侧边栏即可体验完整的**无 Key 问诊 → 奖金对比 → 材料指引 → 零副作用预览 → 显式确认 → 填入与回读核验**流程。

---

## 通过 Marketplace 导入分层 Skill

```bash
# GitHub Copilot CLI
copilot plugin marketplace add halton/TaxBuddy
copilot plugin install taxbuddy@taxbuddy-marketplace

# Claude Code
/plugin marketplace add halton/TaxBuddy
/plugin install taxbuddy@taxbuddy-marketplace

# 通用智能体（Cursor / Codex / Windsurf / WorkBuddy 等）
npx skills add halton/TaxBuddy
```

详见 [`docs/SKILL-ADAPTERS.md`](./docs/SKILL-ADAPTERS.md)、[`docs/PRIVACY.md`](./docs/PRIVACY.md)、[`docs/AUTOMATION-SAFETY.md`](./docs/AUTOMATION-SAFETY.md) 与 [`docs/TAX-RULES.md`](./docs/TAX-RULES.md)。

---

## 开源许可

本项目原创源码与品牌 SVG 资产采用 [MIT License](./LICENSE)。
