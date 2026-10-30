import { createServer } from 'node:http';
import { handle } from './domain.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');

const server = createServer(async (req, res) => {
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 65536) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'PAYLOAD_TOO_LARGE' } }));
        return;
      }
    }

    const result = await handle({
      method: req.method ?? 'GET',
      url: req.url ?? '/',
      headers: req.headers,
      body
    });

    res.writeHead(result.status, {
      'Content-Type': 'application/json',
      ...result.headers
    });
    res.end(JSON.stringify(result.body));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR' } }));
  }
});

server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address === 'object') {
    console.log(JSON.stringify({ port: address.port }));
  }
});

process.on('SIGTERM', () => {
  server.close();
});
