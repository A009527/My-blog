// Cloudflare Pages Function: 文章列表 / 删除
// GET  /api/posts          -> 列出所有文章
// DELETE /api/posts?id=xxx -> 删除文章

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    },
  });

export async function onRequestGet({ env }) {
  try {
    const list = await env.POSTS.list({ prefix: 'posts/' });
    const posts = [];
    for (const key of list.keys) {
      const raw = await env.POSTS.get(key.name);
      if (!raw) continue;
      try {
        posts.push(JSON.parse(raw));
      } catch (e) {}
    }
    posts.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return json({ success: true, posts });
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'Missing id parameter' }, 400);
    await env.POSTS.delete(`posts/${id}.json`);
    return json({ success: true, message: 'Post deleted' });
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
