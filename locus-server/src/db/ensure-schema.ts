import { pool } from './client';

/**
 * Idempotently ensures additive schema columns exist on already-initialized PostgreSQL volumes
 * where `/docker-entrypoint-initdb.d` scripts are not re-executed on container restart.
 */
export const ensureSchema = async (): Promise<void> => {
  await pool.query(`
    ALTER TABLE schools
      ADD COLUMN IF NOT EXISTS student_count INTEGER CHECK (student_count IS NULL OR student_count >= 0),
      ADD COLUMN IF NOT EXISTS student_count_year SMALLINT CHECK (student_count_year IS NULL OR (student_count_year BETWEEN 1990 AND 2100)),
      ADD COLUMN IF NOT EXISTS student_count_source TEXT,
      ADD COLUMN IF NOT EXISTS student_count_updated_at TIMESTAMPTZ;
  `);
};
