/**
 * DictionaryManager — Segmentation dictionary management.
 *
 * Manages downloadable, built-in, and user-imported dictionaries
 * for Chinese/English text segmentation (FMM).
 *
 * Features:
 *   - Built-in academic dictionaries (always available)
 *   - Downloadable THUOCL domain dictionaries (GitHub)
 *   - Downloadable LLM tokenizer vocabularies (HuggingFace + ModelScope)
 *   - User file import with auto-format detection
 *   - Lazy loading: dictionaries loaded from disk only on first use
 *   - Dual-source download: ModelScope (China) → HuggingFace (fallback)
 */

import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";

// ==================== Types ====================

interface DictionaryMeta {
  id: string;
  name: string;
  nameEn: string;
  description?: string;
  lang: "zh" | "en" | "mixed";
  source: "builtin" | "downloadable" | "imported";
  license: string;
  url?: string;
  fallbackUrl?: string;
  format: "tab" | "space" | "newline" | "auto" | "tokenizer-json";
  estimatedSize?: string;
  estimatedWords?: number;
}

interface ImportedDictMeta {
  id: string;
  name: string;
  fileName: string;
  lang: "zh" | "en" | "mixed";
}

interface DictionaryPrefs {
  enabled: string[];
  customWords: string[];
  imported: ImportedDictMeta[];
}

// ==================== Built-in Dictionaries ====================

/** Chinese academic terms (~300) — moved from ResearchGraphTracker */
const BUILTIN_CN_WORDS: ReadonlySet<string> = new Set([
  // AI / Machine Learning
  "自然语言处理", "卷积神经网络", "循环神经网络",
  "图神经网络", "生成对抗网络", "深度强化学习",
  "迁移学习", "联邦学习", "强化学习",
  "半监督学习", "无监督学习", "有监督学习",
  "自监督学习", "对比学习", "多模态学习",
  "持续学习", "主动学习", "元学习",
  "机器学习", "深度学习",
  // NLP
  "预训练模型", "语言模型", "词嵌入",
  "语义理解", "文本生成", "文本分类",
  "命名实体识别", "情感分析", "机器翻译",
  "知识图谱", "问答系统", "对话系统",
  "信息抽取", "关系抽取", "事件抽取",
  "指代消解", "文本摘要", "文本聚类",
  "大语言模型", "提示工程",
  // Computer Vision
  "计算机视觉", "目标检测", "图像分割",
  "图像分类", "图像生成", "图像识别",
  "语义分割", "实例分割", "目标跟踪",
  "人脸识别", "人脸检测", "光学字符识别",
  "三维重建", "点云处理", "视觉定位",
  "视觉问答", "视频理解",
  // Neural Architecture / Training
  "注意力机制", "自注意力", "多头注意力",
  "位置编码", "残差连接", "批归一化",
  "梯度下降", "反向传播", "权重衰减",
  "学习率", "损失函数", "激活函数",
  "优化器", "正则化", "过拟合", "欠拟合",
  "微调", "预训练", "蒸馏",
  // Transformer / Architecture
  "Transformer", "编码器", "解码器",
  "编码器解码器", "自回归",
  // Models
  "扩散模型", "变分自编码器",
  "图卷积网络", "图注意力网络",
  "残差网络", "递归神经网络",
  // General CS
  "分布式系统", "并行计算", "云计算",
  "边缘计算", "量子计算", "物联网",
  "区块链", "数据挖掘", "数据可视化",
  "推荐系统", "搜索引擎", "信息检索",
  "网络安全", "隐私保护", "差分隐私",
  "数字孪生", "协同过滤", "知识蒸馏",
  // Statistics
  "回归分析", "聚类分析", "主成分分析",
  "因子分析", "贝叶斯网络", "马尔可夫链",
  "蒙特卡洛", "时间序列", "因果推断",
  "统计检验", "方差分析", "协方差",
  "假设检验", "显著性", "置信区间",
  // Research / Academic
  "文献综述", "元分析", "实证研究",
  "定量分析", "定性分析", "混合方法",
  "案例研究", "实验设计", "对照组",
  "跨学科", "多学科", "跨领域",
  // Domain science
  "生物信息学", "基因组学", "蛋白质结构",
  "药物发现", "临床研究", "流行病学",
  "气候模型", "遥感影像", "地理信息系统",
  "材料科学", "纳米材料", "新能源",
  // Common compound words
  "神经网络", "算法", "模型", "框架", "架构",
  "数据集", "基准", "指标", "精度",
  "鲁棒性", "可扩展性", "泛化能力",
  "计算复杂度", "时间复杂度", "空间复杂度",
  "收敛性", "稳定性", "有效性",
  "嵌入", "表征", "向量", "矩阵",
  "特征提取", "特征工程", "特征融合",
  "端到端", "多任务", "多标签",
  "少样本", "零样本", "长尾",
  "开源", "闭源", "基准测试",
  "人类反馈", "奖励模型",
  "上下文学习", "思维链", "思维树",
  "代理", "智能体",
  "参数高效", "指令微调",
  "检索增强", "幻觉",
  "多轮对话", "单轮对话",
  "安全对齐", "价值观对齐",
  "代码生成", "代码审查",
  "跨语言", "多语言", "低资源",
]);

/** English academic compound terms (~120) */
const BUILTIN_EN_WORDS: ReadonlySet<string> = new Set([
  "deep learning", "machine learning", "neural network",
  "computer vision", "natural language", "reinforcement learning",
  "transfer learning", "graph neural", "convolutional neural",
  "recurrent neural", "generative adversarial", "attention mechanism",
  "transformer model", "language model", "word embedding",
  "knowledge graph", "object detection", "image segmentation",
  "semantic segmentation", "named entity", "sentiment analysis",
  "text classification", "question answering", "information extraction",
  "relation extraction", "event extraction", "abstractive summarization",
  "document summarization", "contrastive learning", "self-supervised",
  "semi-supervised", "unsupervised learning", "supervised learning",
  "federated learning", "meta learning", "active learning",
  "continual learning", "multi-modal", "multi-task",
  "few-shot", "zero-shot", "large language", "vision transformer",
  "diffusion model", "variational autoencoder", "autoencoder",
  "random forest", "decision tree", "gradient boosting",
  "support vector", "linear regression", "logistic regression",
  "bayesian network", "markov chain", "monte carlo",
  "time series", "causal inference", "anomaly detection",
  "feature extraction", "feature engineering", "dimensionality reduction",
  "principal component", "clustering algorithm", "data mining",
  "recommendation system", "information retrieval", "search engine",
  "distributed system", "edge computing", "cloud computing",
  "blockchain technology", "internet of things", "digital twin",
  "quantum computing", "cybersecurity", "privacy preserving",
  "differential privacy", "federated analysis",
  "systematic review", "meta analysis", "empirical study",
  "case study", "experimental design", "cross-sectional",
  "longitudinal study", "randomized controlled", "clinical trial",
  "statistical significance", "confidence interval", "effect size",
  "regression analysis", "factor analysis", "correlation analysis",
  "bioinformatics", "genome analysis", "protein structure",
  "drug discovery", "clinical research", "epidemiology",
  "climate modeling", "remote sensing", "geographic information",
  "materials science", "nanomaterial", "renewable energy",
  "prompt engineering", "chain of thought", "in-context learning",
  "retrieval augmented", "instruction tuning", "parameter efficient",
  "state of the art", "adversarial attack", "model compression",
  "knowledge distillation", "model pruning", "neural architecture",
  "hyperparameter optimization", "learning rate scheduling",
  "batch normalization", "layer normalization", "weight decay",
  "dropout regularization", "data augmentation", "label smoothing",
  "cross entropy", "focal loss", "contrastive loss",
  "triplet loss", "alignment loss",
  "benchmark dataset", "baseline model",
  "ablation study", "reproducibility", "generalization ability",
  "robustness analysis", "computational efficiency", "inference speed",
  "training efficiency", "memory footprint", "parameter count",
  "floating point", "quantization", "model serving",
  "api endpoint", "rest api", "microservice",
]);

// ==================== Dictionary Catalog ====================

const DICT_CATALOG: DictionaryMeta[] = [
  // --- Built-in ---
  {
    id: "builtin-academic-cn", name: "内置中文学术词典", nameEn: "Built-in Chinese Academic",
    lang: "zh", source: "builtin", license: "Built-in",
    format: "newline", estimatedWords: BUILTIN_CN_WORDS.size,
  },
  {
    id: "builtin-academic-en", name: "内置英文学术复合词", nameEn: "Built-in English Academic Compounds",
    lang: "en", source: "builtin", license: "Built-in",
    format: "newline", estimatedWords: BUILTIN_EN_WORDS.size,
  },

  // --- THUOCL (GitHub, MIT) ---
  {
    id: "thuocl-it", name: "THUOCL 信息技术", nameEn: "THUOCL IT",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/IT.txt",
    format: "tab", estimatedSize: "~1.5 MB", estimatedWords: 8000,
  },
  {
    id: "thuocl-medicine", name: "THUOCL 医学", nameEn: "THUOCL Medicine",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/medicine.txt",
    format: "tab", estimatedSize: "~1.5 MB", estimatedWords: 8000,
  },
  {
    id: "thuocl-chemistry", name: "THUOCL 化学", nameEn: "THUOCL Chemistry",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/chemistry.txt",
    format: "tab", estimatedSize: "~0.8 MB", estimatedWords: 4000,
  },
  {
    id: "thuocl-law", name: "THUOCL 法律", nameEn: "THUOCL Law",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/law.txt",
    format: "tab", estimatedSize: "~0.5 MB", estimatedWords: 3000,
  },
  {
    id: "thuocl-education", name: "THUOCL 教育", nameEn: "THUOCL Education",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/education.txt",
    format: "tab", estimatedSize: "~0.3 MB", estimatedWords: 2000,
  },
  {
    id: "thuocl-finance", name: "THUOCL 金融保险", nameEn: "THUOCL Finance",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/insurance.txt",
    format: "tab", estimatedSize: "~0.8 MB", estimatedWords: 4000,
  },
  {
    id: "thuocl-food", name: "THUOCL 食品", nameEn: "THUOCL Food",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/food.txt",
    format: "tab", estimatedSize: "~0.4 MB", estimatedWords: 2000,
  },
  {
    id: "thuocl-animal", name: "THUOCL 动物", nameEn: "THUOCL Animal",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/animal.txt",
    format: "tab", estimatedSize: "~0.3 MB", estimatedWords: 1500,
  },
  {
    id: "thuocl-car", name: "THUOCL 汽车", nameEn: "THUOCL Car",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/thunlp/THUOCL/master/data/car.txt",
    format: "tab", estimatedSize: "~0.4 MB", estimatedWords: 2000,
  },

  // --- jieba (GitHub, MIT) ---
  {
    id: "jieba", name: "jieba 通用中文词典", nameEn: "jieba General Chinese",
    lang: "zh", source: "downloadable", license: "MIT",
    url: "https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt",
    format: "space", estimatedSize: "~26 MB", estimatedWords: 88000,
  },

  // --- LLM Tokenizer Vocabularies (HuggingFace + ModelScope dual-source) ---
  {
    id: "tokenizer-qwen25", name: "Qwen2.5 词汇表", nameEn: "Qwen2.5 Tokenizer",
    lang: "mixed", source: "downloadable", license: "Apache 2.0",
    url: "https://modelscope.cn/models/Qwen/Qwen2.5-7B-Instruct/resolve/main/tokenizer.json",
    fallbackUrl: "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct/resolve/main/tokenizer.json",
    format: "tokenizer-json", estimatedSize: "~15 MB", estimatedWords: 50000,
  },
  {
    id: "tokenizer-glm4", name: "GLM-4 词汇表", nameEn: "GLM-4 Tokenizer",
    lang: "mixed", source: "downloadable", license: "Apache 2.0",
    url: "https://modelscope.cn/models/THUDM/glm-4-9b-chat/resolve/main/tokenizer.json",
    fallbackUrl: "https://huggingface.co/THUDM/glm-4-9b-chat/resolve/main/tokenizer.json",
    format: "tokenizer-json", estimatedSize: "~10 MB", estimatedWords: 35000,
  },
  {
    id: "tokenizer-llama3", name: "LLaMA 3 词汇表", nameEn: "LLaMA 3 Tokenizer",
    lang: "mixed", source: "downloadable", license: "Llama 3 License",
    url: "https://huggingface.co/meta-llama/Meta-Llama-3-8B-Instruct/resolve/main/tokenizer.json",
    format: "tokenizer-json", estimatedSize: "~20 MB", estimatedWords: 40000,
  },
  {
    id: "tokenizer-mistral", name: "Mistral 词汇表", nameEn: "Mistral Tokenizer",
    lang: "en", source: "downloadable", license: "Apache 2.0",
    url: "https://huggingface.co/mistralai/Mistral-7B-Instruct-v0.1/resolve/main/tokenizer.json",
    format: "tokenizer-json", estimatedSize: "~10 MB", estimatedWords: 25000,
  },
  {
    id: "tokenizer-deepseek", name: "DeepSeek 词汇表", nameEn: "DeepSeek Tokenizer",
    lang: "mixed", source: "downloadable", license: "MIT",
    url: "https://modelscope.cn/models/deepseek-ai/DeepSeek-V2-Chat/resolve/main/tokenizer.json",
    fallbackUrl: "https://huggingface.co/deepseek-ai/DeepSeek-V2-Chat/resolve/main/tokenizer.json",
    format: "tokenizer-json", estimatedSize: "~12 MB", estimatedWords: 40000,
  },
];

// ==================== DictionaryManager ====================

class DictionaryManager {
  private cachedDict: Set<string> | null = null;
  private cachedMaxLen: number = 4;
  private cacheValid = false;
  private dictDir: string = "";

  // --- Initialization (lightweight — no file I/O) ---

  async initialize(): Promise<void> {
    try {
      const PathUtils = (Zotero as any).PathUtils;
      this.dictDir = PathUtils.join(Zotero.DataDirectory.dir, "leadero", "dictionaries");

      // Ensure directory exists
      const File = (Zotero as any).File;
      const dir = File.pathToFile(this.dictDir);
      if (dir && !dir.exists()) {
        dir.create(0o755);
      }
    } catch {
      // Non-critical: dictionaries will fall back to built-in only
    }
  }

  // --- Segmentation Set (lazy-loaded) ---

  async getSegmentationSet(): Promise<{ dict: Set<string>; maxLen: number }> {
    if (!this.cacheValid || !this.cachedDict) {
      await this.buildSegmentationSet();
    }
    return { dict: this.cachedDict!, maxLen: this.cachedMaxLen };
  }

  getEnglishCompounds(): ReadonlySet<string> {
    return BUILTIN_EN_WORDS;
  }

  // --- Dictionary Catalog ---

  getAllDictionaries(): DictionaryMeta[] {
    const prefs = this.getPrefs();
    const imported: DictionaryMeta[] = prefs.imported.map(meta => ({
      id: meta.id,
      name: meta.name,
      nameEn: meta.name,
      lang: meta.lang,
      source: "imported" as const,
      license: "Custom",
      format: "auto" as const,
    }));
    return [...DICT_CATALOG, ...imported];
  }

  getMeta(id: string): DictionaryMeta | undefined {
    return DICT_CATALOG.find(d => d.id === id);
  }

  // --- Dictionary State ---

  isInstalled(id: string): boolean {
    const meta = this.getMeta(id);
    if (!meta || meta.source === "builtin") return meta?.source === "builtin";
    try {
      const File = (Zotero as any).File;
      return File.exists(this.getDictFilePath(id));
    } catch {
      return false;
    }
  }

  isEnabled(id: string): boolean {
    return this.getPrefs().enabled.includes(id);
  }

  toggleDict(id: string, enabled: boolean): void {
    const prefs = this.getPrefs();
    if (enabled) {
      if (!prefs.enabled.includes(id)) prefs.enabled.push(id);
    } else {
      prefs.enabled = prefs.enabled.filter(e => e !== id);
    }
    this.savePrefs(prefs);
    this.cacheValid = false;
  }

  // --- Custom Words ---

  getCustomWords(): string[] {
    return this.getPrefs().customWords;
  }

  setCustomWords(words: string[]): void {
    const prefs = this.getPrefs();
    prefs.customWords = words.filter(w => w.length >= 2);
    this.savePrefs(prefs);
    this.cacheValid = false;
  }

  // --- Download ---

  async downloadDictionary(
    id: string,
    onStatus: (msg: string) => void,
  ): Promise<void> {
    const meta = this.getMeta(id);
    if (!meta?.url) throw new Error(`No download URL for ${id}`);

    const filePath = this.getDictFilePath(id);
    let text: string | null = null;

    // Try primary URL
    onStatus(`Downloading ${meta.name}...`);
    text = await this.tryDownload(meta.url);

    // Try fallback URL
    if (!text && meta.fallbackUrl) {
      onStatus(`Retrying from fallback source...`);
      text = await this.tryDownload(meta.fallbackUrl);
    }

    if (!text) {
      throw new Error(`Download failed for ${meta.name}`);
    }

    // Save raw file
    const File = (Zotero as any).File;
    await File.putContentsAsync(filePath, text as string);

    // Invalidate cache so next getSegmentationSet() reloads
    this.cacheValid = false;

    // Parse to get word count for feedback
    const words = this.parseDictText(id, text as string);
    onStatus(`${meta.name} downloaded (${words.size} words)`);
  }

  // --- Delete ---

  async deleteDictionary(id: string): Promise<void> {
    const filePath = this.getDictFilePath(id);
    try {
      const File = (Zotero as any).File;
      const file = File.pathToFile(filePath);
      if (file && file.exists()) {
        file.remove(false);
      }
    } catch {
      // Ignore
    }

    // Remove from enabled
    const prefs = this.getPrefs();
    prefs.enabled = prefs.enabled.filter(e => e !== id);
    this.savePrefs(prefs);

    // Remove from imported list if applicable
    prefs.imported = prefs.imported.filter(m => m.id !== id);
    this.savePrefs(prefs);

    this.cacheValid = false;
  }

  // --- Import ---

  async importDictionary(
    filePath: string,
    fileName: string,
    name: string,
    lang: "zh" | "en" | "mixed",
  ): Promise<DictionaryMeta> {
    const File = (Zotero as any).File;
    const content = await File.getContentsAsync(filePath) as string;

    // Detect format and parse
    const format = this.detectFormat(content);
    const words = this.parseDictTextContent(content, format);
    if (words.size === 0) {
      throw new Error("No valid words found in file");
    }

    // Save processed file
    const id = `imported-${Date.now()}`;
    const destPath = this.getDictFilePath(id);
    const lines = [...words].join("\n");
    await File.putContentsAsync(destPath, lines);

    // Save metadata
    const prefs = this.getPrefs();
    prefs.imported.push({ id, name, fileName, lang });
    if (!prefs.enabled.includes(id)) prefs.enabled.push(id);
    this.savePrefs(prefs);

    this.cacheValid = false;

    return {
      id, name, nameEn: name, description: "",
      lang, source: "imported", license: "Custom",
      format: "newline", estimatedWords: words.size,
    };
  }

  async getWordCount(id: string): Promise<number> {
    if (id === "builtin-academic-cn") return BUILTIN_CN_WORDS.size;
    if (id === "builtin-academic-en") return BUILTIN_EN_WORDS.size;

    const meta = this.getMeta(id);
    const prefs = this.getPrefs();
    const importedMeta = prefs.imported.find(m => m.id === id);
    if (!meta && !importedMeta) return 0;

    try {
      const File = (Zotero as any).File;
      const filePath = this.getDictFilePath(id);
      if (!File.exists(filePath)) return 0;

      const content = await File.getContentsAsync(filePath) as string;
      const format = meta?.format || "auto";
      if (format === "tokenizer-json") {
        try {
          const data = JSON.parse(content);
          return Object.keys(data?.model?.vocab || {}).length;
        } catch {
          return content.split("\n").length;
        }
      }
      return content.split("\n").filter(l => l.trim().length >= 2).length;
    } catch {
      return 0;
    }
  }

  // --- Prefs ---

  getPrefs(): DictionaryPrefs {
    const raw = getPrefDynamic("dict.selection") as string;
    try {
      const parsed = JSON.parse(raw);
      return {
        enabled: Array.isArray(parsed.enabled) ? parsed.enabled : ["builtin-academic-cn", "builtin-academic-en"],
        customWords: Array.isArray(parsed.customWords) ? parsed.customWords : [],
        imported: Array.isArray(parsed.imported) ? parsed.imported : [],
      };
    } catch {
      return { enabled: ["builtin-academic-cn", "builtin-academic-en"], customWords: [], imported: [] };
    }
  }

  private savePrefs(prefs: DictionaryPrefs): void {
    setPrefDynamic("dict.selection", JSON.stringify(prefs));
  }

  // --- Internal: Lazy Loading ---

  private async buildSegmentationSet(): Promise<void> {
    const merged = new Set<string>();
    const prefs = this.getPrefs();
    const enabledIds = prefs.enabled;

    // Always include built-in
    for (const w of BUILTIN_CN_WORDS) merged.add(w);
    for (const w of BUILTIN_EN_WORDS) merged.add(w);

    // Load enabled dictionaries from disk
    const File = (Zotero as any).File;
    for (const id of enabledIds) {
      if (id === "builtin-academic-cn" || id === "builtin-academic-en") continue;

      const meta = this.getMeta(id);
      const importedMeta = prefs.imported.find(m => m.id === id);
      if (!meta && !importedMeta) continue;

      try {
        const filePath = this.getDictFilePath(id);
        if (!File.exists(filePath)) continue;

        const content = await File.getContentsAsync(filePath) as string;
        const words = this.parseDictText(id, content);
        for (const w of words) merged.add(w);
      } catch {
        // Skip failed dictionaries
      }
    }

    // Add custom words
    for (const w of prefs.customWords) {
      if (w.length >= 2) merged.add(w);
    }

    this.cachedDict = merged;
    let maxLen = 4;
    for (const w of merged) {
      if (w.length > maxLen) maxLen = w.length;
    }
    this.cachedMaxLen = maxLen;
    this.cacheValid = true;
  }

  // --- Internal: Parsing ---

  private parseDictText(id: string, text: string): Set<string> {
    const meta = this.getMeta(id);
    const prefs = this.getPrefs();
    const isImported = prefs.imported.some(m => m.id === id);
    const format = meta?.format || (isImported ? "newline" : "auto");

    if (format === "tokenizer-json") {
      return this.parseTokenizerJson(text);
    }
    return this.parseDictTextContent(text, format === "auto" ? this.detectFormat(text) : format);
  }

  private parseDictTextContent(text: string, format: "tab" | "space" | "newline"): Set<string> {
    const words = new Set<string>();
    const lines = text.split("\n");

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      let word: string;
      if (format === "tab") {
        word = trimmed.split("\t")[0];
      } else if (format === "space") {
        word = trimmed.split(/\s+/)[0];
      } else {
        word = trimmed;
      }

      if (!word || word.length < 2) continue;
      // Skip if it looks like a POS tag or frequency number
      if (/^[a-z]+$/i.test(word) && word.length <= 2 && /^\d+$/.test(trimmed.split(/\s+/).pop()!)) continue;

      words.add(word);
    }
    return words;
  }

  private parseTokenizerJson(text: string): Set<string> {
    const words = new Set<string>();
    try {
      const data = JSON.parse(text);
      const vocab: Record<string, number> = data?.model?.vocab || {};

      for (const token of Object.keys(vocab)) {
        // Remove SentencePiece word boundary markers
        let cleaned = token.replace(/^[\u2581\u0120]+/, ""); // ▁ or Ġ
        if (cleaned.length < 2) continue;

        // Pure CJK: 2-6 characters
        if (/^[\u4e00-\u9fff\u3400-\u4dbf]{2,6}$/.test(cleaned)) {
          words.add(cleaned);
          continue;
        }

        // English multi-word: "deep learning", "computer vision", etc.
        if (/^[a-zA-Z]{2,}( [a-zA-Z]{2,})+$/.test(cleaned)) {
          words.add(cleaned.toLowerCase());
          continue;
        }
      }
    } catch {
      // Not valid JSON
    }
    return words;
  }

  private detectFormat(text: string): "tab" | "space" | "newline" {
    const firstLines = text.split("\n").slice(0, 5).filter(l => l.trim() && !l.startsWith("#"));
    if (firstLines.length === 0) return "newline";

    const tabCount = firstLines.filter(l => l.includes("\t")).length;
    if (tabCount >= firstLines.length * 0.5) return "tab";

    const spaceCount = firstLines.filter(l => {
      const parts = l.split(/\s+/);
      return parts.length >= 2 && parts[0].length < 20;
    }).length;

    return spaceCount >= firstLines.length * 0.5 ? "space" : "newline";
  }

  // --- Internal: File Path ---

  private getDictFilePath(id: string): string {
    const PathUtils = (Zotero as any).PathUtils;
    return PathUtils.join(this.dictDir, `${id}.txt`);
  }

  // --- Internal: Download ---

  private async tryDownload(url: string): Promise<string | null> {
    try {
      const resp = await Zotero.HTTP.request("GET", url, {
        headers: {
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        responseType: "text",
        timeout: 60000,
      } as any);
      if (resp.status >= 200 && resp.status < 400) {
        return resp.responseText as string;
      }
      return null;
    } catch {
      return null;
    }
  }
}

const dictionaryManager = new DictionaryManager();
export default dictionaryManager;
export { DictionaryManager, DICT_CATALOG, BUILTIN_CN_WORDS, BUILTIN_EN_WORDS };
export type { DictionaryMeta, DictionaryPrefs, ImportedDictMeta };
