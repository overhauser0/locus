import type { ColumnType, Generated, Insertable, Selectable, Updateable } from 'kysely';
import type {
  AiJobStatus,
  ClassroomStatus,
  CompetitorStatus,
  CompetitorStyle,
  OwnerType,
  SchoolType,
} from '../../../packages/shared/src/domain';

export interface SchoolsTable {
  id: string;
  pref_code: string;
  school_type: SchoolType;
  owner_type: OwnerType;
  name: string;
  address: string;
  lat: number;
  lng: number;
  gaccom_url: string | null;
  students_text: string | null;
  student_count: ColumnType<number | null, number | null | undefined, number | null>;
  student_count_year: ColumnType<number | null, number | null | undefined, number | null>;
  student_count_source: ColumnType<string | null, string | null | undefined, string | null>;
  student_count_updated_at: ColumnType<
    Date | null,
    string | Date | null | undefined,
    string | Date | null
  >;
  memo: string;
  updated_at: ColumnType<Date, string | Date | undefined, string | Date>;
}

export interface ClassroomsTable {
  id: Generated<string>;
  name: string;
  status: ClassroomStatus;
  address: string;
  memo: string;
  lat: number;
  lng: number;
  created_at: ColumnType<Date, string | Date | undefined, never>;
  updated_at: ColumnType<Date, string | Date | undefined, string | Date>;
}

export interface CompetitorsTable {
  id: Generated<string>;
  name: string;
  brand: string;
  style: CompetitorStyle;
  target_grades: string[];
  status: CompetitorStatus;
  address: string;
  website_url: string | null;
  source_url: string | null;
  memo: string;
  lat: number;
  lng: number;
  detected_by: string;
  confidence: number | null;
  created_at: ColumnType<Date, string | Date | undefined, never>;
  updated_at: ColumnType<Date, string | Date | undefined, string | Date>;
}

export interface AiResearchJobsTable {
  id: Generated<string>;
  area_label: string;
  center_lat: number;
  center_lng: number;
  radius_meters: number;
  prompt_extra: string;
  status: AiJobStatus;
  found_count: number;
  inserted_count: number;
  summary: string;
  error_message: string | null;
  created_at: ColumnType<Date, string | Date | undefined, never>;
  finished_at: ColumnType<Date | null, string | Date | null | undefined, string | Date | null>;
}

export interface Database {
  schools: SchoolsTable;
  classrooms: ClassroomsTable;
  competitors: CompetitorsTable;
  ai_research_jobs: AiResearchJobsTable;
}

export type SchoolRow = Selectable<SchoolsTable>;
export type ClassroomRow = Selectable<ClassroomsTable>;
export type NewClassroom = Insertable<ClassroomsTable>;
export type ClassroomUpdate = Updateable<ClassroomsTable>;
export type CompetitorRow = Selectable<CompetitorsTable>;
export type NewCompetitor = Insertable<CompetitorsTable>;
export type CompetitorUpdate = Updateable<CompetitorsTable>;
export type AiResearchJobRow = Selectable<AiResearchJobsTable>;
