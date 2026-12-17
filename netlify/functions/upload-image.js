import { connectLambda, getStore } from '@netlify/blobs';

const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

export const handler = async (event, context) => {
  connectLambda(event);
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    const contentType = event.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Content-Type must be multipart/form-data' }),
      };
    }

    const boundary = contentType.split('boundary=')[1];
    if (!boundary) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Missing boundary' }),
      };
    }

    const body = Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8');
    const parts = parseMultipart(body, boundary);

    const file = parts.find((p) => p.name === 'file');
    if (!file) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'No file uploaded' }),
      };
    }

    const mimeType = file.contentType;
    const ext = IMAGE_TYPES[mimeType];
    if (!ext) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'Unsupported file type',
          supported: Object.keys(IMAGE_TYPES),
        }),
      };
    }

    if (file.data.length > 5 * 1024 * 1024) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'File too large (max 5MB)' }),
      };
    }

    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    const key = `uploads/${timestamp}-${random}.${ext}`;

    const store = getStore('tech-blog-assets');
    await store.set(key, file.data, { contentType: mimeType });

    const url = `/.netlify/functions/get-asset?key=${encodeURIComponent(key)}`;

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        key,
        url,
        filename: file.filename,
        size: file.data.length,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message }),
    };
  }
};

function parseMultipart(buffer, boundary) {
  const parts = [];
  const delimiter = Buffer.from(`--${boundary}`);
  const endDelimiter = Buffer.from(`--${boundary}--`);

  let pos = buffer.indexOf(delimiter);
  if (pos === -1) return parts;
  pos += delimiter.length;

  while (pos < buffer.length) {
    const nextPos = buffer.indexOf(delimiter, pos);
    const endPos = nextPos === -1 ? buffer.indexOf(endDelimiter, pos) : nextPos;

    if (endPos === -1) break;

    const chunk = buffer.subarray(pos, endPos);
    const headerEnd = chunk.indexOf('\r\n\r\n');

    if (headerEnd !== -1) {
      const headers = chunk.subarray(0, headerEnd).toString('utf8');
      const data = chunk.subarray(headerEnd + 4, chunk.length - 2);

      const nameMatch = headers.match(/name="([^"]+)"/);
      const filenameMatch = headers.match(/filename="([^"]+)"/);
      const typeMatch = headers.match(/Content-Type:\s*([^\r\n]+)/);

      parts.push({
        name: nameMatch ? nameMatch[1] : 'unknown',
        filename: filenameMatch ? filenameMatch[1] : 'unknown',
        contentType: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
        data,
      });
    }

    pos = endPos + delimiter.length;
    if (buffer.subarray(endPos, endPos + endDelimiter.length).equals(endDelimiter)) break;
  }

  return parts;
}
