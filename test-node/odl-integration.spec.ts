import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";

const JAR_PATH = "D:/github_code/leadero/src/core/pdf/lib/opendataloader-pdf-cli.jar";
const SAMPLE_PDF = "C:/Users/ZHHlo/Zotero/storage/496PI5IL/Tanimoto et al. - 2019 - Non-human MHC genotyping methods using next generation sequencing.pdf";
const JAVA_EXE = "D:/IGV_2.17.3/jdk-17/bin/java.exe";

function runOdl(args: string[]): { stdout: string; stderr: string; exitCode: number } {
  const allArgs = [
    "-Djava.awt.headless=true",
    "-Dapple.awt.UIElement=true",
    "-jar",
    JAR_PATH,
    ...args,
  ];

  const result = spawnSync(JAVA_EXE, allArgs, {
    encoding: "utf-8",
    timeout: 120_000,
    stdio: ["pipe", "pipe", "pipe"],
  });

  return {
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    exitCode: result.status ?? -1,
  };
}

function hasJar(): boolean {
  try { return existsSync(JAR_PATH); } catch { return false; }
}
function hasSample(): boolean {
  try { return existsSync(SAMPLE_PDF); } catch { return false; }
}

describe.skipIf(!hasJar() || !hasSample())(
  "OpenDataLoader PDF CLI integration",
  () => {
    beforeAll(() => {
      expect(existsSync(JAR_PATH), `JAR not found at ${JAR_PATH}`).toBe(true);
      expect(existsSync(SAMPLE_PDF), `Sample PDF not found at ${SAMPLE_PDF}`).toBe(true);
    });

  it("should produce markdown with default table method", () => {
    const tmpDir = join(__dirname, "fixtures", "odl-default");
    mkdirSync(tmpDir, { recursive: true });

    const args = [
      "--format", "markdown",
      "--image-output", "embedded",
      "--output-dir", tmpDir,
      "--reading-order", "xycut",
      "--table-method", "default",
      SAMPLE_PDF,
    ];

    const result = runOdl(args);
    expect(result.exitCode).toBe(0);

    const baseName = "Tanimoto et al. - 2019 - Non-human MHC genotyping methods using next generation sequencing";
    const mdPath = join(tmpDir, `${baseName}.md`);
    expect(existsSync(mdPath)).toBe(true);

    const md = readFileSync(mdPath, "utf-8");
    expect(md.length).toBeGreaterThan(1000);
    expect(md).toContain("##");
    expect(md).toContain("MHC");
  }, 120_000);

  it("should produce markdown with cluster table method", () => {
    const tmpDir = join(__dirname, "fixtures", "odl-cluster");
    mkdirSync(tmpDir, { recursive: true });

    const args = [
      "--format", "markdown",
      "--image-output", "embedded",
      "--output-dir", tmpDir,
      "--reading-order", "xycut",
      "--table-method", "cluster",
      SAMPLE_PDF,
    ];

    const result = runOdl(args);
    expect(result.exitCode).toBe(0);

    const baseName = "Tanimoto et al. - 2019 - Non-human MHC genotyping methods using next generation sequencing";
    const mdPath = join(tmpDir, `${baseName}.md`);
    expect(existsSync(mdPath)).toBe(true);

    const md = readFileSync(mdPath, "utf-8");
    expect(md.length).toBeGreaterThan(1000);
  }, 120_000);

  it("should handle page range", () => {
    const tmpDir = join(__dirname, "fixtures", "odl-pages");
    mkdirSync(tmpDir, { recursive: true });

    const args = [
      "--format", "markdown",
      "--image-output", "embedded",
      "--output-dir", tmpDir,
      "--reading-order", "xycut",
      "--table-method", "default",
      "--pages", "1-3",
      SAMPLE_PDF,
    ];

    const result = runOdl(args);
    expect(result.exitCode).toBe(0);

    const baseName = "Tanimoto et al. - 2019 - Non-human MHC genotyping methods using next generation sequencing";
    const mdPath = join(tmpDir, `${baseName}.md`);
    expect(existsSync(mdPath)).toBe(true);

    const md = readFileSync(mdPath, "utf-8");
    expect(md.length).toBeGreaterThan(100);
    expect(md).toContain("MHC");
  }, 120_000);

  it("should fail gracefully on non-existent PDF", () => {
    const tmpDir = join(__dirname, "fixtures", "odl-fail");
    mkdirSync(tmpDir, { recursive: true });

    const args = [
      "--format", "markdown",
      "--image-output", "embedded",
      "--output-dir", tmpDir,
      "--reading-order", "xycut",
      "--table-method", "default",
      "C:/nonexistent.pdf",
    ];

    const result = runOdl(args);
    expect(result.exitCode).not.toBe(0);
  }, 30_000);
});
