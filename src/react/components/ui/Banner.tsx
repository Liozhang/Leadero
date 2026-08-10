/**
 * Banner.tsx — re-export 自 ui/alert（统一通知横幅）。
 *
 * 由原独立实现迁移到 ui/alert.tsx（合并 Banner + ErrorBanner），
 * 对外 API 完全不变，消费端零改动。
 *
 * @module react/components/ui/Banner
 */

export { Banner, type BannerTone } from "./alert";
export { Banner as default } from "./alert";
