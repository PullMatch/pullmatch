import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { createWelcomeIssue } from '../github.ts';

type FetchLike = typeof fetch;
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('createWelcomeIssue', () => {
  it('creates a welcome issue with onboarding guidance', async () => {
    let capturedUrl = '';
    let capturedBody = '';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body);
      return new Response(JSON.stringify({ id: 123 }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }) as FetchLike;

    await createWelcomeIssue(undefined, 'acme/repo', { appId: '', privateKey: '', fallbackToken: 'token' });
    assert.ok(capturedUrl.includes('/repos/acme/repo/issues'));
    const payload = JSON.parse(capturedBody) as { title: string; body: string };
    assert.equal(payload.title, 'Welcome to PullMatch');
    assert.ok(payload.body.includes('<!-- pullmatch-welcome -->'));
    assert.ok(payload.body.includes('.pullmatch.yml'));
    assert.ok(payload.body.includes('docs/getting-started.md'));
    assert.ok(payload.body.includes('docs/configuration.md'));
  });

  it('throws when GitHub returns an error', async () => {
    globalThis.fetch = (async () => new Response('forbidden', { status: 403 })) as FetchLike;

    await assert.rejects(
      () => createWelcomeIssue(undefined, 'acme/repo', { appId: '', privateKey: '', fallbackToken: 'token' }),
      /GitHub API error 403 posting welcome issue/
    );
  });
});
