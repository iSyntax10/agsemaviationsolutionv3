// Admin dashboard API for AGSEM staff: applications, blog, news, job openings and photo uploads.
// Turned on only when the ADMIN_KEY secret is set. Staff log in with that one password;
// the browser then keeps a signed login cookie for 12 hours.

import { ensureSeed, listPosts, getPost, savePost, deletePost, uniqueSlug, getJobs, saveJobs, cleanHtml, TYPES } from './content.js';

const COOKIE = 'agsem_admin';
const SESSION_SECONDS = 12 * 60 * 60;
const MAX_IMAGE = 6 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const APP_STATUSES = ['New', 'Reviewed', 'Shortlisted', 'Contacted', 'Not selected'];

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});
const bad = (msg, status = 400) => json({ error: msg }, status);

/* ---------- login ---------- */
const enc = new TextEncoder();
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
  return [...sig].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function sameText(a, b, key) { return (await hmac(key, 'cmp:' + a)) === (await hmac(key, 'cmp:' + b)); }
function readCookie(request, name) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}
export async function isAdmin(request, env) {
  if (!env.ADMIN_KEY) return false;
  const v = readCookie(request, COOKIE);
  const [exp, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return sameText(sig, await hmac(env.ADMIN_KEY, 'admin:' + exp), env.ADMIN_KEY);
}
function cookie(url, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`;
}
async function login(request, env, url) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const rk = 'rl:login:' + ip;
  const tries = parseInt((await env.DATA.get(rk)) || '0', 10);
  if (tries >= 10) return bad('Too many attempts. Wait 15 minutes, then try again.', 429);
  let body = {};
  try { body = await request.json(); } catch {}
  const pass = String(body.password || '');
  if (!pass || !(await sameText(pass, env.ADMIN_KEY, env.ADMIN_KEY))) {
    await env.DATA.put(rk, String(tries + 1), { expirationTtl: 900 });
    return bad('Wrong password.', 401);
  }
  await env.DATA.delete(rk);
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return json({ ok: true }, 200, { 'set-cookie': cookie(url, `${exp}.${await hmac(env.ADMIN_KEY, 'admin:' + exp)}`, SESSION_SECONDS) });
}

/* ---------- router ---------- */
export async function admin(request, env, url) {
  const p = url.pathname;
  const sec = { 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin' };
  if (!p.startsWith('/admin/api/')) {
    // the dashboard page itself (static files in site/admin)
    const r = await env.ASSETS.fetch(request);
    const res = new Response(r.body, r);
    for (const [k, v] of Object.entries(sec)) res.headers.set(k, v);
    res.headers.set('cache-control', 'no-store');
    return res;
  }
  if (!env.ADMIN_KEY || !env.DATA) return bad('The admin dashboard is not set up yet (the ADMIN_KEY secret is missing).', 503);
  const route = p.slice('/admin/api/'.length);
  const m = request.method;
  if (route === 'login' && m === 'POST') return login(request, env, url);
  if (route === 'logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie(url, '', 0) });
  if (!(await isAdmin(request, env))) return bad('Please log in.', 401);
  // changes must come from the dashboard page itself
  if (m !== 'GET' && request.headers.get('x-agsem-admin') !== '1') return bad('Not allowed.', 403);
  await ensureSeed(env, url.origin);

  if (route === 'me') return json({ ok: true });

  // applications
  if (route === 'applications' && m === 'GET') return json({ applications: await listApplications(env), statuses: APP_STATUSES });
  let r = route.match(/^applications\/([\w-]+)$/);
  if (r) {
    const key = 'app:' + r[1];
    const rec = JSON.parse((await env.DATA.get(key)) || 'null');
    if (!rec) return bad('Application not found.', 404);
    if (m === 'GET') return json({ application: { status: 'New', notes: '', ...rec } });
    if (m === 'PATCH') {
      const b = await request.json().catch(() => ({}));
      if (b.status !== undefined) { if (!APP_STATUSES.includes(b.status)) return bad('Unknown status.'); rec.status = b.status; }
      if (b.notes !== undefined) rec.notes = String(b.notes).slice(0, 4000);
      await env.DATA.put(key, JSON.stringify(rec), { metadata: appMeta(rec) });
      return json({ application: rec });
    }
    if (m === 'DELETE') { await env.DATA.delete(key); await env.DATA.delete('cv:' + r[1]); return json({ ok: true }); }
  }
  r = route.match(/^cv\/([\w-]+)$/);
  if (r && m === 'GET') {
    const { value, metadata } = await env.DATA.getWithMetadata('cv:' + r[1], { type: 'arrayBuffer' });
    if (!value) return bad('CV not found.', 404);
    const name = (metadata && metadata.name || 'cv').replace(/[^\w.-]/g, '_');
    return new Response(value, { headers: { 'content-type': metadata && metadata.type || 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
  }

  // blog and news posts
  r = route.match(/^posts\/(blog|news)$/);
  if (r && m === 'GET') return json({ posts: await listPosts(env, r[1]) });
  if (r && m === 'POST') {
    const b = await request.json().catch(() => null);
    const post = readPost(b);
    if (post.error) return bad(post.error);
    post.slug = await uniqueSlug(env, r[1], post.title);
    post.type = r[1];
    post.order = 0;
    return json({ post: await savePost(env, r[1], post) });
  }
  r = route.match(/^posts\/(blog|news)\/([a-z0-9-]+)$/);
  if (r) {
    const old = await getPost(env, r[1], r[2]);
    if (!old) return bad('Post not found.', 404);
    if (m === 'GET') return json({ post: old });
    if (m === 'PUT') {
      const b = await request.json().catch(() => null);
      const post = readPost(b);
      if (post.error) return bad(post.error);
      return json({ post: await savePost(env, r[1], { ...old, ...post, slug: old.slug, type: r[1] }) });
    }
    if (m === 'DELETE') { await deletePost(env, r[1], r[2]); return json({ ok: true }); }
  }

  // job openings
  if (route === 'jobs' && m === 'GET') return json({ jobs: await getJobs(env) });
  if (route === 'jobs' && m === 'PUT') {
    const b = await request.json().catch(() => null);
    if (!b || !Array.isArray(b.jobs)) return bad('Nothing to save.');
    const jobs = b.jobs.slice(0, 100).map((j, i) => ({
      id: String(j.id || 'job-' + Date.now() + '-' + i).slice(0, 60),
      title: String(j.title || '').trim().slice(0, 120),
      station: String(j.station || '').slice(0, 40),
      type: String(j.type || '').slice(0, 40),
      summary: String(j.summary || '').trim().slice(0, 2000),
      requirements: (Array.isArray(j.requirements) ? j.requirements : []).map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 30),
      status: ['open', 'closed', 'draft'].includes(j.status) ? j.status : 'draft'
    }));
    if (jobs.some(j => !j.title)) return bad('Every job opening needs a title.');
    await saveJobs(env, jobs);
    return json({ jobs });
  }

  // photo upload (the dashboard shrinks photos before sending)
  if (route === 'media' && m === 'POST') {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim();
    if (!IMAGE_TYPES.includes(type)) return bad('Upload a JPG, PNG or WebP photo.');
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return bad('The photo is empty.');
    if (bytes.byteLength > MAX_IMAGE) return bad('The photo is too large. The limit is 6 MB.');
    const id = Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 8);
    await env.DATA.put('media:' + id, bytes, { metadata: { type } });
    return json({ src: '/media/' + id });
  }
  return bad('Not found.', 404);
}

function readPost(b) {
  if (!b) return { error: 'Nothing to save.' };
  const title = String(b.title || '').trim().slice(0, 160);
  if (!title) return { error: 'Add a title.' };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '';
  const photos = (Array.isArray(b.photos) ? b.photos : []).slice(0, 40).map(ph => ({
    src: String(ph.src || ''), alt: String(ph.alt || '').slice(0, 200), ...(ph.thumb ? { thumb: String(ph.thumb) } : {})
  })).filter(ph => /^(\/media\/[\w-]+|photos\/[\w./-]+)$/.test(ph.src) && (!ph.thumb || /^photos\/[\w./-]+$/.test(ph.thumb)));
  return {
    title, date,
    category: String(b.category || '').trim().slice(0, 40),
    intro: String(b.intro || '').trim().slice(0, 600),
    body: cleanHtml(b.body),
    photos,
    cover: /^(\/media\/[\w-]+|photos\/[\w./-]+)$/.test(String(b.cover || '')) ? String(b.cover) : (photos[0] ? photos[0].src : ''),
    status: b.status === 'draft' ? 'draft' : 'published'
  };
}

/* ---------- applications ---------- */
export const appMeta = r => ({ name: r.name, position: r.position || '', station: r.station || '', received: r.received, status: r.status || 'New' });
async function listApplications(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.DATA.list({ prefix: 'app:', cursor });
    for (const k of page.keys) out.push({ id: k.name.slice(4), status: 'New', ...(k.metadata || {}) });
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out.sort((a, b) => (a.received < b.received ? 1 : -1));
}

export { TYPES };
