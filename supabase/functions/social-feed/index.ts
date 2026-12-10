import { publicPosts } from './feed.mjs';

const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
const version = 'v27.0';
async function read(id: string, edge: string, fields: string, token: string) {
  const url = new URL('https://graph.facebook.com/' + version + '/' + encodeURIComponent(id) + '/' + edge);
  url.searchParams.set('fields', fields);
  url.searchParams.set('limit', '24');
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Source unavailable');
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid response');
  return data;
}

let cache: { until: number, body: string } | undefined;
let pending: Promise<string> | undefined;
async function refresh() {
  const token = Deno.env.get('META_PAGE_READ_TOKEN');
  const page = Deno.env.get('META_FACEBOOK_PAGE_ID');
  const instagram = Deno.env.get('META_INSTAGRAM_BUSINESS_ID');
  if (!token || !page || !instagram) throw new Error('Missing configuration');
  const [fb, ig] = await Promise.allSettled([
    read(page, 'published_posts', 'from,privacy,targeting,feed_targeting,permalink_url,message,created_time,full_picture', token),
    read(instagram, 'media', 'permalink,caption,timestamp,media_type,media_url,thumbnail_url', token)
  ]);
  if (fb.status === 'rejected' && ig.status === 'rejected') throw new Error('Sources unavailable');
  const body = JSON.stringify(publicPosts(fb.status === 'fulfilled' ? fb.value : [],
    ig.status === 'fulfilled' ? ig.value : [], page));
  cache = { until: Date.now() + 300000, body };
  return body;
}

Deno.serve(async request => {
  if (request.method !== 'GET') return new Response(null, {status: 405, headers: {...cors, Allow: 'GET'}});
  try {
    const body = cache && cache.until > Date.now() ? cache.body :
      await (pending ??= refresh().finally(() => { pending = undefined; }));
    return new Response(body, {headers: {...cors, 'Cache-Control': 'public, max-age=60'}});
  } catch {
    return new Response('[]', {status: 503, headers: {...cors, 'Cache-Control': 'no-store'}});
  }
});
