import { connectLambda, getStore } from '@netlify/blobs';

export const handler = async (event) => {
  connectLambda(event);
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, DELETE, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers };
  }

  try {
    const store = getStore('tech-blog-posts');

    if (event.httpMethod === 'GET') {
      const { blobs } = await store.list({ prefix: 'posts/' });
      const posts = [];

      for (const blob of blobs) {
        const post = await store.get(blob.key, { type: 'json' });
        if (post) posts.push(post);
      }

      posts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, posts }),
      };
    }

    if (event.httpMethod === 'DELETE') {
      const id = event.queryStringParameters?.id;
      if (!id) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'Missing id parameter' }),
        };
      }

      await store.delete(`posts/${id}.json`);

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, message: 'Post deleted' }),
      };
    }

    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message }),
    };
  }
};
