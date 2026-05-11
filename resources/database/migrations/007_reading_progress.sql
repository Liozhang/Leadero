-- Migration 007: Reading Progress Enhancement
-- Add time tracking columns to reading progress table

ALTER TABLE leadero_reading_progress ADD COLUMN total_reading_time_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leadero_reading_progress ADD COLUMN last_read_at INTEGER;
ALTER TABLE leadero_reading_progress ADD COLUMN reading_sessions INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_reading_progress_last_read ON leadero_reading_progress(last_read_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_progress_status ON leadero_reading_progress(status);
