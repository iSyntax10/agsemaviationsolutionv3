/* AGSEM admin dashboard: applications, blog, news and job openings. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var main = $('#main');
  var stations = [];
  var dirty = false;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function src(s) { return !s ? '' : (/^(\/|https?:)/.test(s) ? s : '/' + s); }
  function fmtDate(d) {
    if (!d) return '';
    var t = new Date(d.length === 10 ? d + 'T12:00:00Z' : d);
    if (isNaN(t)) return '';
    return t.toLocaleDateString('en-PH', d.length === 10 ? { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
  }
  function today() { var d = new Date(Date.now() + 8 * 3600 * 1000); return d.toISOString().slice(0, 10); }

  /* ---------- talking to the server ---------- */
  function api(path, opts) {
    opts = opts || {};
    var headers = { 'x-agsem-admin': '1' };
    if (opts.json !== undefined) headers['content-type'] = 'application/json';
    if (opts.type) headers['content-type'] = opts.type;
    return fetch('/admin/api/' + path, {
      method: opts.method || 'GET', headers: headers, credentials: 'same-origin',
      body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body
    }).then(function (r) {
      if (r.status === 401 && path !== 'login') { showLogin(); throw new Error('Please log in again.'); }
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
        return d;
      });
    });
  }
  var toastTimer;
  function toast(msg, err) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, err ? 6000 : 3000);
  }
  function fail(e) { toast(e.message || String(e), true); }

  /* ---------- login ---------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; setTimeout(function () { $('#pw').focus(); }, 50); }
  function showApp() { $('#login').hidden = true; $('#app').hidden = false; route(); refreshCount(); }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#login-msg'), btn = $('#login-form button'); msg.textContent = '';
    var pw = $('#pw').value;
    if (!pw) { msg.textContent = 'Enter the password.'; return; }
    btn.disabled = true;
    api('login', { method: 'POST', json: { password: pw } }).then(function () { $('#pw').value = ''; showApp(); })
      .catch(function (err) { msg.textContent = err.message; }).then(function () { btn.disabled = false; });
  });
  $('#logout').addEventListener('click', function () {
    api('logout', { method: 'POST', json: {} }).catch(function () {}).then(function () { location.hash = ''; showLogin(); });
  });

  /* ---------- navigation ---------- */
  window.addEventListener('hashchange', function () { route(); });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  var lastHash = location.hash;
  function route() {
    if (dirty && location.hash !== lastHash) {
      if (!confirm('You have changes that are not saved. Leave without saving?')) { history.replaceState(null, '', lastHash || '#applications'); return; }
      dirty = false;
    }
    lastHash = location.hash;
    var h = (location.hash || '#applications').slice(1).split('/');
    var section = h[0] || 'applications';
    $$('.side-nav a').forEach(function (a) { if (a.getAttribute('data-nav') === section) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    main.innerHTML = '<p class="loading">Loading…</p>';
    window.scrollTo(0, 0);
    if (section === 'applications') return h[1] ? appDetail(h[1]) : appList();
    if (section === 'blog' || section === 'news') return h[1] === 'new' ? postEdit(section, null) : h[1] === 'edit' && h[2] ? postEdit(section, h[2]) : postList(section);
    if (section === 'jobs') return jobsView();
    location.hash = '#applications';
  }
  function refreshCount() {
    api('applications').then(function (d) {
      var n = d.applications.filter(function (a) { return a.status === 'New'; }).length, c = $('#new-count');
      c.textContent = n; c.hidden = !n;
    }).catch(function () {});
  }

  /* ---------- applications ---------- */
  var STATUS_COLOR = { 'New': 'green', 'Reviewed': 'blue', 'Shortlisted': 'amber', 'Contacted': 'blue', 'Not selected': 'grey' };
  var appFilter = 'All', appSearch = '';
  function appList() {
    api('applications').then(function (d) {
      var list = d.applications, statuses = ['All'].concat(d.statuses);
      main.innerHTML = '<div class="top"><div><h1>Applications</h1><p>People who applied through the Careers page. Open one to see the details and download the CV.</p></div></div>' +
        '<div class="panel"><div class="tools"><div class="chips" role="group" aria-label="Filter by status">' + statuses.map(function (s) {
          var n = s === 'All' ? list.length : list.filter(function (a) { return a.status === s; }).length;
          return '<button type="button" class="chip" data-st="' + esc(s) + '" aria-pressed="' + (s === appFilter) + '">' + esc(s) + ' (' + n + ')</button>';
        }).join('') + '</div><input type="search" id="app-q" placeholder="Search name or position" aria-label="Search applications" value="' + esc(appSearch) + '"></div><div id="app-rows"></div></div>';
      function draw() {
        var q = appSearch.toLowerCase();
        var rows = list.filter(function (a) { return (appFilter === 'All' || a.status === appFilter) && (!q || (a.name + ' ' + a.position).toLowerCase().indexOf(q) > -1); });
        $('#app-rows').innerHTML = rows.length ? '<table><thead><tr><th>Name</th><th>Position</th><th class="hide-sm">Station</th><th class="hide-sm">Received</th><th>Status</th></tr></thead><tbody>' + rows.map(function (a) {
          return '<tr class="click" data-id="' + esc(a.id) + '" tabindex="0"><td><b>' + esc(a.name) + '</b></td><td>' + esc(a.position || 'Open application') + '</td><td class="hide-sm">' + esc(a.station || 'Any') + '</td><td class="hide-sm">' + esc(fmtDate(a.received)) + '</td><td><span class="badge ' + (STATUS_COLOR[a.status] || '') + '">' + esc(a.status) + '</span></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">' + (list.length ? 'No applications match.' : 'No applications yet. They appear here when someone applies on the Careers page.') + '</p>';
      }
      draw();
      $$('.chip').forEach(function (b) { b.addEventListener('click', function () { appFilter = b.getAttribute('data-st'); $$('.chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); draw(); }); });
      $('#app-q').addEventListener('input', function (e) { appSearch = e.target.value; draw(); });
      $('#app-rows').addEventListener('click', function (e) { var tr = e.target.closest('tr[data-id]'); if (tr) location.hash = '#applications/' + tr.getAttribute('data-id'); });
      $('#app-rows').addEventListener('keydown', function (e) { var tr = e.target.closest('tr[data-id]'); if (tr && e.key === 'Enter') location.hash = '#applications/' + tr.getAttribute('data-id'); });
    }).catch(fail);
  }
  function appDetail(id) {
    Promise.all([api('applications/' + id), api('applications')]).then(function (r) {
      var a = r[0].application, statuses = r[1].statuses;
      main.innerHTML = '<a class="back" href="#applications">All applications</a><div class="top"><div><h1>' + esc(a.name) + '</h1><p>' + esc(a.position || 'Open application') + ', received ' + esc(fmtDate(a.received)) + '</p></div>' +
        '<a class="btn btn-primary" href="/admin/api/cv/' + esc(a.id) + '">Download CV</a></div>' +
        '<div class="detail"><div class="panel"><dl class="fields">' +
        [['Position', a.position || 'Open application'], ['Preferred station', a.station || 'Any'], ['Email', '<a href="mailto:' + esc(a.email) + '">' + esc(a.email) + '</a>', 1], ['Mobile', a.phone ? '<a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + '</a>' : '-', 1], ['Received', fmtDate(a.received)], ['CV file', (a.cvName || 'CV') + ' (' + Math.round((a.cvSize || 0) / 1024) + ' KB)'], ['Message', a.message || '-']]
          .map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + (f[2] ? f[1] : esc(f[1])) + '</dd>'; }).join('') +
        '</dl></div><form class="panel stack" id="app-form"><div><label for="ap-st">Status</label><select id="ap-st">' + statuses.map(function (s) { return '<option' + (s === a.status ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></div>' +
        '<div><label for="ap-notes">Notes for the team</label><textarea id="ap-notes" rows="6" placeholder="For example: called on Dec 5, interview on Monday.">' + esc(a.notes || '') + '</textarea><p class="hint">Only visible here, never to the applicant.</p></div>' +
        '<div class="actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-danger" type="button" id="ap-del">Delete application</button></div></form></div>';
      $('#app-form').addEventListener('input', function () { dirty = true; });
      $('#app-form').addEventListener('submit', function (e) {
        e.preventDefault();
        api('applications/' + id, { method: 'PATCH', json: { status: $('#ap-st').value, notes: $('#ap-notes').value } })
          .then(function () { dirty = false; toast('Saved.'); refreshCount(); }).catch(fail);
      });
      $('#ap-del').addEventListener('click', function () {
        if (!confirm('Delete the application from ' + a.name + ', including the CV? This cannot be undone.')) return;
        api('applications/' + id, { method: 'DELETE' }).then(function () { dirty = false; toast('Application deleted.'); refreshCount(); location.hash = '#applications'; }).catch(fail);
      });
      if (a.status === 'New') {
        // opening a new application marks it as reviewed
        api('applications/' + id, { method: 'PATCH', json: { status: 'Reviewed' } }).then(function () { $('#ap-st').value = 'Reviewed'; refreshCount(); }).catch(function () {});
      }
    }).catch(fail);
  }

  /* ---------- blog and news ---------- */
  var LABEL = { blog: { one: 'blog post', title: 'Blog', page: 'blog', cats: ['Technical notes', 'Notices', 'Company news'] }, news: { one: 'news post', title: 'News and Updates', page: 'news', cats: ['Stations', 'Office', 'Field work', 'Equipment'] } };
  function postList(type) {
    var L = LABEL[type];
    api('posts/' + type).then(function (d) {
      var list = d.posts;
      main.innerHTML = '<div class="top"><div><h1>' + L.title + '</h1><p>' + (type === 'blog' ? 'Articles and notices on the Blog page. Newest first.' : 'Photo stories on the News and Updates page. The newest one is shown big at the top, and the latest three also appear on the home page.') + '</p></div><a class="btn btn-primary" href="#' + type + '/new">New ' + L.one + '</a></div>' +
        '<div class="panel">' + (list.length ? '<table><thead><tr><th class="hide-sm"></th><th>Title</th><th class="hide-sm">Category</th><th class="hide-sm">Date</th><th>Status</th><th class="hide-sm"></th></tr></thead><tbody>' + list.map(function (p) {
          return '<tr class="click" data-slug="' + esc(p.slug) + '"><td class="hide-sm">' + (p.cover ? '<img class="thumb" src="' + esc(src(p.cover)) + '" alt="">' : '<span class="thumb"></span>') + '</td><td><b>' + esc(p.title) + '</b><span class="sub">' + (p.count ? p.count + ' photo' + (p.count > 1 ? 's' : '') : 'No photos') + '</span></td><td class="hide-sm">' + esc(p.category) + '</td><td class="hide-sm">' + esc(fmtDate(p.date)) + '</td><td>' + (p.status === 'published' ? '<span class="badge green">Published</span>' : '<span class="badge amber">Draft</span>') + '</td>' +
            '<td class="hide-sm"><div class="row-actions"><a class="btn btn-line btn-sm" href="#' + type + '/edit/' + esc(p.slug) + '">Edit</a><a class="btn btn-line btn-sm hide-sm" href="/' + type + '-' + esc(p.slug) + '" target="_blank" rel="noopener">View</a></div></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">No ' + L.one + 's yet. Click "New ' + L.one + '" to write the first one.</p>') + '</div>';
      $$('tr[data-slug]').forEach(function (tr) { tr.addEventListener('click', function (e) { if (!e.target.closest('a')) location.hash = '#' + type + '/edit/' + tr.getAttribute('data-slug'); }); });
    }).catch(fail);
  }

  function postEdit(type, slug) {
    var L = LABEL[type];
    var load = slug ? api('posts/' + type + '/' + slug).then(function (d) { return d.post; }) : Promise.resolve({ title: '', category: '', date: today(), intro: '', body: '', photos: [], cover: '', status: 'published' });
    Promise.all([load, api('posts/' + type)]).then(function (r) {
      var p = r[0], cats = L.cats.slice();
      r[1].posts.forEach(function (x) { if (x.category && cats.indexOf(x.category) < 0) cats.push(x.category); });
      var photos = (p.photos || []).map(function (x) { return { src: x.src, alt: x.alt || '', thumb: x.thumb }; });
      var cover = p.cover || (photos[0] && photos[0].src) || '';
      main.innerHTML = '<a class="back" href="#' + type + '">All ' + (type === 'blog' ? 'blog posts' : 'news posts') + '</a><div class="top"><div><h1>' + (slug ? 'Edit ' + L.one : 'New ' + L.one) + '</h1>' + (slug ? '<p>Web address: /' + type + '-' + esc(p.slug) + '</p>' : '') + '</div></div>' +
        '<form class="edit" id="pf" novalidate><div class="panel">' +
        '<div class="f"><label for="pf-title">Title</label><input type="text" id="pf-title" maxlength="160" value="' + esc(p.title) + '" required></div>' +
        '<div class="f f2"><div><label for="pf-cat">Category</label><input type="text" id="pf-cat" list="pf-cats" maxlength="40" value="' + esc(p.category) + '"><datalist id="pf-cats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist><p class="hint">Pick one or type a new one. Visitors can filter by category.</p></div>' +
        '<div><label for="pf-date">Date</label><input type="date" id="pf-date" value="' + esc(p.date || '') + '"><p class="hint">Newer dates appear first.</p></div></div>' +
        '<div class="f"><label for="pf-intro">Short introduction</label><textarea id="pf-intro" rows="3" maxlength="600">' + esc(p.intro) + '</textarea><p class="hint">One or two sentences. Shown in the list and under the title.</p></div>' +
        '<div class="f"><label id="pf-body-l">' + (type === 'blog' ? 'Article' : 'Story (optional)') + '</label><div class="rte"><div class="rte-bar" role="toolbar" aria-label="Text formatting">' +
        '<button type="button" data-cmd="h2">Heading</button><button type="button" data-cmd="p">Normal text</button><button type="button" data-cmd="bold"><b>Bold</b></button><button type="button" data-cmd="italic"><i>Italic</i></button><button type="button" data-cmd="insertUnorderedList">Bullet list</button><button type="button" data-cmd="insertOrderedList">Numbered list</button><button type="button" data-cmd="link">Link</button><button type="button" data-cmd="unlink">Remove link</button><button type="button" data-cmd="removeFormat">Clear formatting</button>' +
        '</div><div class="rte-area" id="pf-body" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="pf-body-l" data-placeholder="Write here. You can paste text from Word or an email.">' + (p.body || '') + '</div></div></div>' +
        '<div class="f"><label>Photos</label><div class="upload"><label class="btn btn-line" for="pf-files">Add photos</label><input type="file" id="pf-files" accept="image/jpeg,image/png,image/webp" multiple><span class="up-note" id="pf-up" aria-live="polite">JPG or PNG. Large photos are made smaller automatically.</span></div>' +
        '<div id="pf-oldcover"></div><div class="photos" id="pf-photos"></div></div>' +
        '</div><div class="panel side-panel"><h2 style="font-size:20px;margin-bottom:12px">Publish</h2><div class="status-pick" role="radiogroup" aria-label="Status">' +
        '<label><input type="radio" name="st" value="published"' + (p.status !== 'draft' ? ' checked' : '') + '><span><b>Published</b>Visible on the website.</span></label>' +
        '<label><input type="radio" name="st" value="draft"' + (p.status === 'draft' ? ' checked' : '') + '><span><b>Draft</b>Hidden. Only logged-in staff can preview it.</span></label></div>' +
        '<div class="actions"><button class="btn btn-primary" type="submit">Save</button>' + (slug ? '<a class="btn btn-line" href="/' + type + '-' + esc(p.slug) + '" target="_blank" rel="noopener">View on website</a>' : '') + '</div>' +
        (slug ? '<div class="actions"><button type="button" class="btn btn-danger" id="pf-del">Delete ' + L.one + '</button></div>' : '') + '</div></form>';

      var area = $('#pf-body');
      if (!area.innerHTML.trim()) area.innerHTML = '<p><br></p>';
      try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {}
      $('.rte-bar').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
      $('.rte-bar').addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var c = b.getAttribute('data-cmd'); area.focus();
        if (c === 'h2' || c === 'p') document.execCommand('formatBlock', false, c);
        else if (c === 'link') { var u = prompt('Paste the web address (for example https://www.example.com):'); if (u) { if (!/^(https?:|mailto:|tel:)/i.test(u)) u = 'https://' + u; document.execCommand('createLink', false, u); } }
        else document.execCommand(c, false, null);
        dirty = true;
      });
      area.addEventListener('paste', function (e) {
        var t = (e.clipboardData || window.clipboardData).getData('text/plain'); if (!t) return;
        e.preventDefault();
        var html = t.replace(/\r/g, '').split(/\n{2,}/).map(function (para) { return '<p>' + esc(para).replace(/\n/g, '<br>') + '</p>'; }).join('');
        document.execCommand('insertHTML', false, html);
      });

      function drawPhotos() {
        var inList = photos.some(function (x) { return x.src === cover; });
        $('#pf-oldcover').innerHTML = cover && !inList ? '<div class="oldcover"><img src="' + esc(src(cover)) + '" alt=""><span>Current cover photo (from the old site). Choose "Make cover" on a photo below to replace it.</span></div>' : '';
        $('#pf-photos').innerHTML = photos.map(function (x, i) {
          var isCover = x.src === cover;
          return '<div class="photo' + (isCover ? ' is-cover' : '') + '"><img src="' + esc(src(x.thumb || x.src)) + '" alt=""><div class="pi">' + (isCover ? '<span class="cover-tag">Cover photo</span>' : '') +
            '<input type="text" data-alt="' + i + '" value="' + esc(x.alt) + '" placeholder="Short description" aria-label="Description of photo ' + (i + 1) + '">' +
            '<div class="pb">' + (isCover ? '' : '<button type="button" data-act="cover" data-i="' + i + '">Make cover</button>') + (i ? '<button type="button" data-act="left" data-i="' + i + '" aria-label="Move photo ' + (i + 1) + ' earlier">←</button>' : '') + (i < photos.length - 1 ? '<button type="button" data-act="right" data-i="' + i + '" aria-label="Move photo ' + (i + 1) + ' later">→</button>' : '') + '<button type="button" data-act="remove" data-i="' + i + '">Remove</button></div></div></div>';
        }).join('');
      }
      drawPhotos();
      $('#pf-photos').addEventListener('input', function (e) { var i = e.target.getAttribute('data-alt'); if (i != null) { photos[+i].alt = e.target.value; dirty = true; } });
      $('#pf-photos').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-act]'); if (!b) return;
        var i = +b.getAttribute('data-i'), act = b.getAttribute('data-act');
        if (act === 'cover') cover = photos[i].src;
        if (act === 'left') photos.splice(i - 1, 0, photos.splice(i, 1)[0]);
        if (act === 'right') photos.splice(i + 1, 0, photos.splice(i, 1)[0]);
        if (act === 'remove') { var gone = photos.splice(i, 1)[0]; if (gone.src === cover) cover = photos[0] ? photos[0].src : ''; }
        dirty = true; drawPhotos();
      });
      $('#pf-files').addEventListener('change', function (e) {
        var files = [].slice.call(e.target.files || []); e.target.value = '';
        if (!files.length) return;
        var note = $('#pf-up'), done = 0;
        note.textContent = 'Uploading ' + files.length + ' photo' + (files.length > 1 ? 's' : '') + '…';
        files.reduce(function (chain, f) {
          return chain.then(function () {
            return shrink(f).then(function (blob) { return api('media', { method: 'POST', type: blob.type, body: blob }); })
              .then(function (d) { photos.push({ src: d.src, alt: '' }); if (!cover) cover = d.src; done++; dirty = true; drawPhotos(); note.textContent = 'Uploaded ' + done + ' of ' + files.length + '.'; })
              .catch(function (err) { toast(f.name + ': ' + err.message, true); });
          });
        }, Promise.resolve()).then(function () { note.textContent = done ? 'Done. Add a short description to each photo, then click Save.' : 'No photos were uploaded.'; });
      });

      $('#pf').addEventListener('input', function () { dirty = true; });
      $('#pf').addEventListener('submit', function (e) {
        e.preventDefault();
        var title = $('#pf-title').value.trim();
        if (!title) { toast('Add a title first.', true); $('#pf-title').focus(); return; }
        var data = { title: title, category: $('#pf-cat').value.trim(), date: $('#pf-date').value, intro: $('#pf-intro').value.trim(), body: area.innerHTML, photos: photos, cover: cover, status: ($('input[name=st]:checked') || {}).value || 'published' };
        var btn = $('#pf button[type=submit]'); btn.disabled = true;
        (slug ? api('posts/' + type + '/' + slug, { method: 'PUT', json: data }) : api('posts/' + type, { method: 'POST', json: data }))
          .then(function (d) {
            dirty = false;
            toast(data.status === 'published' ? 'Saved and published.' : 'Saved as draft.');
            if (!slug) location.hash = '#' + type + '/edit/' + d.post.slug;
          }).catch(fail).then(function () { btn.disabled = false; });
      });
      var del = $('#pf-del');
      if (del) del.addEventListener('click', function () {
        if (!confirm('Delete "' + p.title + '"? It will be removed from the website. This cannot be undone.')) return;
        api('posts/' + type + '/' + slug, { method: 'DELETE' }).then(function () { dirty = false; toast('Deleted.'); location.hash = '#' + type; }).catch(fail);
      });
    }).catch(fail);
  }

  // makes large photos smaller before upload (longest side 1800 px)
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Use a JPG, PNG or WebP photo.'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 1800, w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        if (k === 1 && file.size < 1.5 * 1024 * 1024 && file.type !== 'image/png') { URL.revokeObjectURL(url); return resolve(file); }
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read the photo.')); }, 'image/jpeg', 0.85);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read the photo.')); };
      im.src = url;
    });
  }

  /* ---------- job openings ---------- */
  var JOB_TYPES = ['Full time', 'Part time', 'Contract', 'Project based', 'Internship'];
  var JOB_STATUS = { open: ['Open', 'green', 'Shown on the Careers page'], closed: ['Closed', 'grey', 'Hidden, kept for later'], draft: ['Draft', 'amber', 'Hidden, still being written'] };
  function jobsView() {
    api('jobs').then(function (d) {
      var jobs = d.jobs, editing = null;
      main.innerHTML = '<div id="jobs-root"></div>';
      var root = $('#jobs-root');
      function stName(id) { var s = stations.filter(function (x) { return x.id === id; })[0]; return s ? s.name : 'Any station'; }
      function save(msg) {
        return api('jobs', { method: 'PUT', json: { jobs: jobs } }).then(function (r) { jobs = r.jobs; dirty = false; editing = null; draw(); toast(msg || 'Saved.'); });
      }
      function form(j, i) {
        return '<form data-i="' + i + '" novalidate><div class="f"><label for="jt">Job title</label><input type="text" id="jt" maxlength="120" value="' + esc(j.title) + '" required></div>' +
          '<div class="f f2"><div><label for="js">Station</label><select id="js"><option value="">Any station</option>' + stations.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === j.station ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>' +
          '<div><label for="jy">Type</label><select id="jy">' + JOB_TYPES.map(function (t) { return '<option' + (t === j.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div></div>' +
          '<div class="f"><label for="jm">Short description</label><textarea id="jm" rows="3" maxlength="2000">' + esc(j.summary) + '</textarea></div>' +
          '<div class="f"><label for="jr">Requirements</label><textarea id="jr" rows="4">' + esc((j.requirements || []).join('\n')) + '</textarea><p class="hint">One requirement per line.</p></div>' +
          '<div class="f"><label for="jx">Status</label><select id="jx">' + Object.keys(JOB_STATUS).map(function (k) { return '<option value="' + k + '"' + (k === j.status ? ' selected' : '') + '>' + JOB_STATUS[k][0] + ' (' + JOB_STATUS[k][2].toLowerCase() + ')</option>'; }).join('') + '</select></div>' +
          '<div class="actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-line" type="button" data-cancel>Cancel</button></div></form>';
      }
      function draw() {
        root.innerHTML = '<div class="top"><div><h1>Job openings</h1><p>Openings with the status "Open" are shown on the Careers page, and applicants can pick them in the application form.</p></div><button class="btn btn-primary" type="button" id="job-new">New job opening</button></div>' +
          '<div class="jobs">' + (jobs.length || editing === 'new' ? '' : '<div class="panel"><p class="empty">No job openings yet.</p></div>') +
          (editing === 'new' ? '<div class="job"><h3>New job opening</h3>' + form({ title: '', station: '', type: 'Full time', summary: '', requirements: [], status: 'open' }, -1) + '</div>' : '') +
          jobs.map(function (j, i) {
            var st = JOB_STATUS[j.status] || JOB_STATUS.draft;
            return '<div class="job"><div><h3>' + esc(j.title) + '</h3><p class="sub">' + esc(stName(j.station)) + (j.type ? ', ' + esc(j.type.toLowerCase()) : '') + '</p></div><div class="row-actions"><span class="badge ' + st[1] + '">' + st[0] + '</span>' +
              (i ? '<button class="btn btn-line btn-sm" data-up="' + i + '" aria-label="Move ' + esc(j.title) + ' up">↑</button>' : '') + (i < jobs.length - 1 ? '<button class="btn btn-line btn-sm" data-down="' + i + '" aria-label="Move ' + esc(j.title) + ' down">↓</button>' : '') +
              '<button class="btn btn-line btn-sm" data-edit="' + i + '">Edit</button><button class="btn btn-danger btn-sm" data-del="' + i + '">Delete</button></div>' + (editing === i ? form(j, i) : '') + '</div>';
          }).join('') + '</div>';
        var f = $('.jobs form'); if (f) { f.addEventListener('input', function () { dirty = true; }); $('#jt').focus(); }
      }
      draw();
      root.addEventListener('click', function (e) {
        var t = e.target.closest('button') || e.target;
        if (t.id === 'job-new') { editing = 'new'; draw(); return; }
        if (t.hasAttribute('data-cancel')) { dirty = false; editing = null; draw(); return; }
        if (t.hasAttribute('data-edit')) { editing = +t.getAttribute('data-edit'); draw(); return; }
        if (t.hasAttribute('data-up') || t.hasAttribute('data-down')) {
          var i = +(t.getAttribute('data-up') || t.getAttribute('data-down')), k = t.hasAttribute('data-up') ? i - 1 : i + 1;
          jobs.splice(k, 0, jobs.splice(i, 1)[0]); save('Order saved.').catch(fail); return;
        }
        if (t.hasAttribute('data-del')) {
          var j = jobs[+t.getAttribute('data-del')];
          if (!confirm('Delete the job opening "' + j.title + '"? To hide it but keep it, choose Edit and set the status to Closed.')) return;
          jobs.splice(+t.getAttribute('data-del'), 1); save('Job opening deleted.').catch(fail);
        }
      });
      root.addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target, i = +f.getAttribute('data-i'), title = $('#jt').value.trim();
        if (!title) { toast('Add a job title first.', true); $('#jt').focus(); return; }
        var j = { id: i >= 0 ? jobs[i].id : 'job-' + Date.now(), title: title, station: $('#js').value, type: $('#jy').value, summary: $('#jm').value.trim(), requirements: $('#jr').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean), status: $('#jx').value };
        if (i >= 0) jobs[i] = j; else jobs.unshift(j);
        save(j.status === 'open' ? 'Saved. It is now on the Careers page.' : 'Saved.').catch(fail);
      });
    }).catch(fail);
  }

  /* ---------- light / dark switch (shared with the website) ---------- */
  (function () {
    var btn = $('.theme-btn'), root = document.documentElement; if (!btn) return;
    function sync() { var l = root.getAttribute('data-theme') === 'light'; btn.setAttribute('aria-pressed', l); btn.setAttribute('aria-label', l ? 'Switch to dark mode' : 'Switch to light mode'); }
    btn.addEventListener('click', function () {
      var l = root.getAttribute('data-theme') !== 'light';
      if (l) root.setAttribute('data-theme', 'light'); else root.removeAttribute('data-theme');
      try { localStorage.setItem('agsem-theme', l ? 'light' : 'dark'); } catch (e) {}
      sync();
    });
    sync();
  })();

  /* ---------- start ---------- */
  fetch('/data/stations.json').then(function (r) { return r.json(); }).then(function (d) { stations = d.stations || []; }).catch(function () {});
  api('me').then(showApp).catch(function (e) { if (!$('#app').hidden) return; showLogin(); if (!/log in/i.test(e.message)) $('#login-msg').textContent = e.message; });
})();
