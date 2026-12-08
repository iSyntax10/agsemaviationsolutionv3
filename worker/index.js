// AGSEM website Worker.
// Serves the static site in ./site and adds:
//   /api/visit                 visitor counter (GET = read, POST = count one new visitor)
//   /api/apply                 careers form with CV upload (saved, then emailed to HR when email is set up)
//   /api/jobs                  open job openings for the Careers page
//   /admin                     admin dashboard for AGSEM staff (applications, blog, news, job openings)
//   /blog, /news and their posts, and the home page's latest news, filled from what staff post in the dashboard
// Everything else goes straight to the static files.

import { admin, isAdmin, appMeta } from './admin.js';
import { ensureSeed, renderList, renderPost, latestNewsHtml, getJobs, sitemapExtra } from './content.js';

const MAX_CV = 5 * 1024 * 1024; // 5 MB
const CV_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p === '/api/visit') return await visit(request, env);
      if (p === '/api/apply') return await apply(request, env);
      if (p === '/api/jobs') return await jobs(request, env, url);
      if (p.startsWith('/api/hr/')) return Response.redirect(new URL('/admin/', url), 302);
      if (p.startsWith('/api/')) return json({ error: 'Not found' }, 404);
      if (p === '/admin' || p.startsWith('/admin/')) return await admin(request, env, url);
      if (p.startsWith('/media/')) return await media(env, p);
      if (p.startsWith('/tpl-')) return notFound(env, url);
      if (env.DATA && (request.method === 'GET' || request.method === 'HEAD')) {
        const page = await contentPage(request, env, url);
        if (page) return page;
      }
    } catch (err) {
      console.error(err && err.stack || err);
      if (p.startsWith('/api/') || p.startsWith('/admin/api/')) return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
    }
    return env.ASSETS.fetch(request);
  }
};

/* ---------- pages filled from the admin dashboard ---------- */
async function contentPage(request, env, url) {
  const p = url.pathname;
  const list = p.match(/^\/(blog|news)(\.html|\/)?$/);
  const post = p.match(/^\/(blog|news)-([a-z0-9-]+?)(\.html)?$/);
  if (list || post) {
    await ensureSeed(env, url.origin);
    const drafts = await isAdmin(request, env);
    if (list) return renderList(env, url.origin, list[1], drafts);
    return (await renderPost(env, url.origin, post[1], post[2], drafts)) || notFound(env, url);
  }
  if (p === '/' || p === '/index.html') {
    await ensureSeed(env, url.origin);
    const items = await latestNewsHtml(env);
    const res = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    if (!items) return res;
    return new HTMLRewriter().on('.hn', { element(el) { el.setInnerContent(items, { html: true }); } }).transform(res);
  }
  if (p === '/sitemap.xml') {
    await ensureSeed(env, url.origin);
    const res = await env.ASSETS.fetch(request);
    let xml = await res.text();
    const base = (xml.match(/<loc>(https?:\/\/[^<]+?)\/<\/loc>/) || [])[1];
    if (!base) return new Response(xml, res);
    xml = xml.replace(/\s*<url><loc>[^<]*\/(blog|news)-[^<]*<\/loc>.*?<\/url>/g, '');
    const day = new Date().toISOString().slice(0, 10);
    const extra = (await sitemapExtra(env, base)).map(u => `  <url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n');
    return new Response(xml.replace('</urlset>', extra + '\n</urlset>'), { headers: { 'content-type': 'application/xml; charset=utf-8' } });
  }
  return null;
}

async function notFound(env, url) {
  const r = await env.ASSETS.fetch(new Request(new URL('/page-not-found-404', url)));
  return new Response(r.body, { status: 404, headers: r.headers });
}

async function media(env, p) {
  const id = p.slice('/media/'.length);
  if (!env.DATA || !/^[\w-]+$/.test(id)) return new Response('Not found', { status: 404 });
  const { value, metadata } = await env.DATA.getWithMetadata('media:' + id, { type: 'arrayBuffer' });
  if (!value) return new Response('Not found', { status: 404 });
  return new Response(value, { headers: { 'content-type': (metadata && metadata.type) || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
}

async function jobs(request, env, url) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.DATA) return json({ error: 'Not set up' }, 503);
  await ensureSeed(env, url.origin);
  const open = (await getJobs(env)).filter(j => j.status === 'open')
    .map(({ title, station, type, summary, requirements }) => ({ title, station, type, summary, requirements }));
  return json({ jobs: open });
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
  });
}

/* ---------- visitor counter ---------- */
// The page asks once per browser per day to be counted (POST); other page views only read (GET).
async function visit(request, env) {
  if (!env.DATA) return json({ error: 'Counter not set up' }, 503);
  let n = parseInt((await env.DATA.get('visits')) || '0', 10) || 0;
  if (request.method === 'POST') {
    n += 1;
    await env.DATA.put('visits', String(n));
  } else if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405);
  }
  return json({ visitors: n });
}

/* ---------- careers application ---------- */
async function apply(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.DATA) return json({ error: 'Applications are not set up yet. Please email your CV instead.' }, 503);
  const len = parseInt(request.headers.get('content-length') || '0', 10);
  if (len > MAX_CV + 200 * 1024) return json({ error: 'Your CV is too large. The limit is 5 MB.' }, 413);

  let form;
  try { form = await request.formData(); } catch { return json({ error: 'We could not read the form. Please try again.' }, 400); }

  // spam trap: real people never fill this hidden field
  if ((form.get('website') || '').toString().trim()) return json({ ok: true });

  const s = k => (form.get(k) || '').toString().trim().slice(0, 2000);
  const a = {
    name: s('name'), email: s('email'), phone: s('phone'),
    position: s('position'), station: s('station'), message: s('message'),
    consent: s('consent')
  };
  const errors = [];
  if (!a.name) errors.push('Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) errors.push('Enter a valid email address.');
  if (!a.consent) errors.push('Tick the box to agree to how we use your details.');

  const file = form.get('cv');
  let ext = '', bytes = null;
  if (!file || typeof file === 'string' || !file.size) {
    errors.push('Attach your CV.');
  } else {
    ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!CV_TYPES[ext]) errors.push('Your CV must be a PDF or Word file (.pdf, .doc or .docx).');
    else if (file.size > MAX_CV) errors.push('Your CV is too large. The limit is 5 MB.');
    else {
      bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLike(ext, bytes)) errors.push('That file does not look like a real PDF or Word document.');
    }
  }
  if (errors.length) return json({ error: errors.join(' ') }, 400);

  const now = new Date();
  const id = now.toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + crypto.randomUUID().slice(0, 8);
  const safeName = (a.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'applicant').slice(0, 40);
  const cvName = `CV-${safeName}.${ext}`;
  const record = { id, received: now.toISOString(), ...a, cvName, cvSize: bytes.length, status: 'New', notes: '' };

  await env.DATA.put('cv:' + id, bytes, { metadata: { name: cvName, type: CV_TYPES[ext] } });
  await env.DATA.put('app:' + id, JSON.stringify(record), { metadata: appMeta(record) });

  let emailed = false;
  if (env.RESEND_API_KEY && env.HR_EMAIL && env.MAIL_FROM) {
    emailed = await sendEmail(env, record, bytes);
  }
  return json({ ok: true, id, emailed });
}

function looksLike(ext, b) {
  if (ext === 'pdf') return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF
  if (ext === 'docx') return b[0] === 0x50 && b[1] === 0x4b; // PK (zip)
  if (ext === 'doc') return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0; // old Word
  return false;
}

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function sendEmail(env, r, bytes) {
  const lines = [
    `New application from the website`, ``,
    `Name: ${r.name}`, `Email: ${r.email}`, `Mobile: ${r.phone || '-'}`,
    `Position: ${r.position || 'Open application'}`, `Preferred station: ${r.station || 'Any'}`, ``,
    `Message:`, r.message || '-', ``,
    `CV attached: ${r.cvName}`, `Reference: ${r.id}`
  ];
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: env.HR_EMAIL.split(',').map(x => x.trim()),
        reply_to: r.email,
        subject: `Application: ${r.position || 'Open application'} - ${r.name}`,
        text: lines.join('\n'),
        attachments: [{ filename: r.cvName, content: b64(bytes) }]
      })
    });
    if (!res.ok) console.error('Email failed', res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error('Email error', e);
    return false;
  }
}
