// Cloudflare Pages Function: 读取已上传的图片 / GIF
// GET /api/get-asset?key=uploads/xxx.png

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

export async function onRequestGet({ request, env }) {
  try {
    const key = new URL(request.url).searchParams.get('key');
    if (!key) return json({ error: 'Missing key parameter' }, 400);

    const { value, metadata } = await env.ASSETS.getWithMetadata(key, { type: 'arrayBuffer' });
    if (!value) return json({ error: 'Asset not found' }, 404);

    const ext = key.split('.').pop();
    const types = {
      jpg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
    };

    return new Response(value, {
      status: 200,
      headers: {
        'Content-Type': metadata?.contentType || types[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}
