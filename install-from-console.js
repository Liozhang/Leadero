/**
 * 在 Zotero Browser Console (Ctrl+Shift+J) 中运行此脚本
 * 来安装 zotero-claw 开发版插件
 */

(async function installDevAddon() {
  try {
    console.log("=== zotero-claw 开发模式安装 ===\n");

    // 插件构建目录路径
    const addonPath = "D:/github_code/zotero-claw/.scaffold/build/addon";

    // 创建文件对象
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(addonPath);

    if (!file.exists()) {
      console.error("错误: 构建目录不存在:", addonPath);
      console.log("请先运行: npm run build");
      return;
    }

    console.log("找到插件目录:", file.path);

    // 检查必需文件
    const bootstrap = file.clone();
    bootstrap.append("bootstrap.js");
    const manifest = file.clone();
    manifest.append("manifest.json");

    if (!bootstrap.exists() || !manifest.exists()) {
      console.error("错误: 缺少必需文件 (bootstrap.js 或 manifest.json)");
      return;
    }

    console.log("✓ 所有必需文件存在\n");

    // 使用临时加载方式安装插件
    console.log("正在安装临时扩展...");

    const addon = await AddonManager.installTemporaryAddon(file);

    console.log("\n✓ 安装成功!");
    console.log("  ID:", addon.id);
    console.log("  名称:", addon.name);
    console.log("  版本:", addon.version);
    console.log("  是否启用:", addon.isActive);

    console.log("\n=== 安装完成 ===");
    console.log("\n提示:");
    console.log("  - 插件会在 Zotero 重启后自动加载");
    console.log("  - 修改代码后运行 npm run build");
    console.log("  - 然后在 Zotero 中: Tools → Developer → Restart");

  } catch (error) {
    console.error("安装失败:", error);
    console.error("\n详细信息:", error.message);
    console.error("\n可能的原因:");
    console.error("  1. 构建目录路径不正确");
    console.error("  2. 插件文件有错误");
    console.error("  3. Zotero 版本不兼容");
  }
})();
