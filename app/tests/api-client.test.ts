import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import {
  ApiClientError,
  addBranch,
  deleteAssessment,
  getBranches,
  getGraph,
  getState,
  putAssessment,
  removeBranch,
} from '../src/lib/api/client';
import type { GraphPayload, StatePayload } from '../src/lib/api/types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function installFetch(handler: () => Response): Mock<typeof fetch> {
  const mock = vi.fn<typeof fetch>(async () => handler());
  vi.stubGlobal('fetch', mock);
  return mock;
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to reject');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('client requests', () => {
  it('getGraph reads /api/graph with no-store', async () => {
    const payload: GraphPayload = {
      capabilities: [],
      edges: [],
      ladders: [],
      domains: [],
      templates: [],
      branches: [],
      activeBranchIds: [],
    };
    const fetchMock = installFetch(() => jsonResponse(payload));

    const result = await getGraph();

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/graph');
    expect(init).toMatchObject({ cache: 'no-store' });
    expect(init?.method).toBeUndefined();
  });

  it('getState reads /api/state without a query', async () => {
    const payload: StatePayload = { nodes: {}, domains: {} };
    const fetchMock = installFetch(() => jsonResponse(payload));

    const result = await getState();

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/state');
    expect(init).toMatchObject({ cache: 'no-store' });
  });

  it('getBranches reads /api/branches and unwraps the list', async () => {
    const branches = [
      {
        id: 'language/japanese',
        parentId: null,
        domainId: 'language',
        templateId: 'language.natural',
        label: 'Japanese',
        isSuggested: true,
        active: true,
      },
    ];
    const fetchMock = installFetch(() => jsonResponse({ branches }));

    const result = await getBranches();

    expect(result).toEqual(branches);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/branches');
  });

  it('putAssessment PUTs the JSON body', async () => {
    const saved = {
      capabilityId: 'can-decode-hiragana',
      specificId: 'language/japanese/script',
      ladderId: 'cefr',
      descriptor: 'reads any hiragana word',
      note: 'kept',
      confirmedAt: '2026-01-01T00:00:00.000Z',
    };
    const fetchMock = installFetch(() => jsonResponse(saved));
    const input = {
      capabilityId: 'can-decode-hiragana',
      specificId: 'language/japanese/script',
      ladderId: 'cefr',
      descriptor: 'reads any hiragana word',
      note: 'kept',
    };

    const result = await putAssessment(input);

    expect(result).toEqual(saved);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/assessments');
    expect(init?.method).toBe('PUT');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });

  it('deleteAssessment DELETEs with the JSON body', async () => {
    const fetchMock = installFetch(() => jsonResponse({ deleted: true }));
    const input = {
      capabilityId: 'can-decode-hiragana',
      specificId: null,
      ladderId: 'cefr',
    };

    const result = await deleteAssessment(input);

    expect(result).toEqual({ deleted: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/assessments');
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });

  it('addBranch POSTs the branch input', async () => {
    const payload = {
      branch: {
        id: 'language/japanese',
        parentId: null,
        domainId: 'language',
        templateId: 'language.natural',
        label: 'Japanese',
        isSuggested: false,
        active: true,
      },
      added: true,
    };
    const fetchMock = installFetch(() => jsonResponse(payload));
    const input = { domainId: 'language', label: 'Japanese' };

    const result = await addBranch(input);

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/branches');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });

  it('removeBranch DELETEs with the branch id in the body', async () => {
    const fetchMock = installFetch(() =>
      jsonResponse({ branchId: 'language/japanese', archived: true }),
    );

    const result = await removeBranch('language/japanese');

    expect(result).toEqual({ branchId: 'language/japanese', archived: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/branches');
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(init?.body as string)).toEqual({ branchId: 'language/japanese' });
  });
});

describe('client errors', () => {
  it('turns a JSON error body into ApiClientError', async () => {
    installFetch(() => jsonResponse({ error: 'Unknown branch "nope"' }, 404));

    const caught = await captureError(() => removeBranch('nope'));

    expect(caught).toBeInstanceOf(ApiClientError);
    const apiError = caught as ApiClientError;
    expect(apiError.status).toBe(404);
    expect(apiError.message).toBe('Unknown branch "nope"');
  });

  it('falls back to a generic message for a non-JSON error body', async () => {
    installFetch(() => new Response('boom', { status: 500 }));

    const caught = await captureError(() => getGraph());

    expect(caught).toBeInstanceOf(ApiClientError);
    const apiError = caught as ApiClientError;
    expect(apiError.status).toBe(500);
    expect(apiError.message).toBe('Request failed with status 500');
  });
});

describe('no numeric rung positions', () => {
  it('serialises a graph payload without a pos key', async () => {
    const payload: GraphPayload = {
      capabilities: [
        {
          id: 'can-decode-hiragana',
          kind: 'atom',
          title: 'can decode hiragana',
          domainId: 'language',
          templateId: 'language.script.japanese',
          primaryLadderId: 'cefr',
          rungs: [{ ladderId: 'cefr', descriptor: 'reads any hiragana word' }],
          foundation: false,
        },
      ],
      edges: [],
      ladders: [],
      domains: [{ id: 'language', name: 'Language', color: '#3b82f6', sort: 1 }],
      templates: [],
      branches: [],
      activeBranchIds: [],
    };
    installFetch(() => jsonResponse(payload));

    const graph = await getGraph();
    const rung = graph.capabilities[0].rungs[0];

    expect(JSON.stringify(graph)).not.toContain('"pos"');
    expect(Object.keys(rung).sort()).toEqual(['descriptor', 'ladderId']);
  });

  it('serialises a state payload without a pos key', async () => {
    const payload: StatePayload = {
      nodes: {
        'can-decode-hiragana@language/japanese/script': {
          status: 'solid',
          stale: false,
          confirmedAt: '2026-01-01T00:00:00.000Z',
          descriptor: 'reads any hiragana word',
          note: null,
          assessments: [
            {
              specificId: 'language/japanese/script',
              ladderId: 'cefr',
              descriptor: 'reads any hiragana word',
              note: null,
              confirmedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          gaps: [],
        },
      },
      domains: { language: { solid: 1 } },
    };
    installFetch(() => jsonResponse(payload));

    const state = await getState();

    expect(JSON.stringify(state)).not.toContain('"pos"');
  });
});
