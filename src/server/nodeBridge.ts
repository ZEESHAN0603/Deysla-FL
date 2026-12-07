import type { IncomingMessage, ServerResponse } from 'http';

const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024; // 10MB

export interface NodeBridgeOptions {
  maxBodyBytes?: number;
}

type BodyReadResult =
  | { status: 'ok'; buffer: Buffer }
  | { status: 'too_large' }
  | { status: 'aborted' };

function readRequestBodyWithLimit(req: IncomingMessage, maxBodyBytes: number): Promise<BodyReadResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
    };

    const onData = (chunk: Buffer | string) => {
      if (settled) return;
      const bufChunk = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += bufChunk.length;
      if (totalBytes > maxBodyBytes) {
        settled = true;
        chunks.length = 0;
        cleanup();
        req.pause();
        req.on('error', () => {});
        resolve({ status: 'too_large' });
        return;
      }
      chunks.push(bufChunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ status: 'ok', buffer: Buffer.concat(chunks) });
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      cleanup();
      resolve({ status: 'aborted' });
    };

    const onAborted = () => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      cleanup();
      resolve({ status: 'aborted' });
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function sendJsonError(res: ServerResponse, statusCode: number, error: string, closeConnection = false) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  if (closeConnection) {
    res.setHeader('Connection', 'close');
  }
  res.end(JSON.stringify({ success: false, error }));
}

export async function handleNodeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  handler: (request: Request) => Promise<Response>,
  options?: NodeBridgeOptions
) {
  try {
    const maxBodyBytes = options?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
    const protocol = (req.socket as any)?.encrypted ? 'https' : 'http';
    const host = req.headers.host || 'localhost:3000';
    const rawPath = (req as any).originalUrl || req.url || '/';
    const url = new URL(rawPath, `${protocol}://${host}`);

    const headers = new Headers();
    for (const [key, val] of Object.entries(req.headers)) {
      if (Array.isArray(val)) {
        for (const item of val) headers.append(key, item);
      } else if (val !== undefined) {
        headers.set(key, val);
      }
    }

    let bodyBuffer: Buffer | undefined = undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const rawContentLength = req.headers['content-length'];
      if (rawContentLength !== undefined) {
        if (Array.isArray(rawContentLength) || !/^\d+$/.test(rawContentLength.trim())) {
          req.pause();
          req.on('error', () => {});
          sendJsonError(res, 400, 'Invalid Content-Length header.', true);
          return;
        }
        const contentLength = Number(rawContentLength.trim());
        if (!Number.isSafeInteger(contentLength)) {
          req.pause();
          req.on('error', () => {});
          sendJsonError(res, 400, 'Invalid Content-Length header.', true);
          return;
        }
        if (contentLength > maxBodyBytes) {
          req.pause();
          req.on('error', () => {});
          sendJsonError(
            res,
            413,
            `Request payload exceeds maximum allowed size (${Math.round(maxBodyBytes / (1024 * 1024))}MB).`,
            true
          );
          return;
        }
      }

      const bodyResult = await readRequestBodyWithLimit(req, maxBodyBytes);
      if (bodyResult.status === 'too_large') {
        sendJsonError(
          res,
          413,
          `Request payload exceeds maximum allowed size (${Math.round(maxBodyBytes / (1024 * 1024))}MB).`,
          true
        );
        return;
      }
      if (bodyResult.status === 'aborted') {
        if (!res.writableEnded) {
          sendJsonError(res, 400, 'Request stream aborted before completion.', true);
        }
        return;
      }
      bodyBuffer = bodyResult.buffer;
    }

    const webRequest = new Request(url.toString(), {
      method: req.method,
      headers,
      body: bodyBuffer as any,
      // @ts-ignore
      duplex: 'half',
    });

    const webResponse = await handler(webRequest);

    res.statusCode = webResponse.status;
    webResponse.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });

    const arrayBuffer = await webResponse.arrayBuffer();
    res.end(Buffer.from(arrayBuffer));
  } catch (error: any) {
    console.error('Node bridge error:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: error?.message || 'Internal Server Error' }));
  }
}
