# AI Provider 扩展方案

## 当前状态

### 已实现 Provider
- ✅ OpenAI
- ✅ Claude (Anthropic)
- ✅ 智谱 GLM
- ✅ 本地模型 (Ollama)

### 当前架构
```typescript
interface IAIProvider {
  id: string;
  name: string;
  supportedModels: AIModel[];
  configure(config: Record<string, string>): void;
  execute(request: AIRequest): Promise<AIResponse>;
  getCapabilities(): { toolCalling: boolean; streaming: boolean; vision: boolean };
}
```

---

## 扩展方案

### 方案 A：使用 Vercel AI SDK（推荐）

**优势**
- 🎯 **统一接口**：一套 API 支持所有主流厂商
- 🔄 **自动重试**：内置指数退避重试
- 🌊 **流式响应**：开箱即用的 streaming 支持
- 🔧 **TypeScript**：完整类型定义
- 📦 **轻量**：按需加载，tree-shakeable

**安装**
```bash
npm install @ai-sdk/openai @ai-sdk/anthropic @ai-sdk/google @ai-sdk/core
```

**使用示例**
```typescript
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';
import { generateText, streamText } from '@ai-sdk/core';

// 统一的调用方式
const result = await generateText({
  model: openai('gpt-4o'),
  // model: anthropic('claude-3-5-sonnet-20241022'),
  // model: google('gemini-1.5-pro'),
  messages: [
    { role: 'user', content: '你好' }
  ],
  temperature: 0.7,
  maxTokens: 1000,
});

// 流式响应
const stream = await streamText({
  model: openai('gpt-4o'),
  prompt: '写一首诗',
});

for await (const textPart of stream.textStream) {
  process.stdout.write(textPart);
}
```

**支持的 Provider**
| Provider | 包名 | 状态 |
|----------|------|------|
| OpenAI | `@ai-sdk/openai` | ✅ 官方 |
| Anthropic | `@ai-sdk/anthropic` | ✅ 官方 |
| Google (Gemini) | `@ai-sdk/google` | ✅ 官方 |
| Mistral | `@ai-sdk/mistral` | ✅ 官方 |
| Cohere | `@ai-sdk/cohere` | ✅ 官方 |
| Groq | `@ai-sdk/groq` | ✅ 社区 |
| Hugging Face | `@ai-sdk/huggingface` | ✅ 社区 |
| Ollama | `@ai-sdk/ollama` | ✅ 社区 |
| DeepSeek | `@ai-sdk/deepseek` | ✅ 社区 |
| 代理 (OpenAI-compatible) | `@ai-sdk/openai` | ✅ 自定义 baseUrl |

### 方案 B：使用 LangChain

**优势**
- 🧩 **丰富生态**：100+ 集成
- 🔗 **链式调用**：支持复杂的工作流
- 📚 **文档完善**：大量示例和教程

**劣势**
- 📦 **较重**：包体积较大
- 🔧 **复杂度高**：学习曲线陡峭

**安装**
```bash
npm install @langchain/core @langchain/openai @langchain/anthropic
```

**使用示例**
```typescript
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';

const model = new ChatOpenAI({
  modelName: 'gpt-4o',
  temperature: 0.7,
});

const result = await model.invoke([
  new HumanMessage('你好')
]);
```

### 方案 C：保持现有架构 + 扩展

**推荐方案**：保持现有的 `IAIProvider` 接口，添加更多 Provider 实现。

**优势**
- ✅ **轻量**：无额外依赖
- ✅ **控制**：完全掌控实现
- ✅ **兼容**：不破坏现有代码

---

## 推荐实现：统一 OpenAI-Compatible Provider

大部分 AI 模型厂商都兼容 OpenAI API 格式，可以创建一个通用的 Provider：

```typescript
// src/core/ai/providers/OpenAICompatibleProvider.ts

export class OpenAICompatibleProvider implements IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[];
  readonly defaultBaseUrl: string;

  private apiKey = "";
  private baseUrl = "";
  private model = "";

  constructor(
    id: string,
    name: string,
    baseUrl: string,
    models: AIModel[]
  ) {
    this.id = id;
    this.name = name;
    this.defaultBaseUrl = baseUrl;
    this.supportedModels = models;
    this.baseUrl = baseUrl;
  }

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || "";
    this.baseUrl = config.baseUrl || this.defaultBaseUrl;
    this.model = config.model || this.supportedModels[0].id;
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error(`${this.name} API key not configured`);
    }

    const body: any = {
      model: this.model,
      messages: this.convertMessages(request.messages),
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 4096,
    };

    if (request.tools?.length) {
      body.tools = request.tools;
    }

    const response = await Zotero.HTTP.request(
      "POST",
      `${this.baseUrl}/chat/completions`,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        responseType: "json",
        timeout: 120000,
      },
    );

    const data = response.response as any;
    const choice = data.choices?.[0];
    const message = choice?.message;

    return {
      content: message?.content || "",
      toolCalls: message?.tool_calls?.map(this.convertToolCall),
      usage: data.usage ? this.convertUsage(data.usage) : undefined,
      finishReason: choice?.finish_reason,
    };
  }

  getCapabilities() {
    return {
      toolCalling: true,
      streaming: false, // 可选实现
      vision: false,
    };
  }

  private convertMessages(messages: AIMessage[]): any[] {
    return messages.map((msg) => ({
      role: msg.role,
      content: msg.content,
      ...(msg.toolCalls && { tool_calls: msg.toolCalls }),
      ...(msg.toolCallId && { tool_call_id: msg.toolCallId }),
    }));
  }

  private convertToolCall(tc: any): AIToolCall {
    return {
      id: tc.id,
      type: "function",
      function: {
        name: tc.function.name,
        arguments: tc.function.arguments,
      },
    };
  }

  private convertUsage(usage: any) {
    return {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    };
  }
}
```

---

## 具体厂商配置

### 1. DeepSeek

```typescript
// hooks.ts 中注册
import { OpenAICompatibleProvider } from './core/ai/providers/OpenAICompatibleProvider';

const deepSeekProvider = new OpenAICompatibleProvider(
  'deepseek',
  'DeepSeek',
  'https://api.deepseek.com',
  [
    {
      id: 'deepseek-chat',
      name: 'DeepSeek Chat',
      maxContextTokens: 32768,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: 'deepseek-coder',
      name: 'DeepSeek Coder',
      maxContextTokens: 32768,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
  ]
);

AIProviderRegistry.register(deepSeekProvider);
```

**配置**
```javascript
// prefs.js
pref("extensions.zoteroclaw.ai.deepseek.apiKey", "");
pref("extensions.zoteroclaw.ai.deepseek.model", "deepseek-chat");
pref("extensions.zoteroclaw.ai.deepseek.baseUrl", "https://api.deepseek.com");
```

### 2. Google Gemini

```typescript
// Google 使用不同的 API 格式，需要单独实现
export class GeminiProvider implements IAIProvider {
  readonly id = "gemini";
  readonly name = "Google Gemini";
  readonly supportedModels: AIModel[] = [
    {
      id: "gemini-1.5-pro",
      name: "Gemini 1.5 Pro",
      maxContextTokens: 2800000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "gemini-1.5-flash",
      name: "Gemini 1.5 Flash",
      maxContextTokens: 2800000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ];

  private apiKey = "";
  private model = "gemini-1.5-pro";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.gemini.apiKey");
    this.model = config.model || getPref("ai.gemini.model");
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("Gemini API key not configured");
    }

    // Gemini API 格式转换
    const body = {
      contents: request.messages
        .filter(m => m.role !== 'system') // Gemini 不支持 system role
        .map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        })),
      generationConfig: {
        temperature: request.temperature ?? 0.7,
        maxOutputTokens: request.maxTokens ?? 4096,
      },
      tools: request.tools?.length ? this.convertTools(request.tools) : undefined,
    };

    const response = await Zotero.HTTP.request(
      "POST",
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`,
      {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        responseType: "json",
      },
    );

    const data = response.response as any;
    const candidate = data.candidates?.[0];

    return {
      content: candidate?.content?.parts?.[0]?.text || "",
      toolCalls: candidate?.content?.parts
        ?.filter((p: any) => p.functionCall)
        .map(this.convertFunctionCall),
      usage: data.usageMetadata ? this.convertUsage(data.usageMetadata) : undefined,
      finishReason: candidate?.finishReason,
    };
  }

  getCapabilities() {
    return { toolCalling: true, streaming: false, vision: true };
  }

  private convertTools(tools: AITool[]): any {
    return {
      functionDeclarations: tools.map(t => ({
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      })),
    };
  }

  private convertFunctionCall(fc: any): AIToolCall {
    return {
      id: `call_${Date.now()}`,
      type: "function",
      function: {
        name: fc.functionCall.name,
        arguments: JSON.stringify(fc.functionCall.args),
      },
    };
  }

  private convertUsage(usage: any) {
    return {
      promptTokens: usage.totalTokenCount - usage.candidatesTokenCount,
      completionTokens: usage.candidatesTokenCount,
      totalTokens: usage.totalTokenCount,
    };
  }
}
```

### 3. Moonshot (月之暗面)

```typescript
const moonshotProvider = new OpenAICompatibleProvider(
  'moonshot',
  'Moonshot',
  'https://api.moonshot.cn/v1',
  [
    {
      id: 'moonshot-v1-8k',
      name: 'Moonshot v1 8K',
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: 'moonshot-v1-32k',
      name: 'Moonshot v1 32K',
      maxContextTokens: 32768,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: 'moonshot-v1-128k',
      name: 'Moonshot v1 128K',
      maxContextTokens: 128000,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
  ]
);
```

### 4. 通义千问 (Alibaba)

```typescript
const qwenProvider = new OpenAICompatibleProvider(
  'qwen',
  '通义千问',
  'https://dashscope.aliyuncs.com/compatible-mode/v1',
  [
    {
      id: 'qwen-turbo',
      name: 'Qwen Turbo',
      maxContextTokens: 8192,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'qwen-plus',
      name: 'Qwen Plus',
      maxContextTokens: 32768,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'qwen-max',
      name: 'Qwen Max',
      maxContextTokens: 32768,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ]
);
```

### 5. 百度文心

```typescript
// 百度文心使用不同的 API 格式，需要单独实现
export class ErnieProvider implements IAIProvider {
  readonly id = "ernie";
  readonly name = "百度文心";
  readonly supportedModels: AIModel[] = [
    {
      id: "ernie-bot-4",
      name: "ERNIE-Bot 4.0",
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: "ernie-bot",
      name: "ERNIE-Bot 3.5",
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
  ];

  private apiKey = "";
  private secretKey = "";
  private accessToken = "";
  private model = "ernie-bot";

  async configure(config: Record<string, string>): Promise<void> {
    this.apiKey = config.apiKey || getPref("ai.ernie.apiKey");
    this.secretKey = config.secretKey || getPref("ai.ernie.secretKey");
    this.model = config.model || getPref("ai.ernie.model");

    // 获取 access token
    await this.refreshAccessToken();
  }

  private async refreshAccessToken(): Promise<void> {
    const response = await Zotero.HTTP.request(
      "POST",
      `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${this.apiKey}&client_secret=${this.secretKey}`,
      { responseType: "json" }
    );
    this.accessToken = response.response.access_token;
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.accessToken) {
      await this.refreshAccessToken();
    }

    const messages = request.messages.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const response = await Zotero.HTTP.request(
      "POST",
      `https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/${this.model}?access_token=${this.accessToken}`,
      {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
        responseType: "json",
      }
    );

    const data = response.response as any;

    return {
      content: data.result || "",
      toolCalls: undefined,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens,
        completionTokens: data.usage.completion_tokens,
        totalTokens: data.usage.total_tokens,
      } : undefined,
      finishReason: data.is_end ? "stop" : undefined,
    };
  }

  getCapabilities() {
    return { toolCalling: false, streaming: false, vision: false };
  }
}
```

---

## 配置 UI 更新

### 增强的设置面板

```xml
<!-- addon/content/preferences.xhtml -->
<preferencepane id="pane-claw-ai">
  <preferences>
    <!-- Provider 选择 -->
    <preference id="ai.provider" name="extensions.zoteroclaw.ai.provider" type="string"/>
  </preferences>

  <groupbox>
    <caption label="AI Provider"/>
    <hbox align="center">
      <label value="Provider:" control="ai-provider-select"/>
      <menulist id="ai-provider-select" preference="ai.provider" native="true">
        <menupopup>
          <menuitem label="OpenAI" value="openai"/>
          <menuitem label="Claude (Anthropic)" value="claude"/>
          <menuitem label="Google Gemini" value="gemini"/>
          <menuitem label="DeepSeek" value="deepseek"/>
          <menuitem label="智谱 GLM" value="zhipu"/>
          <menuitem label="Moonshot" value="moonshot"/>
          <menuitem label="通义千问" value="qwen"/>
          <menuitem label="百度文心" value="ernie"/>
          <menuitem label="本地模型 (Ollama)" value="local"/>
        </menupopup>
      </menulist>
    </hbox>

    <!-- 动态配置区域 -->
    <vbox id="provider-config-container">
      <!-- 根据 Provider 动态显示配置项 -->
    </vbox>

    <!-- 通用配置 -->
    <groupbox id="advanced-config">
      <caption label="高级配置"/>
      <hbox align="center">
        <label value="Temperature:" control="ai-temperature"/>
        <scale id="ai-temperature" min="0" max="100" value="70"
                preference="extensions.zoteroclaw.ai.temperature"/>
        <label value="0.7"/>
      </hbox>
      <hbox align="center">
        <label value="Max Tokens:" control="ai-max-tokens"/>
        <textbox id="ai-max-tokens" type="number"
                 preference="extensions.zoteroclaw.ai.maxTokens"/>
      </hbox>
      <hbox align="center">
        <label value="Timeout (seconds):" control="ai-timeout"/>
        <textbox id="ai-timeout" type="number"
                 preference="extensions.zoteroclaw.advanced.timeout"/>
      </hbox>
    </groupbox>
  </groupbox>
</preference-pane>
```

---

## 总结

| 方案 | 优势 | 劣势 | 推荐度 |
|------|------|------|--------|
| **Vercel AI SDK** | 统一接口、官方维护 | 额外依赖 | ⭐⭐⭐⭐⭐ |
| **LangChain** | 生态丰富 | 较重、复杂 | ⭐⭐⭐☆☆ |
| **保持现有 + 扩展** | 轻量、可控 | 需要手动维护 | ⭐⭐⭐⭐☆ |
| **统一 OpenAI-Compatible** | 一次实现，多处复用 | 部分厂商不兼容 | ⭐⭐⭐⭐⭐ |

**推荐方案**：
1. **核心**：保持现有架构，使用 `OpenAICompatibleProvider` 支持 DeepSeek、Moonshot、通义千问等
2. **特殊处理**：为 Gemini、文心等创建独立 Provider
3. **未来可选**：如果需要更多厂商，考虑迁移到 Vercel AI SDK

**支持的厂商列表**（按优先级）：
1. ✅ OpenAI - 已实现
2. ✅ Claude - 已实现
3. ✅ 智谱 GLM - 已实现
4. ✅ Ollama (本地) - 已实现
5. 🔲 Google Gemini - 高优先级
6. 🔲 DeepSeek - 高优先级
7. 🔲 Moonshot - 中优先级
8. 🔲 通义千问 - 中优先级
9. 🔲 百度文心 - 低优先级（需单独实现）
10. 🔲 讯飞星火 - 低优先级
