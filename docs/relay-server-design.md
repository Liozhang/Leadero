# Zotero-Claw Webhook 中转服务器设计

## 问题背景

Zotero 是一个桌面应用程序，运行在用户本地计算机上，无法直接暴露 HTTP 端口来接收 IM 工具的 Webhook 回调。因此，需要一个中转服务器来：

1. **接收 Webhook**：从 IM 工具接收 Webhook 回调
2. **存储消息**：暂时存储接收到的消息
3. **轮询接口**：提供给 Zotero-Claw 轮询获取消息
4. **发送消息**：可选：直接代 Zotero 发送消息到 IM 工具

## 架构设计

```
┌─────────────┐         Webhook         ┌──────────────┐      Polling      ┌─────────────┐
│  IM Platform│ ──────────────────────> │ Relay Server │ <───────────────> │  Zotero-Claw│
│  (微信/QQ)  │                          │              │                   │             │
└─────────────┘                          └──────────────┘                   └─────────────┘
                                              │    │
                                              │    │ API
                                              ▼    ▼
                                         ┌──────────┐
                                         │ Database │
                                         │ (Redis/  │
                                         │  SQLite) │
                                         └──────────┘
```

## API 设计

### 1. Webhook 接收端点

```
POST /webhook/{channel}
```

**请求：**
```json
{
  "channel": "wechat|qq|line|dingtalk",
  "event": "message|event",
  "data": {
    "from_user": "user123",
    "to_user": "bot",
    "content": "Hello",
    "timestamp": 1234567890,
    "raw": {} // 原始事件数据
  }
}
```

**响应：**
```json
{
  "success": true,
  "message_id": "msg_12345"
}
```

### 2. 轮询端点（供 Zotero 使用）

```
GET /poll?channel={channel}&last_id={last_id}
```

**响应：**
```json
{
  "messages": [
    {
      "id": "msg_12345",
      "chat_id": "chat123",
      "user_id": "user123",
      "user_name": "Alice",
      "content": "Hello",
      "timestamp": 1234567890
    }
  ],
  "last_id": "msg_12345"
}
```

### 3. 发送消息端点

```
POST /send
```

**请求：**
```json
{
  "channel": "wechat",
  "to": "user123",
  "message": "Hello from Zotero!",
  "type": "text|markdown|image"
}
```

### 4. 状态查询端点

```
GET /status
```

**响应：**
```json
{
  "channels": {
    "wechat": { "connected": true, "last_poll": 1234567890 },
    "qq": { "connected": true, "last_poll": 1234567890 }
  },
  "stats": {
    "total_messages": 1234,
    "pending_messages": 5
  }
}
```

## 部署方案

### 方案 A：云函数（最简单）

#### Vercel Serverless
```javascript
// api/webhook/[channel].js
export default async function handler(req, res) {
  const { channel } = req.query;
  const message = req.body;

  // Store in Vercel KV or external database
  await storeMessage(channel, message);

  res.json({ success: true });
}

// api/poll.js
export default async function handler(req, res) {
  const { channel, lastId } = req.query;

  // Retrieve messages from database
  const messages = await getMessages(channel, lastId);

  res.json({ messages, last_id: messages[messages.length - 1]?.id });
}
```

#### 阿里云函数计算
```javascript
// index.js
exports.handler = async (event, context) => {
  const { path, body } = event;

  if (path.startsWith('/webhook/')) {
    await handleWebhook(path.split('/')[2], JSON.parse(body));
    return { statusCode: 200, body: JSON.stringify({ success: true }) };
  }

  if (path === '/poll') {
    const messages = await getMessages(event.queryStringParameters);
    return { statusCode: 200, body: JSON.stringify(messages) };
  }
};
```

#### 腾讯云 SCF
```javascript
// 函数入口
exports.main_handler = async (event, context) => {
  // 类似阿里云函数
};
```

### 方案 B：轻量级服务器（推荐自托管）

#### Express + SQLite
```javascript
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

const db = new sqlite3.Database('./messages.db');

// Initialize database
db.run(`
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel TEXT,
    data TEXT,
    created_at INTEGER,
    polled INTEGER DEFAULT 0
  )
`);

// Webhook endpoint
app.post('/webhook/:channel', async (req, res) => {
  const { channel } = req.params;
  const messageId = `${channel}_${Date.now()}`;

  db.run(
    'INSERT INTO messages (id, channel, data, created_at) VALUES (?, ?, ?, ?)',
    [messageId, channel, JSON.stringify(req.body), Date.now()]
  );

  res.json({ success: true, message_id: messageId });
});

// Poll endpoint
app.get('/poll', async (req, res) => {
  const { channel, lastId } = req.query;

  db.all(
    `SELECT * FROM messages
     WHERE channel = ? AND id > ?
     ORDER BY created_at ASC
     LIMIT 50`,
    [channel, lastId || ''],
    (err, rows) => {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }

      const messages = rows.map(row => ({
        id: row.id,
        ...JSON.parse(row.data)
      }));

      // Mark as polled
      messages.forEach(msg => {
        db.run('UPDATE messages SET polled = 1 WHERE id = ?', [msg.id]);
      });

      res.json({
        messages,
        last_id: messages[messages.length - 1]?.id
      });
    }
  );
});

// Cleanup old messages (run periodically)
app.delete('/cleanup', async (req, res) => {
  const olderThan = Date.now() - (24 * 60 * 60 * 1000); // 24 hours

  db.run(
    'DELETE FROM messages WHERE created_at < ? AND polled = 1',
    [olderThan],
    (err) => {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json({ success: true });
      }
    }
  );
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Relay server running on port ${PORT}`);
});
```

#### Go + Redis（高性能）
```go
package main

import (
    "encoding/json"
    "fmt"
    "net/http"
    "time"

    "github.com/go-redis/redis/v8"
    "github.com/gorilla/mux"
)

type RelayServer struct {
    redis *redis.Client
}

func NewRelayServer() *RelayServer {
    return &RelayServer{
        redis: redis.NewClient(&redis.Options{
            Addr: "localhost:6379",
        }),
    }
}

func (s *RelayServer) handleWebhook(w http.ResponseWriter, r *http.Request) {
    params := mux.Vars(r)
    channel := params["channel"]

    var data map[string]interface{}
    json.NewDecoder(r.Body).Decode(&data)

    messageId := fmt.Sprintf("%s:%d", channel, time.Now().UnixNano())

    // Store in Redis with 24h expiration
    dataJSON, _ := json.Marshal(data)
    s.redis.Set(r.Context(), messageId, dataJSON, 24*time.Hour)
    s.redis.SAdd(r.Context(), "channel:"+channel, messageId)
    s.redis.Expire(r.Context(), "channel:"+channel, 24*time.Hour)

    json.NewEncoder(w).Encode(map[string]interface{}{
        "success":    true,
        "message_id": messageId,
    })
}

func (s *RelayServer) handlePoll(w http.ResponseWriter, r *http.Request) {
    channel := r.URL.Query().Get("channel")
    lastId := r.URL.Query().Get("last_id")

    // Get message IDs for this channel
    messageIds, _ := s.redis.SMembers(r.Context(), "channel:"+channel)

    var messages []map[string]interface{}
    var newLastId string

    for _, msgId := range messageIds {
        if msgId > lastId {
            data, _ := s.redis.Get(r.Context(), msgId).Result()
            var msg map[string]interface{}
            json.Unmarshal([]byte(data), &msg)
            msg["id"] = msgId
            messages = append(messages, msg)
            newLastId = msgId
        }
    }

    json.NewEncoder(w).Encode(map[string]interface{}{
        "messages": messages,
        "last_id":  newLastId,
    })
}

func main() {
    server := NewRelayServer()
    r := mux.NewRouter()

    r.HandleFunc("/webhook/{channel}", server.handleWebhook).Methods("POST")
    r.HandleFunc("/poll", server.handlePoll).Methods("GET")

    http.ListenAndServe(":3000", r)
}
```

### 方案 C：使用现有服务

#### Pipedream
```javascript
// Webhook handler
export default async function(event, body) {
  // Store in workflow data store
  $check.store.push({
    key: `msg_${Date.now()}`,
    value: body,
    expiresIn: 86400 // 24 hours
  });

  return { success: true };
}

// Polling endpoint (requires separate workflow)
```

#### Zapier Webhooks
- 使用 Zapier Storage
- 设置自动清理规则

## 安全考虑

1. **认证**
   ```javascript
   // API Token 验证
   const VALID_TOKENS = new Set(process.env.VALID_TOKENS.split(','));

   function validateAuth(req) {
     const token = req.headers['x-relay-token'];
     return VALID_TOKENS.has(token);
   }
   ```

2. **消息验证**
   ```javascript
   // 验证 Webhook 签名（如钉钉、LINE）
   function verifySignature(payload, signature, secret) {
     const hmac = crypto.createHmac('sha256', secret);
     hmac.update(payload);
     return hmac.digest('base64') === signature;
   }
   ```

3. **速率限制**
   ```javascript
   const rateLimit = require('express-rate-limit');

   const limiter = rateLimit({
     windowMs: 15 * 60 * 1000, // 15 minutes
     max: 100 // limit each IP to 100 requests per windowMs
   });
   ```

## 各 IM 工具的 Webhook 配置

### 微信（需要 Wechaty）
```javascript
// Wechaty 作为 Webhook 中转
const { Wechaty } = require('wechaty');

const bot = new Wechaty();

bot.on('message', async msg => {
  const relayUrl = process.env.RELAY_SERVER_URL;

  await fetch(`${relayUrl}/webhook/wechat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from_user: msg.from().id,
      to_user: msg.to().id,
      content: msg.text(),
      room_id: msg.room()?.id,
      timestamp: Date.now()
    })
  });
});
```

### QQ（需要 NapCat/LLOneBot）
```json
// NapBot 配置
{
  "http": {
    "enable": true,
    "host": "0.0.0.0",
    "port": 3000
  },
  "webhook": [
    {
      "url": "https://your-relay-server.com/webhook/qq",
      "enable": true
    }
  ]
}
```

### 钉钉
```javascript
// 钉钉消息卡片处理
async function handleDingTalkEvent(event) {
  const relayUrl = process.env.RELAY_SERVER_URL;

  await fetch(`${relayUrl}/webhook/dingtalk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversation_id: event.conversationId,
      sender_id: event.senderId,
      sender_nick: event.senderNick,
      content: event.content.content,
      msg_type: event.contentType,
      timestamp: Date.now()
    })
  });
}
```

### LINE
```javascript
// LINE Messaging API Webhook
app.post('/webhook/line', (req, res) => {
  const events = req.body.events;

  events.forEach(async event => {
    if (event.type === 'message') {
      await forwardToRelay('line', {
        reply_token: event.replyToken,
        user_id: event.source.userId,
        message_type: event.message.type,
        content: event.message.text,
        timestamp: event.timestamp
      });
    }
  });

  res.status(200).end();
});
```

## Zotero-Claw 配置示例

```javascript
// prefs.js 或偏好设置
pref("extensions.zoteroclay.channel.wechat.relayUrl", "https://your-relay-server.com");
pref("extensions.zoteroclay.channel.qq.relayUrl", "https://your-relay-server.com");
pref("extensions.zoteroclay.channel.line.relayUrl", "https://your-relay-server.com");
pref("extensions.zoteroclay.channel.relay.token", "your-secret-token");
```

## 成本估算

| 方案 | 月成本 | 适用场景 |
|------|--------|----------|
| Vercel Hobby | 免费 | 个人使用，低流量 |
| 阿里云函数计算 | ¥1-10/月 | 个人/小团队 |
| 腾讯云 SCF | ¥1-10/月 | 个人/小团队 |
| ECS 轻量服务器 | ¥24-60/月 | 需要更多控制 |
| 自托管服务器 | 服务器成本 | 已有服务器 |

## 监控和日志

```javascript
// 简单的监控中间件
function loggingMiddleware(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
  });

  next();
}

// 健康检查端点
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    timestamp: Date.now()
  });
});
```

## 总结

中转服务器是连接 Zotero-Claw 和各种 IM 工具的关键组件。根据您的需求选择合适的部署方案：

- **快速开始**：使用 Vercel/Serverless
- **稳定运行**：使用阿里云函数/腾讯云 SCF
- **完全控制**：自托管 Express/Go 服务器

通过这个中转层，您可以轻松扩展支持任何有 Webhook 功能的 IM 工具。
