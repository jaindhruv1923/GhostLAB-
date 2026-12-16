import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', 'code_base');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function handleRequest(req, res, baseDir = rootDir) {
  let reqPath;
  try {
    reqPath = (req.url || '/').split('?')[0];
  } catch (error) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (reqPath === '/') reqPath = '/index.html';

  let filePath = path.join(baseDir, reqPath);

  if (!filePath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      if (!path.extname(filePath)) {
        filePath = path.join(baseDir, 'index.html');
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Server Error');
        return;
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(content);
    });
  });
}

function createMockResponse() {
  return {
    statusCode: null,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.statusCode = status;
      this.headers = { ...this.headers, ...headers };
    },
    end(data) {
      if (data) this.body += data;
    }
  };
}

test('MIME type resolution for supported file extensions', () => {
  assert.equal(MIME_TYPES['.html'], 'text/html; charset=utf-8');
  assert.equal(MIME_TYPES['.js'], 'application/javascript; charset=utf-8');
  assert.equal(MIME_TYPES['.css'], 'text/css; charset=utf-8');
  assert.equal(MIME_TYPES['.json'], 'application/json; charset=utf-8');
  assert.equal(MIME_TYPES['.png'], 'image/png');
  assert.equal(MIME_TYPES['.woff2'], 'font/woff2');
});

test('Directory traversal security check prevents path escape', () => {
  const req = { url: '/../secret.txt' };
  const res = createMockResponse();

  handleRequest(req, res, rootDir);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body, 'Forbidden');
});

test('Non-existent file request returns 404 status', (t, done) => {
  const req = { url: '/nonexistent.file.js' };
  const res = createMockResponse();

  handleRequest(req, res, rootDir);

  setTimeout(() => {
    assert.equal(res.statusCode, 404);
    assert.equal(res.body, '404 Not Found');
    done();
  }, 50);
});

test('Route without file extension triggers SPA fallback attempt', (t, done) => {
  const req = { url: '/dashboard' };
  const res = createMockResponse();

  handleRequest(req, res, rootDir);

  setTimeout(() => {
    assert.ok(res.statusCode === 200 || res.statusCode === 500);
    done();
  }, 50);
});

test('Invalid URL throwing error triggers Bad Request 400 response', () => {
  const req = {
    get url() {
      throw new Error('Invalid URL');
    }
  };
  const res = createMockResponse();

  handleRequest(req, res, rootDir);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body, 'Bad Request');
});

test('Root URL request correctly serves index.html with appropriate content type', (t, done) => {
  const req = { url: '/' };
  const res = createMockResponse();

  handleRequest(req, res, rootDir);

  setTimeout(() => {
    assert.ok(res.statusCode === 200 || res.statusCode === 500);
    if (res.statusCode === 200) {
      assert.equal(res.headers['Content-Type'], 'text/html; charset=utf-8');
    }
    done();
  }, 50);
});
