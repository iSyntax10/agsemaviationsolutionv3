// Blog posts, news posts and job openings that AGSEM staff edit in the admin dashboard.
// Stored in the DATA (KV) storage. The first time it is needed, the current site content
// (site/data/content.json, made by the build) is copied in, so nothing on the site is lost.

const SEED_KEY = 'content:seeded:v1';
export const TYPES = ['blog', 'news'];
const tplCache = new Map();

/* ---------- small helpers ---------- */
export const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slugify = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const fmtDate = d => {
  if (!d) return '';
  const t = new Date(d + 'T12:00:00Z');
  return isNaN(t) ? '' : t.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const byNewest = (a, b) => {
  if (a.date && b.date) return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.order || 0) - (b.order || 0);
  if (a.date) return -1;
  if (b.date) return 1;
  return (a.order || 0) - (b.order || 0);
};
const coverOf = p => p.cover || (p.photos && p.photos[0] && (p.photos[0].src)) || '';

/* ---------- storage ---------- */
export async function ensureSeed(env, origin) {
  if (await env.DATA.get(SEED_KEY)) return;
  let seed = { posts: [], jobs: [] };
  try {
    const r = await env.ASSETS.fetch(new Request(new URL('/data/content.json', origin)));
    if (r.ok) seed = await r.json();
  } catch (e) { console.error('Seed read failed', e); }
  for (const type of TYPES) {
    const posts = (seed.posts || []).filter(p => p.type === type);
    for (const p of posts) await env.DATA.put(`post:${type}:${p.slug}`, JSON.stringify({ ...p, updated: new Date().toISOString() }));
    await env.DATA.put(`posts:${type}`, JSON.stringify(posts.map(summary)));
  }
  if (!(await env.DATA.get('jobs'))) await env.DATA.put('jobs', JSON.stringify(seed.jobs || []));
  await env.DATA.put(SEED_KEY, new Date().toISOString());
}

export function summary(p) {
  return {
    slug: p.slug, title: p.title, category: p.category || '', date: p.date || '', intro: p.intro || '',
    cover: coverOf(p), count: (p.photos || []).length, status: p.status || 'published', order: p.order || 0, updated: p.updated || ''
  };
}

export async function listPosts(env, type) {
  const list = JSON.parse((await env.DATA.get(`posts:${type}`)) || '[]');
  return list.sort(byNewest);
}
export async function getPost(env, type, slug) {
  const v = await env.DATA.get(`post:${type}:${slug}`);
  return v ? JSON.parse(v) : null;
}
export async function savePost(env, type, post) {
  post.updated = new Date().toISOString();
  await env.DATA.put(`post:${type}:${post.slug}`, JSON.stringify(post));
  const list = (await listPosts(env, type)).filter(x => x.slug !== post.slug);
  list.push(summary(post));
  await env.DATA.put(`posts:${type}`, JSON.stringify(list));
  return post;
}
export async function deletePost(env, type, slug) {
  await env.DATA.delete(`post:${type}:${slug}`);
  const list = (await listPosts(env, type)).filter(x => x.slug !== slug);
  await env.DATA.put(`posts:${type}`, JSON.stringify(list));
}
export async function uniqueSlug(env, type, title) {
  const base = slugify(title) || 'post';
  let s = base, n = 2;
  while (await env.DATA.get(`post:${type}:${s}`)) s = `${base}-${n++}`;
  return s;
}
export async function getJobs(env) { return JSON.parse((await env.DATA.get('jobs')) || '[]'); }
export async function saveJobs(env, jobs) { await env.DATA.put('jobs', JSON.stringify(jobs)); }

/* ---------- cleaning text typed in the editor ---------- */
// Keeps simple formatting only (paragraphs, headings, bold, italic, lists, links, quotes).
// Everything else, including scripts, styles and attributes, is removed.
const ALLOWED = new Set(['p', 'h2', 'h3', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'blockquote', 'br', 'dl', 'dt', 'dd', 'div']);
const ALLOWED_CLASS = new Set(['bp-src', 'bp-spec', 'pill pill-green']);
export function cleanHtml(html) {
  let s = String(html || '').slice(0, 200000);
  s = s.replace(/<(script|style|iframe|object|embed|svg|math|template|noscript)[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  const out = s.split(/(<[^>]*>)/).map(tok => {
    if (!tok.startsWith('<')) return tok.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const m = tok.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>$/);
    if (!m) return '';
    let [, close, tag, attrs] = m;
    tag = tag.toLowerCase();
    if (tag === 'h1') tag = 'h2';
    if (tag === 'h4' || tag === 'h5' || tag === 'h6') tag = 'h3';
    if (tag === 'span' || tag === 'font') return '';
    if (!ALLOWED.has(tag)) return '';
    if (close) return tag === 'br' ? '' : `</${tag}>`;
    let extra = '';
    const cls = (attrs.match(/\bclass\s*=\s*"([^"]*)"/i) || [])[1];
    if (cls && ALLOWED_CLASS.has(cls.trim())) extra += ` class="${cls.trim()}"`;
    if (tag === 'a') {
      const href = ((attrs.match(/\bhref\s*=\s*"([^"]*)"/i) || attrs.match(/\bhref\s*=\s*'([^']*)'/i) || [])[1] || '').replace(/&amp;/g, '&').trim();
      if (/^(https?:|mailto:|tel:)/i.test(href) || /^[a-z0-9][a-z0-9._-]*\.html([?#].*)?$/i.test(href) || /^[a-z0-9-]+([?#].*)?$/i.test(href) || /^#/.test(href)) {
        extra += ` href="${esc(href)}"`;
        if (/^https?:/i.test(href)) extra += ' target="_blank" rel="noopener"';
      }
    }
    return `<${tag}${extra}>`;
  }).join('');
  return out.replace(/(<p>\s*(<br>)?\s*<\/p>\s*)+$/g, '').trim();
}

/* ---------- public pages ---------- */
async function template(env, origin, name) {
  if (tplCache.has(name)) return tplCache.get(name);
  const r = await env.ASSETS.fetch(new Request(new URL('/' + name, origin)));
  if (!r.ok) throw new Error('Template missing: ' + name);
  const t = await r.text();
  tplCache.set(name, t);
  return t;
}
function fill(tpl, v) {
  return tpl.replace(/%%TITLE%%/g, () => esc(v.title || '')).replace(/%%DESC%%/g, () => esc(v.desc || ''))
    .replace(/%%SELF%%/g, () => v.self || '').replace('%%BODY%%', () => v.body || '');
}
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const img = (src, alt) => src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : '';
const filters = (cats, label) => cats.length > 1
  ? `<div class="p-filters" data-filter-group role="group" aria-label="${label}">${['All', ...cats].map((c, i) => `<button type="button" data-value="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`).join('')}</div>` : '';
const catsOf = list => [...new Set(list.map(p => p.category).filter(Boolean))];

export async function renderList(env, origin, type, showDrafts) {
  const all = await listPosts(env, type);
  const list = all.filter(p => p.status === 'published' || showDrafts);
  const draft = p => p.status !== 'published' ? ' <span class="adm-draft">Draft</span>' : '';
  let body;
  if (type === 'blog') {
    body = `<section class="bl"><div class="wrap">${filters(catsOf(list), 'Filter posts')}<div class="bl-list">${list.map(p =>
      `<a class="bl-i" data-cat="${esc(p.category)}" href="blog-${p.slug}"><div class="bl-ph">${img(p.cover, p.title)}</div><div><p class="nw-cat">${esc([p.category, fmtDate(p.date)].filter(Boolean).join(', '))}${draft(p)}</p><h2>${esc(p.title)}</h2><p class="bl-intro">${esc(p.intro)}</p></div></a>`).join('') || '<p class="tbd">No posts yet.</p>'}</div></div></section>`;
  } else {
    const [f, ...rest] = list;
    const more = p => p.count ? `${p.count} photo${p.count > 1 ? 's' : ''}` : 'Read more';
    body = `<section class="nw"><div class="wrap">${filters(catsOf(list), 'Filter news')}` + (f
      ? `<a class="nw-feat" data-cat="${esc(f.category)}" href="news-${f.slug}">${img(f.cover, f.title)}<div><p class="nw-cat">${esc(f.category)}${draft(f)}</p><h2>${esc(f.title)}</h2><p>${esc(f.intro)}</p><span class="pill pill-outline">${f.count ? 'View photos' : 'Read more'}</span></div></a>`
      + `<div class="nw-grid">${rest.map(p => `<a class="nw-i" data-cat="${esc(p.category)}" href="news-${p.slug}">${img(p.cover, p.title)}<p class="nw-cat">${esc(p.category)}${draft(p)}</p><h3>${esc(p.title)}</h3><span class="nw-more">${more(p)}</span></a>`).join('')}</div>`
      : '<p class="tbd">No news yet.</p>') + `</div></section>`;
  }
  return html(fill(await template(env, origin, `tpl-${type}-list`), { body }));
}

export async function renderPost(env, origin, type, slug, showDrafts) {
  const post = await getPost(env, type, slug);
  if (!post || (post.status !== 'published' && !showDrafts)) return null;
  const list = (await listPosts(env, type)).filter(p => p.status === 'published' || p.slug === slug);
  const k = list.findIndex(p => p.slug === slug);
  const nav = list.length > 1 ? (() => {
    const prev = list[(k - 1 + list.length) % list.length], next = list[(k + 1) % list.length];
    return `<nav class="nd-nav" aria-label="More ${type === 'blog' ? 'posts' : 'news'}"><div class="wrap"><a href="${type}-${prev.slug}"><span>Previous</span>${esc(prev.title)}</a><a href="${type}-${next.slug}"><span>Next</span>${esc(next.title)}</a></div></nav>`;
  })() : '';
  const draftNote = post.status !== 'published' ? '<p class="tbd">Draft preview: only people logged in to the admin dashboard can see this page.</p>' : '';
  const meta = type === 'blog' ? [post.category, fmtDate(post.date)].filter(Boolean).join(', ') : (post.category || '');
  const head = `<section class="nd-head"><div class="wrap"><a class="nd-back" href="${type}">${type === 'blog' ? 'All blog posts' : 'All news and updates'}</a>${draftNote}<p class="nw-cat">${esc(meta)}</p><h1>${esc(post.title)}</h1>${post.intro ? `<p class="nd-intro">${esc(post.intro)}</p>` : ''}</div></section>`;
  const photos = post.photos || [];
  let main;
  if (type === 'blog') {
    main = `<section class="bpost"><div class="wrap"><div class="bp-body">${post.body || ''}</div><div class="bp-figs">${photos.map(ph => `<figure>${img(ph.src, ph.alt || post.title)}</figure>`).join('')}</div></div></section>`;
  } else {
    main = (post.body ? `<section class="prose"><div class="wrap">${post.body}</div></section>` : '')
      + (photos.length ? `<section class="nd-gal"><div class="wrap"><div class="gal">${photos.map((ph, i) =>
        `<button type="button" class="gal-i${i === 0 && photos.length > 2 ? ' wide' : ''}" data-full="${esc(ph.src)}" aria-label="Open photo ${i + 1} of ${photos.length}">${img(ph.thumb || ph.src, ph.alt || `${post.title}, photo ${i + 1}`)}</button>`).join('')}</div></div></section>` : '')
      + `<div class="lb" hidden role="dialog" aria-modal="true" aria-label="Photo viewer"><button type="button" class="lb-x">Close</button><button type="button" class="lb-p" aria-label="Previous photo">‹</button><img alt=""><button type="button" class="lb-n" aria-label="Next photo">›</button></div>`;
  }
  return html(fill(await template(env, origin, `tpl-${type}-post`), {
    title: post.title, desc: post.intro || post.title, self: `${type}-${slug}`, body: head + main + nav
  }));
}

export async function latestNewsHtml(env) {
  const list = (await listPosts(env, 'news')).filter(p => p.status === 'published').slice(0, 3);
  return list.map(p => `<a href="news-${p.slug}" class="hn-i">${img(p.cover, p.title)}<h3>${esc(p.title)}</h3></a>`).join('');
}

export async function sitemapExtra(env, base) {
  const out = [];
  for (const type of TYPES) for (const p of await listPosts(env, type)) if (p.status === 'published') out.push(`${base}/${type}-${p.slug}`);
  return out;
}
