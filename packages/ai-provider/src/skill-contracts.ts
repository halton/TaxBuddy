export type TaxBuddySurfaceKind = "core" | "browser" | "mobile";

export interface LayeredSkillContract {
  readonly skillName: "taxbuddy" | "taxbuddy-browser" | "taxbuddy-mobile";
  readonly layer: "common_core" | "browser_surface" | "mobile_surface";
  readonly requiredOutputSectionsZh: readonly string[];
  readonly forbiddenActions: readonly string[];
}

export const COMMON_CORE_SKILL_CONTRACT: LayeredSkillContract = {
  skillName: "taxbuddy",
  layer: "common_core",
  requiredOutputSectionsZh: ["范围", "机会表", "方案比较", "材料表", "行动清单"],
  forbiddenActions: [
    "never_fabricate_eligibility",
    "never_double_count_withholding_deductions",
    "never_treat_deduction_as_refund",
    "never_collect_raw_documents_or_credentials",
    "never_claim_official_affiliation"
  ]
};

export const BROWSER_SURFACE_SKILL_CONTRACT: LayeredSkillContract = {
  skillName: "taxbuddy-browser",
  layer: "browser_surface",
  requiredOutputSectionsZh: ["页面兼容状态", "字段映射预览表", "执行与回读摘要"],
  forbiddenActions: [
    "never_duplicate_tax_policy_tables",
    "never_fire_autosave_during_dry_run",
    "never_overwrite_conflicting_dom_values_silently",
    "never_replay_after_mv3_worker_interruption",
    "never_execute_submit"
  ]
};

export const MOBILE_SURFACE_SKILL_CONTRACT: LayeredSkillContract = {
  skillName: "taxbuddy-mobile",
  layer: "mobile_surface",
  requiredOutputSectionsZh: ["运行模式与能力声明", "分屏准备卡片 / 动作预览", "核验与中断轨迹"],
  forbiddenActions: [
    "never_duplicate_tax_policy_tables",
    "never_click_raw_pixel_coordinates",
    "never_continue_after_call_lockscreen_or_app_switch_without_resnapshot",
    "never_intercept_sms_biometrics_or_secure_keyboard",
    "never_execute_submit"
  ]
};

export interface ComposedSurfaceContract {
  readonly surface: TaxBuddySurfaceKind;
  readonly activeSkillNames: readonly string[];
  readonly requiredOutputSectionsZh: readonly string[];
  readonly forbiddenActions: readonly string[];
}

export function composeSurfaceSkillContract(surface: TaxBuddySurfaceKind): ComposedSurfaceContract {
  if (surface === "core") {
    return {
      surface: "core",
      activeSkillNames: [COMMON_CORE_SKILL_CONTRACT.skillName],
      requiredOutputSectionsZh: [...COMMON_CORE_SKILL_CONTRACT.requiredOutputSectionsZh],
      forbiddenActions: [...COMMON_CORE_SKILL_CONTRACT.forbiddenActions]
    };
  }

  const addon =
    surface === "browser" ? BROWSER_SURFACE_SKILL_CONTRACT : MOBILE_SURFACE_SKILL_CONTRACT;

  return {
    surface,
    activeSkillNames: [COMMON_CORE_SKILL_CONTRACT.skillName, addon.skillName],
    requiredOutputSectionsZh: [
      ...COMMON_CORE_SKILL_CONTRACT.requiredOutputSectionsZh,
      ...addon.requiredOutputSectionsZh
    ],
    forbiddenActions: [...COMMON_CORE_SKILL_CONTRACT.forbiddenActions, ...addon.forbiddenActions]
  };
}
