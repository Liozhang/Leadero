/**
 * Settings 子组件共享的图标 re-export。
 *
 * 单独建一个文件，原因：
 *  1. 让子组件相对路径短（'./icons' 而非 '../../../utils/icons'）
 *  2. 提供 Star 图标 fallback（utils/icons 当前没有）
 */
import React from "react";

export {
  CopyIconSvg,
  CheckIconSvg,
  EyeIconSvg,
  EyeOffIconSvg,
  ChevronDownIconSvg,
  ChevronUpIconSvg,
  ChevronRightIconSvg,
  TrashIconSvg,
  ArrowLeftIconSvg,
  ShieldIconSvg,
  BotIconSvg,
} from "../../../utils/icons";

// Aliases（保持 ApiKeyInput.tsx 里现有的命名）
export {
  EyeIconSvg as EyeIconSvgIfPresent,
  EyeOffIconSvg as EyeOffIconSvgIfPresent,
} from "../../../utils/icons";

/** Star 图标（utils/icons 当前没有，内置实现）。用于标记"默认模型"。 */
const SvgStar: React.FC<React.SVGProps<SVGSVGElement> & { size?: number }> = ({
  size = 16,
  ...p
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    {...p}
  >
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

export const StarIconSvgIfPresent = SvgStar;
