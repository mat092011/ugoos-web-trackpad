import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FakeAdapter } from './fake-adapter.js';

const assets = new Map([
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/style.css', 'style.css', 'text/css; charset=utf-8'],
  ['/manrope.woff2', 'manrope.woff2', 'font/woff2'],
  ['/manrope-bold.woff2', 'manrope-bold.woff2', 'font/woff2'],
  ['/manrope-extra.woff2', 'manrope-extra.woff2', 'font/woff2'],
  ['/app.js', 'app.js', 'text/javascript; charset=utf-8'],
  ['/receiver.css', 'receiver.css', 'text/css; charset=utf-8'],
  ['/receiver.js', 'receiver.js', 'text/javascript; charset=utf-8'],
  ['/connection.js', 'connection.js', 'text/javascript; charset=utf-8'],
  ['/controls.js', 'controls.js', 'text/javascript; charset=utf-8'],
  ['/touch-gestures.js', 'touch-gestures.js', 'text/javascript; charset=utf-8'],
  ['/tv', 'tv.html', 'text/html; charset=utf-8'],
  ['/tv.js', 'tv.js', 'text/javascript; charset=utf-8'],
  ['/tv.css', 'tv.css', 'text/css; charset=utf-8'],
].map(([path, file, type]) => {
  const data = readFileSync(new URL('./web/' + file, import.meta.url), type === 'font/woff2' ? null : 'utf8');
  // The APK serves this same page directly. Only the simulator has pairing and an event log.
  return [path, { type, data: path === '/' ? data.replace('data-mode="tv"', 'data-mode="preview"') : data }];
}));

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

class InputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readCommand(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new InputError(415, 'Send a JSON object.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 1024) throw new InputError(413, 'Command is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Invalid JSON follows the same error path as a non-object. */ }
  throw new InputError(400, 'Send a JSON object.');
}

function validDelta(value) {
  return Number.isInteger(value) && Math.abs(value) <= 32767;
}

export function createTrackpadServer(adapter = new FakeAdapter()) {
  const paired = new Map();
  let nextDevice = 1;
  return createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const address = req.socket.localAddress + ':' + req.socket.localPort;
    if (req.headers.host !== address) return json(res, 403, { error: 'Open the printed IP address.' });
    if (req.headers.origin && req.headers.origin !== 'http://' + address) {
      return json(res, 403, { error: 'Open the touchpad page directly.' });
    }
    const asset = assets.get(req.url);
    if (req.method === 'GET' && asset) {
      res.writeHead(200, { 'Content-Type': asset.type });
      return res.end(asset.data);
    }

    const token = /(?:^|;\s*)ugoos_pair=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    const device = paired.get(token);
    try {
      if (req.method === 'POST' && req.url === '/api/pair') {
        const command = await readCommand(req);
        if (Object.keys(command).length) throw new InputError(400, 'Pair with an empty object.');
        if (device) return json(res, 200, { device });
        const newToken = randomBytes(24).toString('hex');
        const newDevice = nextDevice++;
        if (paired.size >= 512) paired.delete(paired.keys().next().value);
        paired.set(newToken, newDevice);
        res.setHeader('Set-Cookie', 'ugoos_pair=' + newToken + '; Path=/api; HttpOnly; SameSite=Strict');
        return json(res, 200, { device: newDevice });
      }

      const readEvents = req.method === 'GET' && req.url === '/api/events';
      const readStatus = req.method === 'GET' && req.url === '/api/status';
      const move = req.method === 'POST' && req.url === '/api/move';
      const input = req.method === 'POST' && req.url.startsWith('/api/input/');
      const unpair = req.method === 'POST' && req.url === '/api/unpair';
      if (!readEvents && !readStatus && !move && !input && !unpair) return json(res, 404, { error: 'Unknown route.' });
      if (readStatus && !device) {
        res.writeHead(204);
        return res.end();
      }
      if (!device) return json(res, 403, { error: 'Pair this browser first.' });
      if (input || unpair) {
        if (req.headers['x-trackpad'] !== '1') return json(res, 403, { error: 'Use the trackpad page.' });
        if (req.headers['transfer-encoding'] || (req.headers['content-length'] ?? '0') !== '0') {
          return json(res, 400, { error: 'Send a bodyless command.' });
        }
      }
      if (unpair) {
        paired.delete(token);
        res.writeHead(204, { 'Set-Cookie': 'ugoos_pair=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0' });
        return res.end();
      }
      res.setHeader('X-Trackpad-Device', device);
      if (input || readStatus) {
        const code = input ? adapter.command(device, req.url.slice('/api/input/'.length)) : 204;
        if (code === 204) res.setHeader('X-Trackpad-State', adapter.state());
        res.writeHead(code);
        return res.end();
      }
      if (readEvents) return json(res, 200, { device, events: adapter.recent() });

      const command = await readCommand(req);
      if (Object.keys(command).length !== 2 || !validDelta(command.dx) || !validDelta(command.dy)) {
        throw new InputError(400, 'Send integer dx and dy between -32767 and 32767.');
      }
      res.writeHead(adapter.move(device, command.dx, command.dy) ?? 204);
      res.end();
    } catch (error) {
      if (error instanceof InputError) return json(res, error.status, { error: error.message });
      if (!res.destroyed) json(res, 500, { error: 'Could not process the request.' });
    }
  });
}

function allowedBindAddress(host) {
  if (host === '127.0.0.1') return true;
  if (!isIPv4(host)) return false;
  const [a, b] = host.split('.').map(Number);
  const privateAddress = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  return privateAddress && Object.values(networkInterfaces()).flat().some(entry => entry?.address === host);
}

function createInstallerServer() {
  const apk = readFileSync(new URL('./receiver/dist/WiFiTrackpad.apk', import.meta.url));
  return createServer((req, res) => {
    if (req.headers.host !== req.socket.localAddress + ':' + req.socket.localPort ||
        !['GET', 'HEAD'].includes(req.method)) return json(res, 403, { error: 'Use the printed download address.' });
    if (req.url === '/') {
      res.writeHead(302, { Location: '/WiFiTrackpad.apk' });
      return res.end();
    }
    if (req.url !== '/WiFiTrackpad.apk') return json(res, 404, { error: 'Unknown download.' });
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="WiFiTrackpad.apk"',
      'Content-Length': apk.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : apk);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string', default: '8765' },
    installer: { type: 'boolean', default: false },
  } });
  const port = Number(values.port);
  if (!allowedBindAddress(values.host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Use --host with a private IPv4 address assigned to this computer and --port with a port from 1 to 65535.');
    process.exitCode = 1;
  } else {
    const server = values.installer ? createInstallerServer() : createTrackpadServer();
    server.on('error', error => {
      console.error(error.message);
      process.exitCode = 1;
    });
    server.listen(port, values.host, () => console.log((values.installer ? 'TV installer' : 'Touchpad') + ' available at http://' + values.host + ':' + port + '/'));
  }
}
