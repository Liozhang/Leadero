/**
 * 独立测试：本地 ONNX embedding 效果 + 速度评估
 *
 * 运行：node test-local-embedding.mjs
 *
 * 首次运行会自动下载模型到 .cache/ 目录（约 22MB）
 */

import { pipeline, env } from "@xenova/transformers";

// ── 配置 ──────────────────────────────────────────────
const MODEL = "Xenova/all-MiniLM-L6-v2";
env.cacheDir = new URL(".cache/", import.meta.url).pathname;
env.allowLocalModels = true;
env.allowRemoteModels = false;

// ── 测试文本 ──────────────────────────────────────────
const TEXTS = [
  "Artificial intelligence is transforming scientific research.",
  "Machine learning models can identify patterns in large datasets.",
  "Deep learning enables neural networks to learn hierarchical representations.",
  "The transformer architecture revolutionized natural language processing.",
  "Zotero is an open-source reference management software.",
  "Vector databases enable efficient similarity search at scale.",
  "Quantization reduces model size with minimal accuracy loss.",
  "ONNX Runtime provides optimized inference across platforms.",
  "人工智能正在改变科学研究的方式。",
  "机器学习模型可以从大数据集中识别模式。",
];

// ── 余弦相似度 ────────────────────────────────────────
function cosineSimilarity(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// ── 主流程 ────────────────────────────────────────────
async function main() {
  console.log(`\n📦 模型: ${MODEL}`);
  console.log(`📂 缓存目录: ${env.cacheDir}\n`);

  // Step 1: 加载 pipeline
  console.log("⏳ 加载模型...");
  const t0 = performance.now();
  const extractor = await pipeline("feature-extraction", MODEL, {
    device: "cpu",
    pooling: "mean",
    normalize: true,
  });
  console.log(`✅ 模型加载完成 (${(performance.now() - t0).toFixed(0)}ms)\n`);

  // Step 2: 生成 embeddings
  console.log(`🔢 生成 ${TEXTS.length} 个 embedding...`);
  const t1 = performance.now();
  const embeddings = [];
  for (const text of TEXTS) {
    const output = await extractor(text);
    embeddings.push(Array.from(output.data));
  }
  const elapsed = performance.now() - t1;
  console.log(`✅ 完成 (总耗时 ${elapsed.toFixed(0)}ms, 平均 ${(elapsed / TEXTS.length).toFixed(0)}ms/条)\n`);

  // Step 3: 展示维度
  console.log(`📐 向量维度: ${embeddings[0]?.length ?? "?"}\n`);

  // Step 4: 相似度矩阵（前 5 条英文）
  console.log("─── 英文句子相似度矩阵 ───");
  const header = TEXTS.slice(0, 5).map((_, i) => `[${i}]`).join("      ");
  console.log("          " + header);
  for (let i = 0; i < 5; i++) {
    const row = [];
    for (let j = 0; j < 5; j++) {
      const sim = cosineSimilarity(embeddings[i], embeddings[j]);
      row.push(i === j ? " 1.00" : sim.toFixed(2));
    }
    console.log(`[${i}]       ${row.join("  ")}  ${TEXTS[i].slice(0, 40)}`);
  }

  // Step 5: 跨语言对比
  console.log("\n─── 中英对比（预期较低） ───");
  for (let i = 0; i < 2; i++) {
    const sim = cosineSimilarity(embeddings[i], embeddings[8 + i]);
    console.log(`  "${TEXTS[i].slice(0, 30)}"`);
    console.log(`  vs "${TEXTS[8 + i].slice(0, 30)}"`);
    console.log(`  → 相似度: ${sim.toFixed(4)}\n`);
  }

  // Step 6: 速度基准
  console.log("─── 速度基准 ───");
  const benchCount = 20;
  const benchT0 = performance.now();
  for (let i = 0; i < benchCount; i++) {
    await extractor(TEXTS[0]);
  }
  const benchElapsed = performance.now() - benchT0;
  console.log(`  ${benchCount} 次推理: ${benchElapsed.toFixed(0)}ms`);
  console.log(`  平均: ${(benchElapsed / benchCount).toFixed(0)}ms/条`);
  console.log(`  吞吐: ${(benchCount / (benchElapsed / 1000)).toFixed(1)} 条/秒`);
}

main().catch((e) => {
  console.error("❌ 失败:", e.message);
  if (e.message.includes("Cannot find module")) {
    console.error("\n💡 提示: 运行 `npm install @xenova/transformers` 安装依赖");
  }
  process.exit(1);
});
