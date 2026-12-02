import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, resolveRequestPath } from '../server.js';

function rawGet(base, rawPath) {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CODE_BASE_DIR = path.resolve(__dirname, '..');

let server;
let baseUrl;

before(async () => {
  server = createServer(CODE_BASE_DIR);
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('resolveRequestPath rejects sibling prefix traversal and malformed URIs', () => {
  const root = path.resolve('/srv/ghostlab/code_base');
  const siblingAttempt = resolveRequestPath('/../code_base_secret/secret.txt', root);
  assert.equal(siblingAttempt.status, 403);

  const nullByteAttempt = resolveRequestPath('/index.html%00.js', root);
  assert.equal(nullByteAttempt.status, 403);

  const malformedAttempt = resolveRequestPath('/%E0%A4%A', root);
  assert.equal(malformedAttempt.status, 400);

  const validRoot = resolveRequestPath('/?utm_source=test', root);
  assert.equal(validRoot.status, 200);
  assert.equal(validRoot.filePath, path.join(root, 'index.html'));
});

test('GET / returns index.html with HTML content type', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/html/);
  const body = await res.text();
  assert.match(body, /GhostLab/i);
});

test('GET static assets returns matching MIME types', async () => {
  const cssRes = await fetch(`${baseUrl}/styles.css?v=1`);
  assert.equal(cssRes.status, 200);
  assert.match(cssRes.headers.get('content-type') || '', /text\/css/);

  const jsRes = await fetch(`${baseUrl}/app.js`);
  assert.equal(jsRes.status, 200);
  assert.match(jsRes.headers.get('content-type') || '', /application\/javascript/);
});

test('GET extensionless unknown route falls back to SPA index.html', async () => {
  const res = await fetch(`${baseUrl}/atelier/archive`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/html/);
});

test('GET missing file with extension returns 404', async () => {
  const res = await fetch(`${baseUrl}/does-not-exist.js`);
  assert.equal(res.status, 404);
});

test('GET traversal path returns 403 over raw HTTP wire', async () => {
  const encodedTraversal = await rawGet(baseUrl, '/%2e%2e/README.md');
  assert.equal(encodedTraversal.status, 403);

  const backslashTraversal = await rawGet(baseUrl, '/..%5cREADME.md');
  assert.equal(backslashTraversal.status, 403);

  const plainTraversal = await rawGet(baseUrl, '/../README.md');
  assert.equal(plainTraversal.status, 403);
});

test('HEAD / returns headers without body and GET malformed encoding returns 400', async () => {
  const headRes = await fetch(`${baseUrl}/`, { method: 'HEAD' });
  assert.equal(headRes.status, 200);
  assert.match(headRes.headers.get('content-type') || '', /text\/html/);
  assert.equal(await headRes.text(), '');

  const badEncoding = await rawGet(baseUrl, '/%E0%A4%A');
  assert.equal(badEncoding.status, 400);

  const postRes = await fetch(`${baseUrl}/`, { method: 'POST' });
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('allow'), 'GET, HEAD');
});
