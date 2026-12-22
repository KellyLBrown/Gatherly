export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    `/api${path}`,
    body === undefined
      ? { credentials: 'same-origin' }
      : {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data as T;
}
export const eventApi = <T>(id: string, action = '', body?: unknown) =>
  api<T>(`/events/${id}${action ? '/' + action : ''}`, body);
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong.';
