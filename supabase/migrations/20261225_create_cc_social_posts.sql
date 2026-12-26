-- Migration: Isolated Sandbox Table for Agentic AI STI Newsroom (Does NOT affect briefs / TR / R / KPI / Save Cost)
CREATE TABLE IF NOT EXISTS public.cc_social_posts (
  id TEXT PRIMARY KEY,
  target_publish_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft_pending_approval',
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_title TEXT NOT NULL,
  source_summary TEXT,
  source_image_url TEXT NOT NULL,
  photo_credit TEXT,
  photo_position TEXT DEFAULT '50% 20%',
  headline_lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  subheadline TEXT NOT NULL DEFAULT '',
  caption_text TEXT NOT NULL DEFAULT '',
  artwork_public_url TEXT,
  artwork_storage_path TEXT,
  telegram_message_id BIGINT,
  telegram_chat_id TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  fb_post_id TEXT,
  fb_permalink TEXT,
  ig_media_id TEXT,
  ig_permalink TEXT,
  published_at TIMESTAMPTZ,
  error_message TEXT,
  revision_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cc_social_posts_target_date ON public.cc_social_posts(target_publish_date);
CREATE INDEX IF NOT EXISTS idx_cc_social_posts_status ON public.cc_social_posts(status);
