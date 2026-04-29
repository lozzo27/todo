import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  CreateTodoSchema,
  FilterValueSchema,
  UpdateTodoSchema,
  UuidV7Schema,
} from '@todo/shared';
import { todoRepository } from '../db/todo-repository.js';

const ListQuerySchema = z.object({
  filter: FilterValueSchema.optional(),
});

const ClearQuerySchema = z.object({
  completed: z.literal('true'),
});

// Wrap UuidV7Schema in an object so ZodError issues carry path = ['id'],
// which the centralized error handler joins to errors[0].path === 'id'.
const IdParamSchema = z.object({ id: UuidV7Schema });

export const todosRoute: FastifyPluginAsync = async (app) => {
  const repo = todoRepository(app.db);

  app.get<{ Querystring: { filter?: string } }>('/todos', async (request) => {
    const { filter } = ListQuerySchema.parse(request.query);
    return repo.list(filter);
  });

  app.post('/todos', async (request, reply) => {
    const parsed = CreateTodoSchema.parse(request.body);
    const todo = repo.create(parsed);
    reply.status(201);
    return todo;
  });

  app.patch<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const parsed = UpdateTodoSchema.parse(request.body);
    const updated = repo.update(id, parsed);
    if (!updated) {
      reply.status(404).send({ title: 'Todo not found' });
      return;
    }
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const removed = repo.delete(id);
    if (!removed) {
      return reply.status(404).send({ title: 'Todo not found' });
    }
    return reply.status(204).send();
  });

  app.delete<{ Querystring: { completed?: string } }>(
    '/todos',
    async (request, reply) => {
      ClearQuerySchema.parse(request.query);
      repo.clearCompleted();
      return reply.status(204).send();
    },
  );
};
