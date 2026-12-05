const TARGET_ORIGIN = 'https://pak-agan-pos-api.serabibawel.workers.dev';

export async function onRequest(context) {
  const { request } = context;
  const inUrl = new URL(request.url);
  const targetUrl = `${TARGET_ORIGIN}${inUrl.pathname}${inUrl.search}`;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info, prefer, range',
        'Access-Control-Expose-Headers': 'Content-Range',
      },
    });
  }

  const headers = new Headers(request.headers);
  headers.delete('host');

  const init = {
    method: request.method,
    headers,
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  return fetch(targetUrl, init);
}
