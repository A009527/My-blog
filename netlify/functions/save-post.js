import { connectLambda, getStore } from '@netlify/blobs';

export const handler = async (event) => {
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
    const body = JSON.parse(event.body);
    const { id: editId, title, date, tags, description, content } = body;

    if (!title || !content) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Missing title or content' }),
      };
    }

    const slug = title
      .toLowerCase()
      .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
      .replace(/^-|-$/g, '');

    const id = editId || `${slug}-${Date.now()}`;
    const store = getStore('tech-blog-posts');

    // 编辑已有文章时保留创建时间
    let createdAt = new Date().toISOString();
    if (editId) {
      const existing = await store.get(`posts/${editId}.json`, { type: 'json' });
      if (existing?.createdAt) createdAt = existing.createdAt;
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

    await store.setJSON(`posts/${id}.json`, post);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        id,
        updated: Boolean(editId),
        message: editId ? 'Post updated successfully' : 'Post created successfully',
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
