import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { countRows, makeApp, register, sessionOf, type TestApp } from './helpers.ts';

const DAY_MS = 24 * 60 * 60_000;
let t: TestApp;

beforeEach(async () => {
  t = await makeApp();
});
afterEach(() => t.close());

const login = (phone: string, code = '0000') => t.app.inject({ method: 'POST', url: '/api/auth/login', payload: { phone, code } });

describe('signing in', () => {
  it('the same phone written in three ways is one person', async () => {
    await register(t, '8 921 123-45-67');
    for (const phone of ['+7 (921) 123-45-67', '9211234567']) {
      const response = await login(phone);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ person: { phone: '+79211234567' }, calendar: { slug: null } });
    }
    expect(countRows(t, 'people')).toBe(1);
  });

  it('a code request answers with the normalized phone', async () => {
    const response = await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { phone: '8 (921) 123-45-67' } });
    expect(response.json()).toEqual({ phone: '+79211234567' });
  });

  it.each([
    ['+8 921 123-45-67', '+79211234567'],
    ['+81 90 1234-5678', '+819012345678'],
    ['+34 612 345 678', '+34612345678'],
  ])('%s becomes %s', async (raw, phone) => {
    const response = await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { phone: raw } });
    expect(response.json()).toEqual({ phone });
  });

  it('a broken phone is refused', async () => {
    const response = await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { phone: '12345' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'invalid_phone' } });
  });

  it('a wrong code opens no session', async () => {
    await register(t, '9211234567');
    const before = countRows(t, 'sessions');
    const response = await login('9211234567', '1111');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'wrong_code' } });
    expect(countRows(t, 'sessions')).toBe(before);
  });

  it('an unknown phone with the right code is told to register', async () => {
    const response = await login('9211234567');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'unknown_phone' } });
  });

  it('an absent session is nobody on /api/me and 401 on a private list', async () => {
    const me = await t.app.inject('/api/me');
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ person: null, calendar: null });
    const list = await t.app.inject('/api/my/bookings');
    expect(list.statusCode).toBe(401);
    expect(list.json()).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('a session lives 30 days and then expires', async () => {
    const cookies = sessionOf(await register(t, '9211234567'));
    t.clock.now += 30 * DAY_MS - 1;
    expect((await t.app.inject({ url: '/api/my/bookings', cookies })).statusCode).toBe(200);
    t.clock.now += 1;
    expect((await t.app.inject({ url: '/api/my/bookings', cookies })).statusCode).toBe(401);
    expect((await t.app.inject({ url: '/api/me', cookies })).json()).toEqual({ person: null, calendar: null });
  });

  it('logout ends the session on the server', async () => {
    const cookies = sessionOf(await register(t, '9211234567'));
    const response = await t.app.inject({ method: 'POST', url: '/api/auth/logout', cookies });
    expect(response.statusCode).toBe(204);
    expect((await t.app.inject({ url: '/api/me', cookies })).json()).toMatchObject({ person: null });
  });

  it('the cookie is closed to scripts, secure only over https, and only a hash is stored', async () => {
    const plain = (await register(t, '9211234567')).cookies[0];
    expect(plain).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 2_592_000 });
    expect(plain?.secure).toBeUndefined();
    const secure = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-forwarded-proto': 'https' },
      payload: { phone: '9211234567', code: '0000' },
    });
    expect(secure.cookies[0]?.secure).toBe(true);
    const stored = t.db.prepare<[string], { total: number }>('SELECT COUNT(*) AS total FROM sessions WHERE token_hash = ?');
    expect(stored.get(plain?.value ?? '')?.total).toBe(0);
  });
});

describe('the whole server', () => {
  it('malformed JSON is 400', async () => {
    const response = await t.app.inject({
      method: 'POST',
      url: '/api/auth/code',
      headers: { 'content-type': 'application/json' },
      payload: '{"phone":',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'invalid_input' } });
  });

  it('an unexpected failure is 500 without details', async () => {
    t.db.exec('DROP TABLE sessions');
    const response = await t.app.inject({ url: '/api/me', cookies: { okoshko_session: 'x' } });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: { code: 'internal', message: 'Что-то сломалось. Попробуйте ещё раз.' } });
  });

  it('health answers with security headers and an unknown api path is 404', async () => {
    const health = await t.app.inject('/api/health');
    expect(health.json()).toEqual({ ok: true });
    expect(health.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'x-frame-options': 'DENY',
    });
    const unknown = await t.app.inject('/api/nothing');
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: { code: 'not_found' } });
  });
});
