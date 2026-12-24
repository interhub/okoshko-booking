import type { ErrorBody, ErrorCode } from '../../../shared/contract.ts';

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';

  constructor(code: ErrorCode | 'offline', message: string) {
    super(message);
    this.code = code;
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

function offlineError(): ApiError {
  return new ApiError('offline', 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.');
}

function isErrorBody(value: unknown): value is ErrorBody {
  return typeof value === 'object' && value !== null && 'error' in value;
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const hasBody = body !== undefined;
  const headers = hasBody ? { 'content-type': 'application/json' } : undefined;
  try {
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    return await fetch(`/api${path}`, { method, headers, signal, body: hasBody ? JSON.stringify(body) : undefined });
  } catch {
    throw offlineError();
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, path, body);
  if (response.status === 204) return undefined as T;
  // A body that is not JSON is handled below; a body cut off by the timeout or the network is not an answer.
  const data: unknown = await response.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) return null;
    throw offlineError();
  });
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
