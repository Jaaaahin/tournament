-- ============================================================================
-- Football Points Table Tracker - Supabase PostgreSQL & Storage Schema
-- Run this SQL in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Points Table Entries
CREATE TABLE IF NOT EXISTS public.points_table_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team TEXT NOT NULL,
  team_normalized TEXT NOT NULL UNIQUE,
  played INTEGER NOT NULL DEFAULT 0 CHECK (played >= 0),
  won INTEGER NOT NULL DEFAULT 0 CHECK (won >= 0),
  drawn INTEGER NOT NULL DEFAULT 0 CHECK (drawn >= 0),
  lost INTEGER NOT NULL DEFAULT 0 CHECK (lost >= 0),
  goals_for INTEGER NOT NULL DEFAULT 0 CHECK (goals_for >= 0),
  goals_against INTEGER NOT NULL DEFAULT 0 CHECK (goals_against >= 0),
  goal_difference INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Uploaded Screenshots Metadata
CREATE TABLE IF NOT EXISTS public.uploaded_screenshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  screenshot_type TEXT NOT NULL CHECK (screenshot_type IN ('match_result', 'points_table', 'unknown')),
  extraction_engine TEXT NOT NULL,
  raw_text TEXT,
  extracted_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Recorded Match Results (Prevents duplicate match counting)
CREATE TABLE IF NOT EXISTS public.match_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  home_score INTEGER NOT NULL CHECK (home_score >= 0),
  away_score INTEGER NOT NULL CHECK (away_score >= 0),
  match_signature TEXT NOT NULL UNIQUE,
  screenshot_id UUID REFERENCES public.uploaded_screenshots(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3b. Team Logos (small badge images cropped from screenshots or uploaded manually)
CREATE TABLE IF NOT EXISTS public.team_logos (
  team_normalized TEXT PRIMARY KEY,
  logo_url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.team_logos ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'team_logos' AND policyname = 'Allow public access to team_logos'
  ) THEN
    CREATE POLICY "Allow public access to team_logos"
      ON public.team_logos FOR ALL USING (true) WITH CHECK (true);
  END IF;
END
$$;

-- 4. Indexes for sorting and fast lookups
CREATE INDEX IF NOT EXISTS idx_points_table_sort
  ON public.points_table_entries (points DESC, goal_difference DESC, goals_for DESC, team ASC);

CREATE INDEX IF NOT EXISTS idx_match_results_signature
  ON public.match_results (match_signature);

-- 5. Enable Row Level Security (with public read & service-role / anon server access)
ALTER TABLE public.points_table_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_screenshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_results ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'points_table_entries' AND policyname = 'Allow public access to points_table_entries'
  ) THEN
    CREATE POLICY "Allow public access to points_table_entries"
      ON public.points_table_entries FOR ALL USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'uploaded_screenshots' AND policyname = 'Allow public access to uploaded_screenshots'
  ) THEN
    CREATE POLICY "Allow public access to uploaded_screenshots"
      ON public.uploaded_screenshots FOR ALL USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'match_results' AND policyname = 'Allow public access to match_results'
  ) THEN
    CREATE POLICY "Allow public access to match_results"
      ON public.match_results FOR ALL USING (true) WITH CHECK (true);
  END IF;
END
$$;

-- 6. Create Supabase Storage Bucket for Screenshots
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'screenshots',
  'screenshots',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'objects' AND schemaname = 'storage' AND policyname = 'Public Access to Screenshots Bucket'
  ) THEN
    CREATE POLICY "Public Access to Screenshots Bucket"
      ON storage.objects FOR ALL
      USING (bucket_id = 'screenshots')
      WITH CHECK (bucket_id = 'screenshots');
  END IF;
END
$$;
