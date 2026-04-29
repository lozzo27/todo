import { z } from 'zod';

export const TodoTextSchema = z
  .string()
  .min(1, 'Text cannot be empty')
  .transform((v) => v.trim())
  .refine((v) => v.length > 0, {
    message: 'Text cannot be only whitespace',
  });

export const CreateTodoSchema = z.object({
  text: TodoTextSchema,
});

export type CreateTodoInput = z.infer<typeof CreateTodoSchema>;

export const UpdateTodoSchema = z
  .object({
    text: TodoTextSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => v.text !== undefined || v.completed !== undefined, {
    message: 'At least one of text or completed must be provided',
  });

export type UpdateTodoInput = z.infer<typeof UpdateTodoSchema>;

export const FilterValueSchema = z.enum(['all', 'active', 'completed']);
export type FilterValueInput = z.infer<typeof FilterValueSchema>;

// UUID v7 canonical lowercase form: 8-4-4-4-12 hex, version nibble = 7 at
// offset 14, variant ∈ {8,9,a,b} at offset 19. Single source of truth — used
// by the API route handlers to validate `:id` params at the edge (defense in
// depth: server-generated ids are already valid, but reject forgeries early).
export const UuidV7Schema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    'Invalid UUID v7',
  );
export type UuidV7 = z.infer<typeof UuidV7Schema>;
