-- Migration 006: Multi-Agent System
-- 创建子代理会话表和权限表

-- agent_sessions 表：存储子代理会话状态
CREATE TABLE IF NOT EXISTS zotero_claw_agent_sessions (
  id TEXT PRIMARY KEY,
  leader_session_id TEXT NOT NULL,
  soul_id TEXT NOT NULL,
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  current_iteration INTEGER DEFAULT 0,
  max_iterations INTEGER DEFAULT 10,
  depends_on TEXT DEFAULT '[]',
  depends_on_met TEXT DEFAULT '[]',
  result_success BOOLEAN,
  result_output TEXT,
  result_full TEXT,
  result_iterations INTEGER,
  result_usage TEXT,
  result_actions TEXT,
  result_logs TEXT,
  error_type TEXT,
  error_message TEXT,
  error_retry_count INTEGER DEFAULT 0,
  error_last_at INTEGER,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  completed_at INTEGER,
  assigned_model TEXT,
  metadata TEXT DEFAULT '{}'
);

-- agent_permissions 表：存储工具权限审批记录
CREATE TABLE IF NOT EXISTS zotero_claw_agent_permissions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  leader_session_id TEXT NOT NULL,
  follower_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_arguments TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  approver_id TEXT,
  decision_at INTEGER,
  decision_note TEXT,
  timeout_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_agent_sessions_leader ON zotero_claw_agent_sessions(leader_session_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_status ON zotero_claw_agent_sessions(status);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_created ON zotero_claw_agent_sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_soul ON zotero_claw_agent_sessions(soul_id);

CREATE INDEX IF NOT EXISTS idx_agent_permissions_session ON zotero_claw_agent_permissions(session_id);
CREATE INDEX IF NOT EXISTS idx_agent_permissions_status ON zotero_claw_agent_permissions(status);
CREATE INDEX IF NOT EXISTS idx_agent_permissions_timeout ON zotero_claw_agent_permissions(timeout_at);

-- 视图：活跃的子代理会话
CREATE VIEW IF NOT EXISTS v_active_follower_sessions AS
SELECT
  s.*,
  l.name as leader_name
FROM zotero_claw_agent_sessions s
JOIN zotero_claw_agent_sessions l ON s.leader_session_id = l.id
WHERE s.status IN ('queued', 'waiting', 'running');

-- 视图：已完成的子代理统计
CREATE VIEW IF NOT EXISTS v_completed_follower_stats AS
SELECT
  leader_session_id,
  name,
  COUNT(*) as total_count,
  SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count,
  SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
  SUM(CASE WHEN status = 'timeout' THEN 1 ELSE 0 END) as timeout_count,
  AVG(CASE WHEN result_iterations IS NOT NULL THEN result_iterations END) as avg_iterations,
  SUM(CASE WHEN result_usage IS NOT NULL THEN json_extract(result_usage, '$.totalTokens') ELSE 0 END) as total_tokens
FROM zotero_claw_agent_sessions
WHERE status IN ('completed', 'failed', 'timeout')
GROUP BY leader_session_id, name;
