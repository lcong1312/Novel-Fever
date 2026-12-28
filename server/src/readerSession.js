import {assert, hash} from './utils.js';

const publicHost = 'doctruyen.nexflow.click';
const local = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
const host = req => (req.get('host') || '').toLowerCase();

export function isReaderHost(req) {
  return host(req) === publicHost || local.test(host(req));
}

// Use the actual Host, not a client-selected X-Forwarded-Host. TLS terminates at the tunnel.
const secure = req => host(req) === publicHost;
const name = req => (secure(req) ? '__Host-reader' : 'reader-local');

export function checkReaderRequest(req) {
  const expected = (secure(req) ? 'https://' : 'http://') + host(req);
  const origin = req.get('origin');
  const site = req.get('sec-fetch-site');
  assert(
    isReaderHost(req) &&
      req.get('x-reader') === '1' &&
      (!site || site === 'same-origin') &&
      (origin === expected || (!origin && req.method === 'GET')) &&
      (req.method === 'GET' || req.is('application/json')),
    403,
    'Yêu cầu phải đến từ trang đọc truyện.',
  );
}

export function writeReaderCookie(req, res, value) {
  const options = {path: '/', httpOnly: true, secure: secure(req), sameSite: 'strict'};
  if (value) res.cookie(name(req), value, options);
  else res.clearCookie(name(req), options);
}

// Web sessions have a separate namespace and can never authenticate mobile or admin API calls.
export const readerHash = value => hash('reader:' + value);

export function readerSessionHash(req) {
  checkReaderRequest(req);
  const prefix = name(req) + '=';
  const values = (req.get('cookie') || '')
    .split(';')
    .map(pair => pair.trim())
    .filter(pair => pair.startsWith(prefix));
  if (values.length !== 1) return;
  const value = values[0].slice(prefix.length);
  if (/^[a-zA-Z0-9_-]{43}$/.test(value)) return readerHash(value);
}
