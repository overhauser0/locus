-- Locus Initial Schema (PostgreSQL 16 + PostGIS)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- 1. 小中高マスタ（国土数値情報 + 学校メモ・ガッコム直接URL統合）
CREATE TABLE IF NOT EXISTS schools (
    id TEXT PRIMARY KEY, -- 例: "40:福岡市立大名小学校"
    pref_code CHAR(2) NOT NULL,
    school_type TEXT NOT NULL CHECK (school_type IN ('es', 'js', 'hs', 'cs', 'ss')),
    owner_type TEXT NOT NULL CHECK (owner_type IN ('pub', 'prv', 'nat')),
    name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    geom GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
        ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) STORED,
    gaccom_url TEXT,
    students_text TEXT,
    student_count INTEGER CHECK (student_count IS NULL OR student_count >= 0),
    student_count_year SMALLINT CHECK (student_count_year IS NULL OR (student_count_year BETWEEN 1990 AND 2100)),
    student_count_source TEXT,
    student_count_updated_at TIMESTAMPTZ,
    memo TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_schools_geom ON schools USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_schools_pref_type ON schools (pref_code, school_type, owner_type);
CREATE INDEX IF NOT EXISTS idx_schools_name ON schools (name);

-- 2. 当社教室（教室 / 候補 / 閉校）
CREATE TABLE IF NOT EXISTS classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '教室' CHECK (status IN ('教室', '候補', '閉校')),
    address TEXT NOT NULL DEFAULT '',
    memo TEXT NOT NULL DEFAULT '',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    geom GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
        ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_classrooms_geom ON classrooms USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_classrooms_status ON classrooms (status);

-- 3. 他塾（競合）— AI自動調査の承認待ち(ai_draft)に対応
CREATE TABLE IF NOT EXISTS competitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    style TEXT NOT NULL DEFAULT '不明' CHECK (style IN ('個別', '集団', '映像', '併用', '不明')),
    target_grades TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('ai_draft', 'active', 'closed', 'rejected')),
    address TEXT NOT NULL DEFAULT '',
    website_url TEXT,
    source_url TEXT,
    memo TEXT NOT NULL DEFAULT '',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    geom GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
        ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) STORED,
    detected_by TEXT NOT NULL DEFAULT 'manual',
    confidence SMALLINT CHECK (confidence IS NULL OR (confidence BETWEEN 0 AND 100)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_competitors_geom ON competitors USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_competitors_status ON competitors (status);

-- 4. AIエリア調査ジョブ履歴（非同期実行＆進捗ポーリング）
CREATE TABLE IF NOT EXISTS ai_research_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area_label TEXT NOT NULL,
    center_lat DOUBLE PRECISION NOT NULL,
    center_lng DOUBLE PRECISION NOT NULL,
    radius_meters INTEGER NOT NULL DEFAULT 2000,
    prompt_extra TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    found_count INTEGER NOT NULL DEFAULT 0,
    inserted_count INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL DEFAULT '',
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_research_jobs_created_at ON ai_research_jobs (created_at DESC);
