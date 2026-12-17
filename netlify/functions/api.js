// 把「深蓝手记」Express 应用整体跑在 Netlify Function 里
// 数据用 Netlify Blobs 持久化 SQLite 文件

const serverless = require('serverless-http');
const fs = require('node:fs');
const path = require('node:path');
const { getStore, connectLambda } = require('@netlify/blobs');

const DB_TMP = '/tmp/blog.db';
const STORE_NAME = 'ocean-db';
const DB_KEY = 'blog.db';

let app = null;
let innerHandler = null;
let lastLoaded = 0;

async function ensureApp(event) {
  connectLambda(event);
  const store = getStore(STORE_NAME);

  // 冷启动或首次请求时，把数据库拉到本地
  if (!app) {
    try {
      const buf = await store.get(DB_KEY, { type: 'arrayBuffer' });
      if (buf) fs.writeFileSync(DB_TMP, Buffer.from(buf));
    } catch (e) {
      console.error('load db failed', e.message);
    }
    process.env.DB_PATH = DB_TMP;
    process.env.UPLOAD_DIR = '/tmp/uploads';
    process.env.NODE_ENV = 'production';
    // 静态 require，让打包器把应用一起打进来
    app = require('../../blue-ocean-blog/server.js');
    innerHandler = serverless(app);
  }
  return { store, handler: innerHandler };
}

async function persistDb(store) {
  try {
    const data = fs.readFileSync(DB_TMP);
    await store.set(DB_KEY, data);
  } catch (e) {
    console.error('persist db failed', e.message);
  }
}

exports.handler = async (event, context) => {
  const { store, handler } = await ensureApp(event);

  // 把 /api/* 还原成应用期望的路径
  if (event.path && event.path.startsWith('/.netlify/functions/api')) {
    event.path = event.path.replace('/.netlify/functions/api', '') || '/';
  }

  const res = await handler(event, context);

  // 写操作后立刻同步数据库
  const method = (event.httpMethod || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'OPTIONS' && method !== 'HEAD') {
    await persistDb(store);
  }

  return res;
};
