import type {
  AddBindingResult,
  AssessmentPayload,
  BindingsPayload,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  GraphPayload,
  PutAssessmentInput,
  RemoveBindingResult,
  StatePayload,
} from './types';

const JSON_HEADERS = { 'content-type': 'application/json' };

export class ApiClientError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

function messageFrom(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const message = (body as { error?: unknown }).error;
  return typeof message === 'string' && message.trim() !== '' ? message : null;
}

async function toApiError(response: Response): Promise<ApiClientError> {
  const fallback = `Request failed with status ${response.status}`;
  try {
    const message = messageFrom(await response.json());
    return new ApiClientError(response.status, message ?? fallback);
  } catch {
    return new ApiClientError(response.status, fallback);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

export function getGraph(): Promise<GraphPayload> {
  return request<GraphPayload>('/api/graph');
}

export function getState(binding: string): Promise<StatePayload> {
  return request<StatePayload>(`/api/state?binding=${encodeURIComponent(binding)}`);
}

export async function getBindings(): Promise<BindingsPayload['bindings']> {
  const payload = await request<BindingsPayload>('/api/bindings');
  return payload.bindings;
}

export function putAssessment(input: PutAssessmentInput): Promise<AssessmentPayload> {
  return request<AssessmentPayload>('/api/assessments', {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  });
}

export function deleteAssessment(
  input: DeleteAssessmentInput,
): Promise<DeleteAssessmentResult> {
  return request<DeleteAssessmentResult>('/api/assessments', {
    method: 'DELETE',
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  });
}

export function addBinding(bindingId: string): Promise<AddBindingResult> {
  return request<AddBindingResult>('/api/bindings', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ bindingId }),
  });
}

export function removeBinding(bindingId: string): Promise<RemoveBindingResult> {
  return request<RemoveBindingResult>(`/api/bindings/${encodeURIComponent(bindingId)}`, {
    method: 'DELETE',
  });
}
