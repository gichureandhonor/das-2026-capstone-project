import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketingServer } from '../src/server.js';

describe('security headers', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createTicketingServer({ authSecret: 'test-secret-test-secret' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const check = (response) => {
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    const policy = response.headers.get('content-security-policy');
    assert.ok(policy.includes("script-src 'self'"));
    assert.ok(!policy.includes('unsafe-inline'));
  };

  it('sets the headers on an API answer', async () => {
    check(await fetch(`${baseUrl}/health`));
  });

  it('sets the headers on an error answer', async () => {
    check(await fetch(`${baseUrl}/api/nope`));
  });

  it('sets the headers on a web page', async () => {
    check(await fetch(`${baseUrl}/`));
  });
});
