import { err, ok, TaxBuddyError, type Result } from "@taxbuddy/shared";
import {
  BonusComparisonResultSchema,
  DeductionCategorySchema,
  DeductionEligibilitySchema,
  EvidenceChecklistItemSchema,
  FilingStageSchema,
  NonCredentialClassificationSchema,
  PolicyReviewStatusSchema,
  TaxYearSchema
} from "@taxbuddy/tax-domain";
import { z } from "zod";

export const SUPPORTED_FILING_PLAN_SCHEMA_VERSION = "1.0" as const;

const FORBIDDEN_SELECTOR_OR_SCRIPT_PATTERN =
  /(^|[,\s])(#[A-Za-z][\w-]*|\.[A-Za-z][\w-]*|\/\/[A-Za-z*])|<script\b|javascript:|tap\(\s*\d+\s*,\s*\d+\s*\)|click\(\s*['"#]/i;

const SafeIdentifierSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Identifier must be platform-neutral alphanumeric/kebab/dot");

const SafeTextSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((val) => !FORBIDDEN_SELECTOR_OR_SCRIPT_PATTERN.test(val), {
    message: "Platform selectors, coordinates, or executable scripts are forbidden in FilingPlan"
  });

export const BlockingReasonCodeSchema = z.enum([
  "missing_information",
  "requires_professional_review",
  "mutually_exclusive_conflict",
  "unsupported_tax_year",
  "unreviewed_rule_for_live",
  "nonresident_unsupported",
  "evidence_mismatch"
]);
export type BlockingReasonCode = z.infer<typeof BlockingReasonCodeSchema>;

export const FilingFieldConstraintSchema = z
  .object({
    required: z.boolean().default(true),
    valueKind: z.enum(["string", "decimal_yuan", "integer", "enum", "year_month", "boolean"]),
    allowedValues: z.array(z.string()).optional(),
    minNumber: z.number().optional(),
    maxNumber: z.number().optional()
  })
  .strict();
export type FilingFieldConstraint = z.infer<typeof FilingFieldConstraintSchema>;

export const FilingFieldSchema = z
  .object({
    fieldId: SafeIdentifierSchema,
    category: DeductionCategorySchema,
    labelZh: SafeTextSchema,
    classification: NonCredentialClassificationSchema,
    profileValueRef: SafeIdentifierSchema,
    redactedPreviewValue: SafeTextSchema,
    constraints: FilingFieldConstraintSchema
  })
  .strict();
export type FilingField = z.infer<typeof FilingFieldSchema>;

export const SemanticIntentTypeSchema = z.enum(["prepare_fields", "verify_fields"]);
export type SemanticIntentType = z.infer<typeof SemanticIntentTypeSchema>;

export const SemanticActionIntentSchema = z
  .object({
    intentId: SafeIdentifierSchema,
    intentType: SemanticIntentTypeSchema,
    taskId: SafeIdentifierSchema,
    fieldIds: z.array(SafeIdentifierSchema).min(1),
    reasonZh: SafeTextSchema
  })
  .strict();
export type SemanticActionIntent = z.infer<typeof SemanticActionIntentSchema>;

export const FilingTaskStatusSchema = z.enum(["ready", "needs_confirmation", "blocked"]);
export type FilingTaskStatus = z.infer<typeof FilingTaskStatusSchema>;

export const FilingTaskSchema = z
  .object({
    id: SafeIdentifierSchema,
    category: DeductionCategorySchema,
    titleZh: SafeTextSchema,
    status: FilingTaskStatusSchema,
    dependencies: z.array(SafeIdentifierSchema).default([]),
    preconditionsZh: z.array(SafeTextSchema).default([]),
    blockingReasons: z.array(BlockingReasonCodeSchema).default([]),
    fields: z.array(FilingFieldSchema),
    evidenceItemIds: z.array(SafeIdentifierSchema),
    ruleReferences: z.array(SafeIdentifierSchema).min(1),
    sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1),
    actions: z.array(SemanticActionIntentSchema)
  })
  .strict();
export type FilingTask = z.infer<typeof FilingTaskSchema>;

export const PlanEnvironmentSchema = z.enum(["demo", "live"]);
export type PlanEnvironment = z.infer<typeof PlanEnvironmentSchema>;

export const FilingPlanSchema = z
  .object({
    schemaVersion: z.literal(SUPPORTED_FILING_PLAN_SCHEMA_VERSION),
    planId: SafeIdentifierSchema,
    revision: z.number().int().min(1),
    createdAt: z.string().datetime(),
    environment: PlanEnvironmentSchema,
    taxYear: TaxYearSchema,
    filingStage: FilingStageSchema,
    jurisdiction: z.literal("CN"),
    profileId: SafeIdentifierSchema,
    profileRevision: z.number().int().min(1),
    ruleSetVersion: SafeIdentifierSchema,
    ruleReviewStatus: PolicyReviewStatusSchema,
    status: z.enum(["ready", "blocked"]),
    blockingReasons: z.array(BlockingReasonCodeSchema),
    candidates: z.array(DeductionEligibilitySchema),
    evidenceChecklist: z.array(EvidenceChecklistItemSchema),
    bonusComparison: BonusComparisonResultSchema.optional(),
    tasks: z.array(FilingTaskSchema),
    warningsZh: z.array(SafeTextSchema).min(1),
    disclaimersZh: z.array(SafeTextSchema).min(1)
  })
  .strict();
export type FilingPlan = z.infer<typeof FilingPlanSchema>;

function detectDependencyCycle(tasks: readonly FilingTask[]): string | null {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const state = new Map<string, "visiting" | "visited">();

  const visit = (taskId: string): string | null => {
    const current = state.get(taskId);
    if (current === "visiting") {
      return taskId;
    }
    if (current === "visited") {
      return null;
    }
    state.set(taskId, "visiting");
    const task = byId.get(taskId);
    if (!task) {
      return null;
    }
    for (const depId of task.dependencies) {
      const cycleNode = visit(depId);
      if (cycleNode) {
        return cycleNode;
      }
    }
    state.set(taskId, "visited");
    return null;
  };

  for (const task of tasks) {
    const cycle = visit(task.id);
    if (cycle) {
      return cycle;
    }
  }
  return null;
}

export interface ValidateFilingPlanOptions {
  readonly targetEnvironment?: PlanEnvironment;
}

export function validateFilingPlan(
  input: unknown,
  options: ValidateFilingPlanOptions = {}
): Result<FilingPlan> {
  if (typeof input !== "object" || input === null) {
    return err(new TaxBuddyError("SCHEMA_VALIDATION_FAILED", "FilingPlan 必须是对象"));
  }
  const raw = input as Record<string, unknown>;
  if ("schemaVersion" in raw && raw.schemaVersion !== SUPPORTED_FILING_PLAN_SCHEMA_VERSION) {
    return err(
      new TaxBuddyError(
        "UNSUPPORTED_SCHEMA_VERSION",
        `不支持的 FilingPlan 版本：${String(raw.schemaVersion)}`
      )
    );
  }

  const parsed = FilingPlanSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return err(
      new TaxBuddyError(
        "SCHEMA_VALIDATION_FAILED",
        `FilingPlan 校验失败：${firstIssue?.path.join(".") ?? "root"} ${firstIssue?.message ?? ""}`.trim()
      )
    );
  }

  const plan = parsed.data;
  const effectiveEnv = options.targetEnvironment ?? plan.environment;

  if (effectiveEnv === "live") {
    if (plan.environment === "demo" || plan.ruleReviewStatus !== "reviewed_for_execution") {
      return err(
        new TaxBuddyError(
          "UNREVIEWED_LIVE_RULE",
          "模拟或未经专业审核的规则计划禁止在正式环境中执行"
        )
      );
    }
  }

  const taskIds = new Set<string>();
  for (const task of plan.tasks) {
    if (taskIds.has(task.id)) {
      return err(new TaxBuddyError("SCHEMA_VALIDATION_FAILED", `重复的任务 ID：${task.id}`));
    }
    taskIds.add(task.id);
  }

  for (const task of plan.tasks) {
    for (const depId of task.dependencies) {
      if (!taskIds.has(depId)) {
        return err(
          new TaxBuddyError(
            "SCHEMA_VALIDATION_FAILED",
            `任务 ${task.id} 引用了不存在的前置任务 ${depId}`
          )
        );
      }
    }

    const fieldIds = new Set(task.fields.map((field) => field.fieldId));
    for (const action of task.actions) {
      if (action.taskId !== task.id) {
        return err(
          new TaxBuddyError(
            "SCHEMA_VALIDATION_FAILED",
            `动作 ${action.intentId} 的 taskId 与所属任务 ${task.id} 不一致`
          )
        );
      }
      for (const fieldId of action.fieldIds) {
        if (!fieldIds.has(fieldId)) {
          return err(
            new TaxBuddyError(
              "SCHEMA_VALIDATION_FAILED",
              `动作 ${action.intentId} 引用了未定义字段 ${fieldId}`
            )
          );
        }
      }
    }

    if (task.status === "blocked" && task.actions.length > 0) {
      return err(
        new TaxBuddyError("SCHEMA_VALIDATION_FAILED", `阻塞任务 ${task.id} 不得包含可执行动作`)
      );
    }
  }

  const cycleNode = detectDependencyCycle(plan.tasks);
  if (cycleNode) {
    return err(
      new TaxBuddyError("SCHEMA_VALIDATION_FAILED", `FilingPlan 存在任务循环依赖：${cycleNode}`)
    );
  }

  if (plan.status === "ready" && plan.blockingReasons.length > 0) {
    return err(
      new TaxBuddyError(
        "SCHEMA_VALIDATION_FAILED",
        "存在全局阻塞原因的 FilingPlan 状态不得标记为 ready"
      )
    );
  }

  const hasReadyOrConfirmableTask = plan.tasks.some(
    (task) => task.status === "ready" || task.status === "needs_confirmation"
  );
  if (plan.status === "ready" && plan.tasks.length > 0 && !hasReadyOrConfirmableTask) {
    return err(
      new TaxBuddyError(
        "SCHEMA_VALIDATION_FAILED",
        "所有任务均被阻塞时，FilingPlan 状态必须为 blocked"
      )
    );
  }

  return ok(plan);
}
