import {
  AutomationPlanSchema,
  ExecutionEvidenceSchema,
  UISnapshotSchema,
  UserConfirmationSchema
} from "@taxbuddy/automation-contracts";
import { FilingPlanSchema } from "@taxbuddy/filing-plan";
import { ActivityEventSchema } from "@taxbuddy/privacy";
import { z } from "zod";

export const ALLOWED_EXTENSION_DEMO_ORIGINS = ["http://127.0.0.1:4173"] as const;

export const ContentScriptRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("CONTENT_INSPECT_DEMO_FORM"),
    allowedOrigins: z.array(z.string()).min(1)
  }),
  z.object({
    type: z.literal("CONTENT_WRITE_DEMO_FIELDS"),
    allowedOrigins: z.array(z.string()).min(1),
    expectedFingerprint: z.string().min(1),
    valuesByDomKey: z.record(z.string(), z.string())
  })
]);
export type ContentScriptRequest = z.infer<typeof ContentScriptRequestSchema>;

export const ContentScriptResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    snapshot: UISnapshotSchema.optional(),
    writtenDomKeys: z.array(z.string()).optional(),
    verifiedReadback: z.boolean().optional()
  }),
  z.object({
    ok: z.literal(false),
    errorCode: z.string(),
    messageZh: z.string()
  })
]);
export type ContentScriptResponse = z.infer<typeof ContentScriptResponseSchema>;

export const BackgroundRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("BG_DRY_RUN_PREVIEW"),
    tabId: z.number().int().positive(),
    readConsentGranted: z.boolean(),
    plan: FilingPlanSchema,
    resolvedValuesByFieldId: z.record(z.string(), z.string())
  }),
  z.object({
    type: z.literal("BG_CONFIRM_AND_EXECUTE"),
    tabId: z.number().int().positive(),
    automationPlan: AutomationPlanSchema,
    confirmation: UserConfirmationSchema,
    resolvedValuesByFieldId: z.record(z.string(), z.string())
  }),
  z.object({
    type: z.literal("BG_GET_ACTIVITY_LOGS")
  }),
  z.object({
    type: z.literal("BG_RESET_ALL_DATA")
  })
]);
export type BackgroundRequest = z.infer<typeof BackgroundRequestSchema>;

export const BackgroundResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    automationPlan: AutomationPlanSchema.optional(),
    evidence: ExecutionEvidenceSchema.optional(),
    activityLogs: z.array(ActivityEventSchema).optional(),
    interruptedRecoveryNoticeZh: z.string().optional(),
    messageZh: z.string().optional()
  }),
  z.object({
    ok: z.literal(false),
    errorCode: z.string(),
    messageZh: z.string()
  })
]);
export type BackgroundResponse = z.infer<typeof BackgroundResponseSchema>;
