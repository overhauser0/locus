import { z } from 'zod';

export const schoolNotePatchSchema = z.object({
  gaccom_url: z.string().trim().url().nullable().optional().or(z.literal('').transform(() => null)),
  students_text: z.string().trim().max(120).nullable().optional().or(z.literal('').transform(() => null)),
  student_count: z.number().int().min(0).max(100000).nullable().optional(),
  student_count_year: z.number().int().min(1990).max(2100).nullable().optional(),
  student_count_source: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  memo: z.string().trim().max(2000).optional(),
});

export const classroomCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  status: z.enum(['教室', '候補', '閉校']).default('教室'),
  address: z.string().trim().max(400).default(''),
  memo: z.string().trim().max(2000).default(''),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const classroomUpdateSchema = classroomCreateSchema.partial();

export const classroomImportSchema = z.object({
  mode: z.enum(['replace', 'append']).default('replace'),
  items: z.array(
    z.object({
      name: z.string().trim().min(1),
      status: z.string().optional(),
      address: z.string().optional(),
      memo: z.string().optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
    }),
  ),
});

export const competitorCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(120).default(''),
  style: z.enum(['個別', '集団', '映像', '併用', '不明']).default('不明'),
  target_grades: z.array(z.string().trim().min(1)).default([]),
  status: z.enum(['ai_draft', 'active', 'closed', 'rejected']).default('active'),
  address: z.string().trim().max(400).default(''),
  website_url: z.string().trim().url().nullable().optional().or(z.literal('').transform(() => null)),
  source_url: z.string().trim().url().nullable().optional().or(z.literal('').transform(() => null)),
  memo: z.string().trim().max(2000).default(''),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  detected_by: z.string().trim().max(60).default('manual'),
  confidence: z.number().int().min(0).max(100).nullable().optional(),
});

export const competitorUpdateSchema = competitorCreateSchema.partial();

export const aiResearchRequestSchema = z.object({
  area_label: z.string().trim().min(1).max(200),
  center_lat: z.number().min(-90).max(90),
  center_lng: z.number().min(-180).max(180),
  radius_meters: z.number().int().min(300).max(10000).default(2000),
  prompt_extra: z.string().trim().max(500).default(''),
});
