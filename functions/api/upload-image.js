// Cloudflare Pages Function: 上传图片 / GIF
// POST /api/upload-image  (multipart/form-data, field: file)

const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    },
  });

export async function onRequestPost({ request, env }) {
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return json({ error: 'No file uploaded' }, 400);

    const mime = file.type || 'application/octet-stream';
    const ext = TYPES[mime];
    if (!ext) {
      return json({ error: 'Unsupported file type', supported: Object.keys(TYPES) }, 400);
    }

    const buf = await file.arrayBuffer();
    if (buf.byteLength > 5 * 1024 * 1024) {
      return json({ error: 'File too large (max 5MB)' }, 400);
    }

    const key = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    await env.ASSETS.put(key, buf, { metadata: { contentType: mime } });

    return json({
      success: true,
      key,
      url: `/api/get-asset?key=${encodeURIComponent(key)}`,
      filename: file.name,
      size: buf.byteLength,
    });
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
