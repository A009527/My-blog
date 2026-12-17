// Cloudflare Pages Function: 新建 / 更新文章
// POST /api/save-post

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
    const body = await request.json();
    const { id: editId, title, date, tags, description, content } = body;

    if (!title || !content) return json({ error: 'Missing title or content' }, 400);

    const slug = String(title)
      .toLowerCase()
      .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
      .replace(/^-|-$/g, '');

    const id = editId || `${slug}-${Date.now()}`;

    let createdAt = new Date().toISOString();
    if (editId) {
      const raw = await env.POSTS.get(`posts/${editId}.json`);
      if (raw) {
        try {
          const old = JSON.parse(raw);
          if (old.createdAt) createdAt = old.createdAt;
        } catch (e) {}
      }
    }

    const post = {
      id,
      title,
      date: date || new Date().toISOString().split('T')[0],
      tags: Array.isArray(tags) ? tags : [],
      description: description || '',
      content,
      createdAt,
      updatedAt: new Date().toISOString(),
      draft: false,
    };

    await env.POSTS.put(`posts/${id}.json`, JSON.stringify(post));

    return json({
      success: true,
      id,
      updated: Boolean(editId),
      message: editId ? 'Post updated successfully' : 'Post created successfully',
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
