import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_PORT = 5175;

export const MIME_TYPES = {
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

/**
 * Safely resolve an incoming URL path to a file inside rootDir.
 * Guards against malformed percent-encoding, null bytes, and sibling-prefix traversal.
 */
export function resolveRequestPath(rawUrl = '/', rootDir = __dirname) {
  const urlWithoutQuery = String(rawUrl).split('?')[0].split('#')[0];

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(urlWithoutQuery);
  } catch {
    return { status: 400, error: 'Bad Request' };
  }

  if (decodedPath.includes('\0')) {
    return { status: 403, error: 'Forbidden' };
  }

  const normalizedSlashes = decodedPath.replace(/\\/g, '/');
  const trimmedLeading = normalizedSlashes.replace(/^\/+/, '');
  const targetSegment = trimmedLeading === '' ? 'index.html' : trimmedLeading;

  const resolvedRoot = path.resolve(rootDir);
  const resolvedPath = path.resolve(resolvedRoot, targetSegment);
  const rel = path.relative(resolvedRoot, resolvedPath);

  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return { status: 403, error: 'Forbidden' };
  }

  return { status: 200, filePath: resolvedPath, resolvedRoot };
}

/**
 * Create the static and SPA-fallback HTTP server for GhostLab.
 */
export function createServer(rootDir = __dirname) {
  const resolvedRoot = path.resolve(rootDir);

  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Allow': 'GET, HEAD'
      });
      res.end('Method Not Allowed');
      return;
    }

    const resolution = resolveRequestPath(req.url || '/', resolvedRoot);
    if (resolution.status !== 200) {
      res.writeHead(resolution.status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(resolution.error);
      return;
    }

    let filePath = resolution.filePath;

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        // SPA Fallback: if not found and doesn't have an extension, return index.html
        if (!path.extname(filePath)) {
          filePath = path.join(resolvedRoot, 'index.html');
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
        if (method === 'HEAD') {
          res.end();
        } else {
          res.end(content);
        }
      });
    });
  });
}

/**
 * Start the HTTP server on the configured port (PORT env var or DEFAULT_PORT).
 */
export function startServer(port = Number.parseInt(process.env.PORT || '', 10) || DEFAULT_PORT) {
  const server = createServer(__dirname);
  server.listen(port, () => {
    const address = server.address();
    const activePort = typeof address === 'object' && address ? address.port : port;
    console.log(`GhostLab Academic Invention Atelier Server running at:`);
    console.log(`  Local URL: http://localhost:${activePort}/`);
    console.log(`  Direct file mode also supported by opening index.html directly.`);
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}
