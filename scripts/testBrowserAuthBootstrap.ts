import assert from 'node:assert/strict';

const entries = new Map<string, string>();
const browser = new EventTarget() as EventTarget & {navigator: {onLine: boolean}};
browser.navigator = { onLine: true };
const storage = {
  getItem: (key: string) => entries.get(key) ?? null,
  setItem: (key: string, value: string) => { entries.set(key, value); },
  removeItem: (key: string) => { entries.delete(key); },
  clear: () => { entries.clear(); },
};
Object.assign(browser, { localStorage: storage, location: { protocol: 'http:', origin: 'http://localhost' } });
Object.defineProperty(globalThis, 'window', { value: browser, configurable: true });

const requests: Array<{ url: string; options?: RequestInit; respond: (value: Response) => void; reject: (reason: Error) => void }> = [];
globalThis.fetch = (url, options) => new Promise<Response>((respond, reject) => requests.push({ url: String(url), options, respond, reject }));
const { auth, onAuthStateChanged, signInAsGuest } = await import('../src/lib/firebase');
const { safeLocalStorage } = await import("../src/utils/safeStorage");
const Auth = auth.constructor as new () => typeof auth;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const cachedUser = { uid: 'example-member', email: 'member@example.test', isGuest: false };
const guest = { uid: 'example-guest', email: null, isGuest: true };
const tokenKey = 'fire_keeper_auth_token';
const userKey = 'fire_keeper_user';
function seed(token: string, user = cachedUser) {
  entries.set(tokenKey, token);
  entries.set(userKey, JSON.stringify(user));
}
function checkBootstrap(token?: string) {
  const request = requests.shift();
  assert.ok(request);
  assert.equal(request.url, '/api/auth/me');
  assert.equal(request.options?.credentials, 'include');
  assert.equal(new Headers(request.options?.headers).get('authorization'), token ? 'Bearer ' + token : null);
  return request;
}

const anonymous = checkBootstrap();
const anonymousStates: Array<string | null> = [];
onAuthStateChanged(auth, user => anonymousStates.push(user?.uid ?? null));
onAuthStateChanged(auth, () => {});
assert.deepEqual(requests, [], 'multiple subscriptions share a single optional request');
anonymous.respond(Response.json({ authenticated: false, user: null }));
await tick();
assert.deepEqual(anonymousStates, [null]);

seed('expired-token');
const expired = new Auth();
const expiredStates: Array<string | null> = [];
onAuthStateChanged(expired, user => expiredStates.push(user?.uid ?? null));
assert.equal(expired.currentUser, null, 'an unchecked cached identity cannot enable protected reads');
checkBootstrap('expired-token').respond(Response.json({ authenticated: false, user: null }));
await tick();
assert.deepEqual(expiredStates, [null]);
assert.equal(entries.has(tokenKey), false);
assert.deepEqual(requests, [], 'no automatic guest session is created');

for (const scenario of [
  { token: 'member-session', user: cachedUser, hasCache: true },
  { token: 'guest-session', user: guest, hasCache: true },
  { token: 'cookie-session', user: cachedUser, hasCache: false },
]) {
  safeLocalStorage.clear();
  if (scenario.hasCache) seed(scenario.token, scenario.user);
  const instance = new Auth();
  assert.equal(instance.currentUser, null);
  const seen: Array<string | null> = [];
  onAuthStateChanged(instance, user => seen.push(user?.uid ?? null));
  checkBootstrap(scenario.hasCache ? scenario.token : undefined)
    .respond(Response.json({ authenticated: true, token: scenario.token, user: scenario.user }));
  await tick();
  assert.deepEqual(seen, [null, scenario.user.uid]);
  assert.equal(instance.currentUser?.isGuest, scenario.user.isGuest);
  assert.equal(await instance.currentUser?.getIdToken(), scenario.token);
}

seed('local-offline');
browser.navigator.onLine = false;
const offline = new Auth();
checkBootstrap('local-offline').reject(new TypeError('offline'));
await tick();
assert.equal(offline.currentUser?.uid, cachedUser.uid, 'preserve local history if browser is offline');
browser.navigator.onLine = true;
browser.dispatchEvent(new Event('online'));
checkBootstrap('local-offline').respond(Response.json({ authenticated: false, user: null }));
await tick();
assert.equal(offline.currentUser, null, 'reconnection revalidates the local identity');
assert.equal(entries.has(tokenKey), false);

const waitForRetry = () => new Promise<void>(resolve => setTimeout(resolve, 850));

seed('recoverable');
const recovering = new Auth();
checkBootstrap('recoverable').respond(new Response(null, { status: 503 }));
await tick();
assert.equal(recovering.currentUser, null, 'a 503 never authenticates cached identity');
assert.equal(entries.get(tokenKey), 'recoverable');
await waitForRetry();
checkBootstrap('recoverable').respond(Response.json({ authenticated: true, token: 'recoverable', user: cachedUser }));
await tick();
assert.equal(recovering.currentUser?.uid, cachedUser.uid, 'a valid session recovers without refresh');

seed('still-unavailable');
const unavailable = new Auth();
checkBootstrap('still-unavailable').respond(new Response(null, { status: 503 }));
await tick();
await waitForRetry();
checkBootstrap('still-unavailable').respond(new Response(null, { status: 503 }));
await tick();
await waitForRetry();
assert.deepEqual(requests, [], 'persistent failures get at most one automatic retry');
assert.equal(unavailable.currentUser, null);
assert.equal(entries.get(tokenKey), 'still-unavailable');

seed('retry-then-sign-out');
const signingOut = new Auth();
checkBootstrap('retry-then-sign-out').respond(new Response(null, { status: 503 }));
await tick();
signingOut.setSession(null);
await waitForRetry();
assert.deepEqual(requests, [], 'a pending retry cannot outlive explicit sign-out');
assert.equal(entries.has(tokenKey), false);

seed('old');
const racing = new Auth();
const old = checkBootstrap('old');
racing.setSession({ token: 'new', user: guest });
old.respond(Response.json({ authenticated: false, user: null }));
await tick();
assert.equal(await racing.currentUser?.getIdToken(), 'new', 'late lookup cannot overwrite an explicit sign-in');
assert.equal(entries.get(tokenKey), 'new');
assert.deepEqual(requests, []);

auth.setSession({ token: 'current-member', user: cachedUser });
assert.equal((await signInAsGuest()).user.uid, cachedUser.uid);
assert.equal(requests.length, 0, 'a landing trial CTA does not create a guest over a member');

auth.setSession(null);
const guestPending = signInAsGuest();
await tick();
const request = requests.shift();
assert.equal(request?.url, '/api/auth/guest');
auth.setSession({ token: 'member-during-guest', user: cachedUser });
request?.respond(Response.json({ token: 'late-guest-token', user: guest }));
assert.equal((await guestPending).user.uid, cachedUser.uid);
assert.equal(entries.get(tokenKey), 'member-during-guest', 'a late Guest response cannot replace a member');

console.log('Auth bootstrap: anonymous, expired, member, Guest, cookie, offline/reconnect, temporary outage recovery, and session races passed.');
