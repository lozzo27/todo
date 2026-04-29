import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TodoApp } from './components/TodoApp';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 3 },
    mutations: { retry: false },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TodoApp />
    </QueryClientProvider>
  );
}
