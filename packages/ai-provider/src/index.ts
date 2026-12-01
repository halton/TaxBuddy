import { containsUnredactedPiiOrSecret, scrubFreeTextPii } from "@taxbuddy/privacy";
import { err, ok, TaxBuddyError, type Result } from "@taxbuddy/shared";
import { DeductionCategorySchema, type DeductionCategory } from "@taxbuddy/tax-domain";
import { z } from "zod";
import {
  composeSurfaceSkillContract,
  type ComposedSurfaceContract,
  type TaxBuddySurfaceKind
} from "./skill-contracts.js";

export * from "./skill-contracts.js";

export const ProposedIntakeExtractionSchema = z
  .object({
    proposedCategories: z.array(DeductionCategorySchema),
    proposedWorkCity: z.string().max(32).optional(),
    requiresUserReview: z.literal(true),
    redactedInputEcho: z.string()
  })
  .strict();
export type ProposedIntakeExtraction = z.infer<typeof ProposedIntakeExtractionSchema>;

export interface AIProviderMetadata {
  readonly providerId: string;
  readonly displayNameZh: string;
  readonly isMockProvider: boolean;
  readonly makesExternalNetworkCalls: boolean;
  readonly composedContract: ComposedSurfaceContract;
}

export interface AIProvider {
  getMetadata(): AIProviderMetadata;
  previewMinimizedPayload(rawUserText: string): Result<{ readonly minimizedText: string }>;
  extractProposedFacts(
    rawUserText: string,
    options?: { signal?: AbortSignal }
  ): Promise<Result<ProposedIntakeExtraction>>;
}

/**
 * Deterministic, offline MockAIProvider for P0.
 * Never makes external network calls, never accepts API keys, and never decides tax eligibility or write authorization.
 */
export class MockAIProvider implements AIProvider {
  private readonly surface: TaxBuddySurfaceKind;
  private simulatedRawModelResponseOverride: unknown | null = null;

  constructor(surface: TaxBuddySurfaceKind = "browser") {
    this.surface = surface;
  }

  getMetadata(): AIProviderMetadata {
    return {
      providerId: "mock-local-ai-provider",
      displayNameZh: "MockAIProvider（本地确定性模拟 · 无外部网络请求）",
      isMockProvider: true,
      makesExternalNetworkCalls: false,
      composedContract: composeSurfaceSkillContract(this.surface)
    };
  }

  setSimulatedModelResponseForTest(override: unknown | null): void {
    this.simulatedRawModelResponseOverride = override;
  }

  previewMinimizedPayload(rawUserText: string): Result<{ readonly minimizedText: string }> {
    const minimizedText = scrubFreeTextPii(rawUserText.trim());
    if (!minimizedText) {
      return err(new TaxBuddyError("INVALID_USER_INPUT", "输入描述为空，无需调用提取助手。"));
    }
    if (containsUnredactedPiiOrSecret(minimizedText)) {
      return err(
        new TaxBuddyError(
          "SCHEMA_VALIDATION_FAILED",
          "本地脱敏后仍检测到高风险身份或密钥特征，已阻断请求，请继续使用无 Key 规则问答。"
        )
      );
    }
    return ok({ minimizedText });
  }

  async extractProposedFacts(
    rawUserText: string,
    options?: { signal?: AbortSignal }
  ): Promise<Result<ProposedIntakeExtraction>> {
    if (options?.signal?.aborted) {
      return err(new TaxBuddyError("EXECUTION_INTERRUPTED", "已取消模拟提取请求。"));
    }

    const previewRes = this.previewMinimizedPayload(rawUserText);
    if (!previewRes.ok) {
      return previewRes;
    }
    const { minimizedText } = previewRes.value;

    if (this.simulatedRawModelResponseOverride !== null) {
      const validatedOverride = ProposedIntakeExtractionSchema.safeParse(
        this.simulatedRawModelResponseOverride
      );
      if (!validatedOverride.success) {
        return err(
          new TaxBuddyError(
            "SCHEMA_VALIDATION_FAILED",
            "拒绝未通过安全结构校验的模型输出（模型不得直接宣告资格或伪造用户写入确认）。"
          )
        );
      }
      return ok(validatedOverride.data);
    }

    const categories = new Set<DeductionCategory>();
    if (/租房|房租/.test(minimizedText)) categories.add("housing_rent");
    if (/房贷|按揭|首套/.test(minimizedText)) categories.add("housing_loan_interest");
    if (/婴幼儿|宝宝|未满3/.test(minimizedText)) categories.add("infant_care");
    if (/子女|上学|幼儿园|小学|初中|高中|大学/.test(minimizedText)) {
      categories.add("child_education");
    }
    if (/父母|老人|赡养|60岁/.test(minimizedText)) categories.add("elderly_support");
    if (/继续教育|在职研|证书|职业资格/.test(minimizedText)) {
      categories.add("continuing_education");
    }
    if (/医药|住院|大病|医保/.test(minimizedText)) categories.add("serious_illness_medical");
    if (/个人养老金/.test(minimizedText)) categories.add("personal_pension");
    if (/税优|健康险/.test(minimizedText)) categories.add("tax_health_insurance");
    if (/捐赠|公益|慈善/.test(minimizedText)) categories.add("public_donation");
    if (/年终奖|一次性奖金/.test(minimizedText)) categories.add("annual_bonus");

    const cityMatch = /(上海|北京|深圳|广州|杭州|成都|苏州|南京|武汉)市?/.exec(minimizedText);
    const proposedWorkCity = cityMatch ? `${cityMatch[1]}市` : undefined;

    const candidateOutput: ProposedIntakeExtraction = {
      proposedCategories: Array.from(categories),
      proposedWorkCity,
      requiresUserReview: true,
      redactedInputEcho: minimizedText
    };

    const parsed = ProposedIntakeExtractionSchema.safeParse(candidateOutput);
    if (!parsed.success) {
      return err(new TaxBuddyError("SCHEMA_VALIDATION_FAILED", "提取结果结构校验未通过。"));
    }
    return ok(parsed.data);
  }
}
