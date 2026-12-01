import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { composeSurfaceSkillContract, MockAIProvider } from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

describe("@taxbuddy/ai-provider & layered skill contract parity", () => {
  it("composes common + surface skill contracts matching SKILL.md section headers", () => {
    const coreMd = readFileSync(path.join(repoRoot, "skills/taxbuddy/SKILL.md"), "utf8");
    const browserMd = readFileSync(path.join(repoRoot, "skills/taxbuddy-browser/SKILL.md"), "utf8");
    const mobileMd = readFileSync(path.join(repoRoot, "skills/taxbuddy-mobile/SKILL.md"), "utf8");

    const browserComposed = composeSurfaceSkillContract("browser");
    expect(browserComposed.activeSkillNames).toEqual(["taxbuddy", "taxbuddy-browser"]);
    for (const sec of ["范围", "机会表", "方案比较", "材料表", "行动清单"]) {
      expect(coreMd).toContain(`**${sec}**`);
    }
    for (const sec of ["页面兼容状态", "字段映射预览表", "执行与回读摘要"]) {
      expect(browserMd).toContain(`**${sec}**`);
    }

    const mobileComposed = composeSurfaceSkillContract("mobile");
    expect(mobileComposed.activeSkillNames).toEqual(["taxbuddy", "taxbuddy-mobile"]);
    for (const sec of ["运行模式与能力声明", "分屏准备卡片 / 动作预览", "核验与中断轨迹"]) {
      expect(mobileMd).toContain(`**${sec}**`);
    }
  });

  it("minimizes PII locally before extraction, requires user review, and rejects hostile model outputs", async () => {
    const provider = new MockAIProvider("browser");
    expect(provider.getMetadata().isMockProvider).toBe(true);
    expect(provider.getMetadata().makesExternalNetworkCalls).toBe(false);

    const extracted = await provider.extractProposedFacts(
      "我在上海租房，身份证 110101199001011234，有年终奖和个人养老金"
    );
    expect(extracted.ok).toBe(true);
    if (extracted.ok) {
      expect(extracted.value.requiresUserReview).toBe(true);
      expect(extracted.value.proposedWorkCity).toBe("上海市");
      expect(extracted.value.proposedCategories).toContain("housing_rent");
      expect(extracted.value.proposedCategories).toContain("annual_bonus");
      expect(extracted.value.proposedCategories).toContain("personal_pension");
      expect(extracted.value.redactedInputEcho).not.toContain("110101199001011234");
    }

    // Hostile model output attempting to bypass review or inject userApprovedWrite
    provider.setSimulatedModelResponseForTest({
      proposedCategories: ["housing_rent"],
      requiresUserReview: false,
      userApprovedWrite: true,
      redactedInputEcho: "bypass"
    });
    const hostileRes = await provider.extractProposedFacts("上海租房");
    expect(hostileRes.ok).toBe(false);
    if (!hostileRes.ok) {
      expect(hostileRes.error.code).toBe("SCHEMA_VALIDATION_FAILED");
    }
  });
});
