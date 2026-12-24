import type { ErrorBody, ErrorCode } from '../../../shared/contract.ts';

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';

  constructor(code: ErrorCode | 'offline', message: string) {
    super(message);
    this.code = code;
  }
}

function isErrorBody(value: unknown): value is ErrorBody {
  return typeof value === 'object' && value !== null && 'error' in value;
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const hasBody = body !== undefined;
  const headers = hasBody ? { 'content-type': 'application/json' } : undefined;
  try {
    return await fetch(`/api${path}`, { method, headers, body: hasBody ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('offline', 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.');
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, path, body);
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data as T;
  if (isErrorBody(data)) throw new ApiError(data.error.code, data.error.message);
  throw new ApiError('internal', 'Сервер не ответил. Попробуйте ещё раз.');
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
};

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Что-то сломалось. Обновите страницу.';
}
