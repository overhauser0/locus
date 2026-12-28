import { pool } from './client';

/**
 * Idempotently ensures additive schema columns and updated constraints exist on already-initialized
 * PostgreSQL volumes where `/docker-entrypoint-initdb.d` scripts are not re-executed on restart.
 */
export const ensureSchema = async (): Promise<void> => {
  await pool.query(`
    ALTER TABLE schools
      ADD COLUMN IF NOT EXISTS student_count INTEGER CHECK (student_count IS NULL OR student_count >= 0),
      ADD COLUMN IF NOT EXISTS student_count_year SMALLINT CHECK (student_count_year IS NULL OR (student_count_year BETWEEN 1990 AND 2100)),
      ADD COLUMN IF NOT EXISTS student_count_source TEXT,
      ADD COLUMN IF NOT EXISTS student_count_updated_at TIMESTAMPTZ;
  `);

  await pool.query(`
    DO $$
    DECLARE
      r RECORD;
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'classrooms'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%status%'
          AND pg_get_constraintdef(oid) NOT LIKE '%閉校%'
      ) THEN
        FOR r IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'classrooms'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%status%'
        LOOP
          EXECUTE format('ALTER TABLE classrooms DROP CONSTRAINT %I', r.conname);
        END LOOP;

        UPDATE classrooms
        SET status = '閉校'
        WHERE status NOT IN ('教室', '候補', '閉校');

        ALTER TABLE classrooms
          ADD CONSTRAINT classrooms_status_check
          CHECK (status IN ('教室', '候補', '閉校'));
      END IF;
    END $$;
  `);
};
