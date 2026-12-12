// Synthetic fixture traffic. Never combined with a real device capture.
export function demoLog(): Buffer {
  const rows: string[] = [];
  const routes = [
    ['GET', '/v1/users/me', 200, 42], ['GET', '/v1/projects?limit=20', 200, 128],
    ['POST', '/v1/auth/refresh', 200, 86], ['GET', '/v1/notifications', 200, 64],
    ['PUT', '/v1/users/me/preferences', 204, 172], ['GET', '/v1/projects/prj_8f2/activity', 200, 213],
    ['GET', '/v1/assets/missing.png', 404, 38], ['DELETE', '/v1/sessions/expired', 204, 56],
    ['PATCH', '/v1/tasks/tsk_104', 200, 119], ['GET', '/v1/analytics/overview', 500, 804],
    ['POST', '/v1/orders', 201, 148], ['GET', '/v1/workspaces', 200, 93]
  ] as const;
  const line = (s: string, tid: number, tag = 'OkHttp', index = 0) => rows.push(`12-03 10:${String(24 + Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}.284  18421  ${tid} I ${tag}: ${s}\n`);
  for (let n = 0; n < 36; n++) {
    const [method, path, status, duration] = routes[n % routes.length]; const url = `https://api.northstar.dev${path}`; const tid = 200 + n;
    const payload = status >= 400 ? { error: { code: status === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR', message: status === 404 ? 'The requested asset could not be found.' : 'Analytics is temporarily unavailable.', request_id: `req_${n}c8f` } } : path === '/v1/orders' ? { id: 'ord_1042', status: 'confirmed', items: [{ product_id: 'prod_42', name: 'Studio headphones', quantity: 1, price: 129.00 }], total: 129.00, currency: 'USD', created_at: '2026-12-03T08:24:10Z' } : { data: { id: 'usr_a8f2', name: 'Alex Morgan', email: 'alex@example.test', role: 'developer', workspace: 'Northstar', preferences: { theme: 'dark', notifications: true } }, meta: { request_id: `req_${n}c8f`, version: '2026-12' } };
    const emit = (s: string) => line(s, tid, n % 5 === 0 ? 'HttpClient' : 'OkHttp', n);
    if (n % 5 === 0) {
      emit(`REQUEST: ${url}`); emit(`METHOD: ${method}`); emit('COMMON HEADERS'); emit('-> Accept: application/json'); emit('-> Authorization: [redacted]');
      emit(`RESPONSE: ${status} ${status < 400 ? 'OK' : 'Error'}`); emit(`FROM: ${url}`); emit('COMMON HEADERS'); emit('-> Content-Type: application/json'); emit('BODY START');
      JSON.stringify(payload, null, 2).split('\n').forEach(emit); emit('BODY END');
    } else {
      emit(`--> ${method} ${url}`); emit('Accept: application/json'); emit('Authorization: [redacted]'); emit('User-Agent: Northstar/2.4.0 (Android 15)');
      if (['POST', 'PUT', 'PATCH'].includes(method)) { emit('Content-Type: application/json'); emit(''); emit(JSON.stringify({ product_id: 'prod_42', quantity: 1 })); }
      emit(`--> END ${method}`); emit(`<-- ${status} ${status === 201 ? 'Created' : status === 204 ? 'No Content' : status < 400 ? 'OK' : 'Error'} ${url} (${duration}ms)`);
      emit('Content-Type: application/json; charset=utf-8'); emit(`X-Request-Id: req_${n}c8f`); emit('Cache-Control: no-cache'); emit('Server: cloudflare');
      if (status !== 204) { emit(''); JSON.stringify(payload, null, 2).split('\n').forEach(emit); }
      emit(`<-- END HTTP (${duration + 12}ms, ${status === 204 ? 0 : Buffer.byteLength(JSON.stringify(payload))}-byte body)`);
    }
  }
  return Buffer.from(rows.join(''));
}
