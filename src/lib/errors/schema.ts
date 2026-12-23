import { z } from 'zod';

export const errorStatusSchema = z.enum(['unresolved', 'resolved', 'ignored']);
export const errorPayloadSchema = z.object({
  version: z.literal(1),
  website: z.uuid(),
  eventId: z.uuid(),
  timestamp: z.number().int().positive(),
  name: z.string().min(1).max(200),
  message: z.string().max(2000),
  stack: z.string().max(16000).default(''),
  handled: z.boolean().default(false),
  url: z.string().max(2000),
  release: z.string().max(100).default(''),
  environment: z.string().max(50).default('production'),
  tags: z
    .record(z.string().max(50), z.string().max(200))
    .refine(v => Object.keys(v).length <= 20)
    .default({}),
  fingerprint: z.array(z.string().min(1).max(200)).min(1).max(5).optional(),
  id: z.string().max(50).optional(),
  salt: z.string().max(100).optional(),
  language: z.string().max(35).optional(),
  screen: z.string().max(11).optional(),
});
export const errorCollectionSchema = z.object({
  type: z.literal('error'),
  payload: errorPayloadSchema,
});
export const errorValueTypeSchema = z.enum(['release', 'environment', 'browser', 'urlPath']);
export type ErrorPayload = z.infer<typeof errorPayloadSchema>;
export type ErrorValueType = z.infer<typeof errorValueTypeSchema>;
export type ErrorStatus = z.infer<typeof errorStatusSchema>;

export interface ErrorFrame {
  filename: string;
  function: string;
  line: number;
  column: number;
}
