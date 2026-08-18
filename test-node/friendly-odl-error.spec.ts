/**
 * friendly-odl-error.spec — Unit tests for friendlyOdlError + isJavaMissingError.
 *
 * Covers:
 *   - friendlyOdlError: Java, jar, network, unconfigured, no-text, XPCOM
 *     nsIFile/nsIError, long-message truncation, passthrough short messages.
 *   - isJavaMissingError: positive and negative cases including casing and
 *     the "java runtime not found" variant.
 *
 * Run: npm run test:unit -- friendly-odl-error
 */

import { describe, it, expect } from "vitest";
import { friendlyOdlError, isJavaMissingError } from "../src/core/pdf/splitview/splitViewFactory";

describe("friendlyOdlError", () => {
  it("maps Java/JVM errors to a download hint", () => {
    expect(friendlyOdlError("java is not recognized")).toContain("adoptium.net");
    expect(friendlyOdlError("JVM not found")).toContain("adoptium.net");
    expect(friendlyOdlError("需要安装 java 才能继续")).toContain("adoptium.net");
  });

  it("maps missing-jar errors to a reinstall hint", () => {
    expect(friendlyOdlError("opendataloader-pdf-cli.jar not found")).toBe(
      "OpenDataLoader 解析组件缺失（jar 文件未找到）。请重新安装插件。",
    );
  });

  it("maps network/timeout errors to a connectivity hint", () => {
    const out = friendlyOdlError("network timeout after 30s");
    expect(out).toContain("网络错误");
    expect(out).toContain("network timeout after 30s");
  });

  it("maps unconfigured translation model", () => {
    expect(friendlyOdlError("翻译未配置")).toBe(
      "未配置翻译模型。请在 Leadero 设置 → AI 模型 中为「翻译」功能选择一个模型。",
    );
  });

  it("maps empty-parse errors with a scan-pdf hint", () => {
    const out = friendlyOdlError("解析未返回任何文本");
    expect(out).toContain("扫描件或纯图片");
  });

  it("maps XPCOM nsIFile / nsIError failures to a path hint", () => {
    const raw =
      "Component returned failure code: 0x80520048 (NS_ERROR_FILE_UNRECOGNIZED_PATH) [nsIFile.initWithPath]";
    expect(friendlyOdlError(raw)).toBe(
      "文件路径错误：PDF 或 Java 路径无效。请检查 Zotero 数据目录权限，或尝试重启 Zotero。",
    );
    // Lower-cased XPCOM error codes should also match.
    expect(friendlyOdlError("ns_error_file_bad_path [nsifile.initwithpath]")).toBe(
      "文件路径错误：PDF 或 Java 路径无效。请检查 Zotero 数据目录权限，或尝试重启 Zotero。",
    );
  });

  it("truncates messages longer than 200 chars", () => {
    const longMsg = "x".repeat(250);
    const out = friendlyOdlError(longMsg);
    expect(out.length).toBe(201); // 200 chars + "…" (1 Unicode char)
    expect(out.endsWith("…")).toBe(true);
  });

  it("passes through short unrecognized messages unchanged", () => {
    expect(friendlyOdlError("something weird")).toBe("something weird");
  });
});

describe("isJavaMissingError", () => {
  it("detects Java-related errors", () => {
    expect(isJavaMissingError("java is not recognized")).toBe(true);
    expect(isJavaMissingError("JVM not found")).toBe(true);
    expect(isJavaMissingError("需要安装 java")).toBe(true);
    expect(isJavaMissingError("java runtime not found")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isJavaMissingError("JAVA IS NOT RECOGNIZED")).toBe(true);
    expect(isJavaMissingError("Java Runtime Not Found")).toBe(true);
  });

  it("returns false for non-Java errors", () => {
    expect(isJavaMissingError("network timeout")).toBe(false);
    expect(isJavaMissingError("jar file missing")).toBe(false);
    expect(isJavaMissingError("")).toBe(false);
  });
});
