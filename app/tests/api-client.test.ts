import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import {
  ApiClientError,
  addBinding,
  deleteAssessment,
  getBindings,
  getGraph,
  getState,
  putAssessment,
  removeBinding,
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
      regions: [],
    };
    const fetchMock = installFetch(() => jsonResponse(payload));

    const result = await getGraph();

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/graph');
    expect(init).toMatchObject({ cache: 'no-store' });
    expect(init?.method).toBeUndefined();
  });

  it('getState reads /api/state with the binding query', async () => {
    const payload: StatePayload = { binding: 'ja', nodes: {}, regions: {} };
    const fetchMock = installFetch(() => jsonResponse(payload));

    const result = await getState('ja');

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/state?binding=ja');
    expect(init).toMatchObject({ cache: 'no-store' });
  });

  it('getBindings reads /api/bindings and unwraps the list', async () => {
    const bindings = [
      { id: 'global', label: 'Global', kind: 'language', active: true },
    ];
    const fetchMock = installFetch(() => jsonResponse({ bindings }));

    const result = await getBindings();

    expect(result).toEqual(bindings);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/bindings');
  });

  it('putAssessment PUTs the JSON body', async () => {
    const saved = {
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
      ladderId: 'cefr',
      descriptor: 'reads any hiragana word',
      note: 'kept',
      confirmedAt: '2026-01-01T00:00:00.000Z',
    };
    const fetchMock = installFetch(() => jsonResponse(saved));
    const input = {
      capabilityId: 'can-decode-hiragana',
      bindingId: 'ja',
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
      bindingId: 'ja',
      ladderId: 'cefr',
    };

    const result = await deleteAssessment(input);

    expect(result).toEqual({ deleted: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/assessments');
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });

  it('addBinding POSTs the binding id', async () => {
    const payload = {
      binding: { id: 'ja', label: 'Japanese', kind: 'language', active: true },
      added: true,
    };
    const fetchMock = installFetch(() => jsonResponse(payload));

    const result = await addBinding('ja');

    expect(result).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/bindings');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ bindingId: 'ja' });
  });

  it('removeBinding DELETEs the binding path', async () => {
    const fetchMock = installFetch(() =>
      jsonResponse({ bindingId: 'ja', deleted: true }),
    );

    const result = await removeBinding('ja');

    expect(result).toEqual({ bindingId: 'ja', deleted: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/bindings/ja');
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBeUndefined();
  });
});

describe('client errors', () => {
  it('turns a JSON error body into ApiClientError', async () => {
    installFetch(() => jsonResponse({ error: 'Unknown binding "nope"' }, 404));

    const caught = await captureError(() => getState('nope'));

    expect(caught).toBeInstanceOf(ApiClientError);
    const apiError = caught as ApiClientError;
    expect(apiError.status).toBe(404);
    expect(apiError.message).toBe('Unknown binding "nope"');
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
          regionIds: ['language'],
          primaryLadderId: 'cefr',
          rungs: [{ ladderId: 'cefr', descriptor: 'reads any hiragana word' }],
        },
      ],
      edges: [],
      ladders: [],
      regions: [],
    };
    installFetch(() => jsonResponse(payload));

    const graph = await getGraph();
    const rung = graph.capabilities[0].rungs[0];

    expect(JSON.stringify(graph)).not.toContain('"pos"');
    expect(Object.keys(rung).sort()).toEqual(['descriptor', 'ladderId']);
  });

  it('serialises a state payload without a pos key', async () => {
    const payload: StatePayload = {
      binding: 'ja',
      nodes: {
        'can-decode-hiragana': {
          status: 'solid',
          stale: false,
          confirmedAt: '2026-01-01T00:00:00.000Z',
          descriptor: 'reads any hiragana word',
          note: null,
          assessments: [
            {
              bindingId: 'ja',
              ladderId: 'cefr',
              descriptor: 'reads any hiragana word',
              note: null,
              confirmedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          gaps: [],
        },
      },
      regions: { language: { solid: 1 } },
    };
    installFetch(() => jsonResponse(payload));

    const state = await getState('ja');

    expect(JSON.stringify(state)).not.toContain('"pos"');
  });
});
