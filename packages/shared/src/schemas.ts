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
