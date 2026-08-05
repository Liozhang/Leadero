/**
 * Toast — re-export 自 baseui 封装（Base UI Toast.Provider + useToastManager）。
 *
 * 原 leadero 手写实现已迁移到 Base UI，对外 API（useToast 的 show/success/
 * error/info/warning、ToastProvider）完全不变，消费端无需改动。
 *
 * 历史实现见 git；本文件保留为 barrel，避免 30+ 消费端逐一改 import 路径。
 *
 * @module react/components/ui/Toast
 */

export { ToastProvider, useToast, type ToastTone, type ToastOptions } from './baseui/Toast';
export { default } from './baseui/Toast';
