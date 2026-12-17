// Cookie session only. Game token revocation stays in SiteAuth.
export async function endCookieSession(base = '') {
  const send = (path, method) => fetch(base + '/api/auth/identity/' + path, {
    method, cache: 'no-store', credentials: base ? 'include' : 'same-origin',
    redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  const result = await send('logout', 'POST');
  if (!result.ok && result.status !== 401) throw Error('Logout failed');
  const session = await send('me', 'GET');
  if (session.status !== 401) throw Error('Session termination unconfirmed');
}
