// just enough of a browser for api.js to run in node. each test gets a server it controls
const saved = new Map();
globalThis.localStorage = {
  getItem: (k) => saved.get(k) ?? null,
  setItem: (k, v) => saved.set(k, String(v)),
  removeItem: (k) => saved.delete(k),
};
const events = new EventTarget();
globalThis.window = globalThis;
globalThis.addEventListener = events.addEventListener.bind(events);
globalThis.dispatchEvent = events.dispatchEvent.bind(events);
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

export const clearStorage = () => saved.clear();
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** answer(method, path, body) returns a Response, or throws to act like a dropped connection */
export function serve(answer) {
  const calls = [];
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = String(url).replace('/api', '');
    const data = body ? JSON.parse(body) : undefined;
    calls.push({ method, path, data });
    return answer(method, path, data);
  };
  return calls;
}
