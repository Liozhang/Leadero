// AI Provider settings
pref("ai.provider", "openai");
pref("ai.openai.apiKey", "");
pref("ai.openai.model", "gpt-4o");
pref("ai.openai.baseUrl", "https://api.openai.com/v1");
pref("ai.claude.apiKey", "");
pref("ai.claude.model", "claude-sonnet-4-20250514");
pref("ai.claude.baseUrl", "https://api.anthropic.com");
pref("ai.zhipu.apiKey", "");
pref("ai.zhipu.model", "glm-4");
pref("ai.zhipu.baseUrl", "https://open.bigmodel.cn/api/paas/v4");

// OpenAI-Compatible Providers
pref("ai.deepseek.apiKey", "");
pref("ai.deepseek.model", "deepseek-chat");
pref("ai.deepseek.baseUrl", "https://api.deepseek.com");
pref("ai.moonshot.apiKey", "");
pref("ai.moonshot.model", "moonshot-v1-8k");
pref("ai.moonshot.baseUrl", "https://api.moonshot.cn/v1");
pref("ai.qwen.apiKey", "");
pref("ai.qwen.model", "qwen-turbo");
pref("ai.qwen.baseUrl", "https://dashscope.aliyuncs.com/compatible-mode/v1");
pref("ai.groq.apiKey", "");
pref("ai.groq.model", "llama-3.3-70b-versatile");
pref("ai.groq.baseUrl", "https://api.groq.com/openai/v1");
pref("ai.together.apiKey", "");
pref("ai.together.model", "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo");
pref("ai.together.baseUrl", "https://api.together.xyz/v1");

// Special Providers
pref("ai.gemini.apiKey", "");
pref("ai.gemini.model", "gemini-1.5-pro");
pref("ai.gemini.baseUrl", "https://generativelanguage.googleapis.com");

// Local Provider
pref("ai.local.baseUrl", "http://localhost:11434");
pref("ai.local.model", "llama3");

// GLM Coding Plan
pref("ai glm-coding.apiKey", "");
pref("ai.glm-coding.model", "glm-coding");
pref("ai.glm-coding.baseUrl", "https://open.bigmodel.cn/api/paas/v4/coding");

// Common settings
pref("ai.temperature", 0.7);
pref("ai.maxTokens", 4096);
pref("ai.maxIterations", 10);

// Soul settings
pref("soul.active", "default");

// Channel settings
pref("channel.chat.enabled", true);
pref("channel.telegram.enabled", false);
pref("channel.telegram.botToken", "");
pref("channel.telegram.chatId", "");
pref("channel.wecom.enabled", false);
pref("channel.wecom.webhookUrl", "");
pref("channel.discord.enabled", false);
pref("channel.discord.botToken", "");
pref("channel.discord.channelId", "");
pref("channel.slack.enabled", false);
pref("channel.slack.botToken", "");
pref("channel.slack.channelId", "");

// MCP settings
pref("mcp.enabled", false);
pref("mcp.port", 45823);

// Auto-analysis settings
pref("autoAnalyze.new", false);
pref("autoAnalyze.tagChange", false);
pref("autoAnalyze.annotation", false);
pref("autoAnalyze.delay", 2000);

// Command mode settings
pref("command.enabled", true);
pref("command.autoConfirm", false);
pref("command.showThinking", true);
pref("command.maxConcurrentSteps", 3);
pref("command.timeout", 30000);

// Advanced settings
pref("advanced.debugLog", false);
pref("advanced.timeout", 30000);
