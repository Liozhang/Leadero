/**
 * 内置 profile 聚合注册。
 *
 * servicesInit 调 registerBuiltinProfiles() 一次。新领域（商业/法律/工程）
 * 只需新增 profile 文件并在此注册，不改判决器核心。
 */

import { registerProfile } from "../registry";
import type { JudgeProfile } from "../types";
import { academicProfile } from "./academic";
import { genericProfile } from "./generic";

let registered = false;

/** 注册全部内置 profile。幂等。 */
export function registerBuiltinProfiles(): void {
  if (registered) return;
  registerProfile(genericProfile);
  registerProfile(academicProfile);
  registered = true;
}

export const builtinProfiles: JudgeProfile[] = [genericProfile, academicProfile];

export { academicProfile, genericProfile };
