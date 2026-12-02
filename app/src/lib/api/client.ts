import type {
  AddBranchInput,
  AddBranchResult,
  AssessmentPayload,
  BranchCatalogPayload,
  DeleteAssessmentInput,
  DeleteAssessmentResult,
  GraphPayload,
  PutAssessmentInput,
  RemoveBranchResult,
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

export function getState(): Promise<StatePayload> {
  return request<StatePayload>('/api/state');
}

export async function getBranches(): Promise<BranchCatalogPayload['branches']> {
  const payload = await request<BranchCatalogPayload>('/api/branches');
  return payload.branches;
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

export function addBranch(input: AddBranchInput): Promise<AddBranchResult> {
  return request<AddBranchResult>('/api/branches', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  });
}

export function removeBranch(branchId: string): Promise<RemoveBranchResult> {
  return request<RemoveBranchResult>('/api/branches', {
    method: 'DELETE',
    headers: JSON_HEADERS,
    body: JSON.stringify({ branchId }),
  });
}
