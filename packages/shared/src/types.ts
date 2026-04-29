export interface Todo {
  id: string;
  text: string;
  completed: boolean;
  createdAt: string;
}

export interface CreateTodoRequest {
  text: string;
}

export interface UpdateTodoRequest {
  text?: string;
  completed?: boolean;
}

export type FilterValue = 'all' | 'active' | 'completed';

export interface ProblemDetail {
  title: string;
  detail?: string;
  errors?: { path: string; message: string }[];
}
