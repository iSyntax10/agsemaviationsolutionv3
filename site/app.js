var C = window.AGSEM_CONFIG || {};
var API = C.apiBase || '';
var LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function getJSON(u){return fetch(u,{headers:{accept:'application/json'}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})}

/* ---------- top navigation ---------- */
(function(){
  var b=document.body,btn=document.querySelector('.menu-btn'),nav=document.getElementById('tnav');
  if(!btn||!nav)return;
  var label=btn.querySelector('.mb-t'),mq=window.matchMedia('(max-width: 1140px)');
  var tops=[].slice.call(nav.querySelectorAll('.tn-top[aria-controls]'));
  function closeSubs(except){tops.forEach(function(t){if(t!==except)t.setAttribute('aria-expanded','false')})}
  function setMenu(open){b.classList.toggle('menu-open',open);btn.setAttribute('aria-expanded',open);if(label)label.textContent=open?'Close':'Menu';if(!open)closeSubs()}
  btn.addEventListener('click',function(){setMenu(!b.classList.contains('menu-open'))});
  tops.forEach(function(t){
    t.addEventListener('click',function(e){e.stopPropagation();var open=t.getAttribute('aria-expanded')!=='true';closeSubs(t);t.setAttribute('aria-expanded',open)});
    // desktop: close a dropdown when keyboard focus leaves it
    t.parentNode.addEventListener('focusout',function(e){if(!mq.matches&&!t.parentNode.contains(e.relatedTarget))t.setAttribute('aria-expanded','false')});
  });
  document.addEventListener('click',function(e){if(!nav.contains(e.target)&&!mq.matches)closeSubs()});
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;
    var open=tops.filter(function(t){return t.getAttribute('aria-expanded')==='true'})[0];
    if(open&&!mq.matches){open.setAttribute('aria-expanded','false');open.focus();return}
    if(b.classList.contains('menu-open')){setMenu(false);btn.focus()}
  });
  // links to a section of the current page: close the menu after jumping
  nav.querySelectorAll('a[href]').forEach(function(a){a.addEventListener('click',function(){setMenu(false)})});
  (mq.addEventListener?mq.addEventListener.bind(mq,'change'):mq.addListener.bind(mq))(function(){setMenu(false)});
})();

/* ---------- header state on scroll + home photo reveal ---------- */
(function(){
  var b=document.body,rv=document.querySelector('.h-reveal'),fr=rv&&rv.querySelector('.h-reveal-frame');
  var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function reveal(){if(!rv||reduce)return;var r=rv.getBoundingClientRect(),total=r.height-window.innerHeight;var p=Math.min(1,Math.max(0,-r.top/total));
    var e=1-Math.pow(1-p,2);fr.style.setProperty('--ri',(22*(1-e)).toFixed(2)+'%');fr.style.setProperty('--rx',(30*(1-e)).toFixed(2)+'%')}
  function onScroll(){b.classList.toggle('scrolled',window.scrollY>80||!b.classList.contains('over-dark'));reveal()}
  window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll);onScroll();
})();

/* ---------- filters on news and blog ---------- */
document.querySelectorAll('[data-filter-group]').forEach(function(g){
  var items=document.querySelectorAll('[data-cat]');
  g.querySelectorAll('button').forEach(function(b){
    b.addEventListener('click',function(){
      g.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed','false')});
      b.setAttribute('aria-pressed','true');
      var v=b.getAttribute('data-value');
      items.forEach(function(i){i.classList.toggle('hidden',v!=='All'&&i.getAttribute('data-cat')!==v)});
    });
  });
});

/* ---------- map on contact page ---------- */
(function(){var m=document.getElementById('map');if(m&&C.mapEmbedUrl){m.className='';m.innerHTML='<iframe loading="lazy" title="Map to AGSEM" src="'+C.mapEmbedUrl+'"></iframe>'}})();

/* ---------- contact and charter forms (email) ---------- */
document.querySelectorAll('form[data-form]').forEach(function(f){
  f.addEventListener('submit',function(e){
    e.preventDefault();
    var st=f.querySelector('.status');
    if(f.querySelector('.honey input').value)return;
    var data=new FormData(f);
    if(C.formEndpoint){
      fetch(C.formEndpoint,{method:'POST',body:data,headers:{'Accept':'application/json'}}).then(function(r){
        if(r.ok){f.reset();st.textContent='Thank you. We received your message and will get back to you.'}else{st.textContent='Sorry, that did not send. Please email us directly.'}
      }).catch(function(){st.textContent='Sorry, that did not send. Please email us directly.'});
    }else{
      var lines=[];f.querySelectorAll('.fld').forEach(function(d){
        var el=d.querySelector('input,select,textarea');if(!el||el.type==='file'||!el.name)return;
        var lab=d.querySelector('label').childNodes[0].textContent.trim();lines.push(lab+': '+el.value)});
      var subj=f.getAttribute('data-subject');
      var sel=f.querySelector('select');if(sel)subj+=' - '+sel.value;
      location.href='mailto:'+(f.getAttribute('data-to')||C.quoteEmail)+'?subject='+encodeURIComponent(subj)+'&body='+encodeURIComponent(lines.join('\n'));
      st.textContent='Your email app should open with the message filled in. Press send there to finish.';
    }
  });
});

/* ---------- equipment photo thumbnails ---------- */
document.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('.thumbs button');if(!b)return;
  var card=b.closest('.eq'),main=card.querySelector('.eq-ph img');
  main.src=b.getAttribute('data-src');
  card.querySelectorAll('.thumbs button').forEach(function(x){x.removeAttribute('aria-current')});
  b.setAttribute('aria-current','true');
});

/* ---------- GSE fleet (data/fleet.json) ---------- */
(function(){
  var grid=document.getElementById('fleet');if(!grid)return;
  Promise.all([getJSON('data/fleet.json'),getJSON('data/stations.json')]).then(function(r){
    var fleet=r[0],stations=r[1].stations,units=fleet.units||[];
    var byId={};stations.forEach(function(s){byId[s.id]=s});
    var q=new URLSearchParams(location.search),cat=q.get('type')||'All',st=q.get('station')||'all';
    var catBox=document.getElementById('fl-cat'),stBox=document.getElementById('fl-st'),count=document.getElementById('fl-count');
    var cats=['All'].concat(fleet.categories||[]);
    var used=stations.filter(function(s){return units.some(function(u){return u.deployed===s.id})});
    function buttons(box,list,cur,key){
      box.innerHTML=list.map(function(o){return '<button type="button" data-v="'+esc(o.v)+'" aria-pressed="'+(o.v===cur)+'">'+esc(o.t)+'</button>'}).join('');
      box.onclick=function(e){var b=e.target.closest('button');if(!b)return;if(key==='cat')cat=b.getAttribute('data-v');else st=b.getAttribute('data-v');sync()};
    }
    function card(u){
      var s=byId[u.deployed],ph=u.photos||[];
      var thumbs=ph.length>1?'<div class="thumbs">'+ph.map(function(p,i){return '<button type="button" aria-label="'+esc(u.name)+', photo '+(i+1)+'" data-src="'+esc(p)+'"'+(i?'':' aria-current="true"')+'><img src="'+esc(p)+'" alt="" loading="lazy"></button>'}).join('')+'</div>':'';
      var specs=(u.specs||[]).length?'<dl class="eq-specs">'+u.specs.map(function(x){return '<div><dt>'+esc(x[0])+'</dt><dd>'+esc(x[1])+'</dd></div>'}).join('')+'</dl>':'';
      return '<article class="eq"><div class="eq-ph">'+(ph[0]?'<img src="'+esc(ph[0])+'" alt="'+esc(u.name)+'" loading="lazy">':'')+'</div>'+thumbs+
        '<div class="b"><p class="eq-type">'+esc(u.type)+'</p><h2>'+esc(u.name)+'</h2>'+
        '<p class="eq-dep">Deployed at <a href="outstations.html#'+esc(u.deployed)+'">'+esc(s?s.name+' ('+s.code+')':u.deployed)+'</a></p>'+specs+
        '<p class="eq-note">'+((u.specs||[]).length?'Typical specs for this model. Ask us for this unit\'s exact specs, condition and availability.':'Ask us for full specs, condition and availability.')+'</p>'+
        '<a class="pill pill-blue" href="contact.html?type=GSE%20rental&amp;unit='+encodeURIComponent(u.name)+'">Ask about this unit</a></div></article>';
    }
    function sync(){
      buttons(catBox,cats.map(function(c){return{v:c,t:c==='All'?'All types':c}}),cat,'cat');
      buttons(stBox,[{v:'all',t:'All stations'}].concat(used.map(function(s){return{v:s.id,t:s.name}})),st,'st');
      var list=units.filter(function(u){return(cat==='All'||u.category===cat)&&(st==='all'||u.deployed===st)});
      grid.innerHTML=list.length?list.map(card).join(''):'<p class="fl-empty">No units match these filters. <button type="button" class="lnk" id="fl-reset">Show all units</button></p>';
      var rs=document.getElementById('fl-reset');if(rs)rs.onclick=function(){cat='All';st='all';sync()};
      count.textContent='Showing '+list.length+' of '+units.length+' unit'+(units.length===1?'':'s');
      var p=new URLSearchParams();if(cat!=='All')p.set('type',cat);if(st!=='all')p.set('station',st);
      history.replaceState(null,'',location.pathname+(p.toString()?'?'+p:''));
    }
    if(cats.indexOf(cat)<0)cat='All';if(st!=='all'&&!byId[st])st='all';
    sync();
  }).catch(function(){grid.innerHTML='<p class="fl-empty">The fleet list could not load. Please refresh the page, or <a href="contact.html?type=GSE%20rental">ask us</a> for the list.</p>'});
})();

/* ---------- units deployed at each outstation ---------- */
(function(){
  var boxes=document.querySelectorAll('.os-units');if(!boxes.length)return;
  getJSON('data/fleet.json').then(function(f){
    boxes.forEach(function(box){
      var id=box.getAttribute('data-station'),list=(f.units||[]).filter(function(u){return u.deployed===id});
      if(!list.length){box.querySelector('.os-none').textContent='No ground support equipment is listed at this station yet.';return}
      box.querySelector('.os-none').outerHTML='<ul class="os-ul">'+list.map(function(u){return '<li>'+esc(u.name)+'</li>'}).join('')+'</ul><a class="os-all" href="equipment.html?station='+encodeURIComponent(id)+'">See '+list.length+' unit'+(list.length===1?'':'s')+' in the GSE fleet</a>';
    });
  }).catch(function(){});
})();

/* ---------- open positions (posted in the admin dashboard; data/jobs.json if the site runs without the Worker) ---------- */
(function(){
  var box=document.getElementById('jobs');if(!box)return;
  var fromApi=true;
  var jobsReq=getJSON((C.apiBase||'')+'/api/jobs').catch(function(){fromApi=false;return getJSON('data/jobs.json')});
  Promise.all([jobsReq,getJSON('data/stations.json')]).then(function(r){
    var byId={};r[1].stations.forEach(function(s){byId[s.id]=s});
    var jobs=(r[0].jobs||[]).filter(function(j){return fromApi||!j.draft||LOCAL});
    if(!jobs.length)return;
    var sel=document.getElementById('a-pos');
    box.innerHTML=jobs.map(function(j){
      var s=byId[j.station];
      return '<article class="jb-i"><div class="jb-h"><h3>'+esc(j.title)+'</h3><p class="jb-meta">'+esc((s?s.name+' station':'Any station')+(j.type?', '+j.type.toLowerCase():''))+(j.draft?' <span class="jb-draft">Sample, local preview only</span>':'')+'</p></div>'+
        '<div class="jb-b"><p>'+esc(j.summary)+'</p>'+((j.requirements||[]).length?'<ul>'+j.requirements.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ul>':'')+
        '<a class="pill pill-outline" href="#apply" data-pos="'+esc(j.title)+'" data-st="'+esc(s?s.name:'Any')+'">Apply for this position</a></div></article>';
    }).join('');
    jobs.forEach(function(j){var o=document.createElement('option');o.textContent=j.title;sel.appendChild(o)});
    box.addEventListener('click',function(e){var a=e.target.closest('[data-pos]');if(!a)return;
      sel.value=a.getAttribute('data-pos');var stSel=document.getElementById('a-st');if(stSel)stSel.value=a.getAttribute('data-st');
      setTimeout(function(){document.getElementById('a-name').focus({preventScroll:true})},400)});
  }).catch(function(){});
})();

/* ---------- careers application with CV upload ---------- */
(function(){
  var f=document.querySelector('form[data-apply]');if(!f)return;
  var MAX=5*1024*1024,OK=['pdf','doc','docx'];
  var cv=f.querySelector('#a-cv'),note=f.querySelector('.cv-note'),st=f.querySelector('.status'),btn=f.querySelector('button[type=submit]');
  function kb(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
  function fileError(){
    var file=cv.files[0];if(!file)return 'Attach your CV.';
    var ext=(file.name.split('.').pop()||'').toLowerCase();
    if(OK.indexOf(ext)<0)return 'Your CV must be a PDF or Word file (.pdf, .doc or .docx).';
    if(file.size>MAX)return 'Your CV is '+kb(file.size)+'. The limit is 5 MB.';
    return '';
  }
  cv.addEventListener('change',function(){var file=cv.files[0],err=file?fileError():'';
    note.textContent=err||(file?file.name+' ('+kb(file.size)+')':'');note.classList.toggle('err',!!err);cv.setAttribute('aria-invalid',!!err)});
  function mark(el,msg){
    var fld=el.closest('.fld,.chk'),m=fld.querySelector('.f-err');
    if(msg){if(!m){m=document.createElement('p');m.className='f-err';fld.appendChild(m)}m.textContent=msg;el.setAttribute('aria-invalid','true')}
    else{if(m)m.remove();el.removeAttribute('aria-invalid')}
    return !msg;
  }
  f.addEventListener('submit',function(e){
    e.preventDefault();
    if(f.querySelector('.honey input').value)return;
    var name=f.querySelector('#a-name'),mail=f.querySelector('#a-mail'),ok=f.querySelector('#a-ok');
    var good=[mark(name,name.value.trim()?'':'Enter your full name.'),
      mark(mail,/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value.trim())?'':'Enter a valid email address.'),
      mark(cv,fileError()),
      mark(ok,ok.checked?'':'Tick the box to agree to how we use your details.')];
    if(good.indexOf(false)>=0){st.className='status err';st.textContent='Please fix the highlighted fields.';f.querySelector('[aria-invalid=true]').focus();return}
    btn.disabled=true;var bt=btn.textContent;btn.textContent='Sending...';st.className='status';st.textContent='Uploading your application. Please wait.';
    fetch(API+'/api/apply',{method:'POST',body:new FormData(f),headers:{accept:'application/json'}}).then(function(r){
      return r.json().catch(function(){return{}}).then(function(d){return{ok:r.ok,status:r.status,d:d}});
    }).then(function(x){
      if(x.ok&&x.d.ok){
        f.innerHTML='<h2>Application sent</h2><p class="done">Thank you, '+esc(name.value.trim().split(' ')[0])+'. We received your application and CV. Our team will contact you if you are shortlisted.</p><p class="fine">Reference: '+esc(x.d.id||'')+'</p>';
        f.setAttribute('tabindex','-1');f.focus();return;
      }
      if(x.status>=400&&x.status<500&&x.d.error)throw{msg:x.d.error};
      throw{};
    }).catch(function(err){
      btn.disabled=false;btn.textContent=bt;st.className='status err';
      st.innerHTML=esc(err&&err.msg||'We could not send your application online.')+(err&&err.msg?'':' Please email your CV to <a href="mailto:blp@agsem.net?subject=Job%20application">blp@agsem.net</a> instead.');
    });
  });
})();

/* ---------- visitor counter (footer) ---------- */
(function(){
  var el=document.querySelector('[data-visits]');if(!el||C.visitorCounter===false)return;
  var d=new Date(),today=d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(),key='agsem-visit',seen=null;
  try{seen=localStorage.getItem(key)}catch(e){}
  var isNew=seen!==today;
  fetch(API+'/api/visit',{method:isNew?'POST':'GET',headers:{accept:'application/json'}}).then(function(r){return r.ok?r.json():null}).then(function(x){
    if(!x||typeof x.visitors!=='number')return;
    if(isNew)try{localStorage.setItem(key,today)}catch(e){}
    el.textContent=x.visitors.toLocaleString('en-PH');el.closest('.visits').hidden=false;
  }).catch(function(){});
})();

/* ---------- gallery lightbox (news pages) ---------- */
(function(){
  var lb=document.querySelector('.lb');if(!lb)return;
  var items=[].slice.call(document.querySelectorAll('.gal-i')),img=lb.querySelector('img'),i=0,last=null;
  function show(k){i=(k+items.length)%items.length;img.src=items[i].getAttribute('data-full');img.alt=items[i].querySelector('img').alt}
  function open(k){last=document.activeElement;show(k);lb.hidden=false;document.body.style.overflow='hidden';lb.querySelector('.lb-x').focus()}
  function close(){lb.hidden=true;document.body.style.overflow='';if(last)last.focus()}
  items.forEach(function(b,k){b.addEventListener('click',function(){open(k)})});
  lb.querySelector('.lb-x').addEventListener('click',close);
  lb.querySelector('.lb-p').addEventListener('click',function(){show(i-1)});
  lb.querySelector('.lb-n').addEventListener('click',function(){show(i+1)});
  lb.addEventListener('click',function(e){if(e.target===lb)close()});
  document.addEventListener('keydown',function(e){if(lb.hidden)return;if(e.key==='Escape')close();if(e.key==='ArrowLeft')show(i-1);if(e.key==='ArrowRight')show(i+1)});
  if(items.length<2){lb.querySelector('.lb-p').hidden=true;lb.querySelector('.lb-n').hidden=true}
})();

/* ---------- optional Cloudflare Web Analytics (cookie-free), only when a token is set in config.js ---------- */
(function(){var t=C.cfAnalyticsToken;if(!t)return;var s=document.createElement('script');s.defer=true;s.src='https://static.cloudflareinsights.com/beacon.min.js';s.setAttribute('data-cf-beacon',JSON.stringify({token:t}));document.head.appendChild(s)})();

/* ---------- chat button (Viber, WhatsApp, 24/7 operations) ---------- */
(function(){
  var box=document.querySelector('[data-chat]'); if(!box) return;
  var btn=box.querySelector('.chat-btn'), pop=box.querySelector('.chat-pop');
  function set(open){ pop.hidden=!open; btn.setAttribute('aria-expanded',String(open)); box.classList.toggle('open',open); }
  btn.addEventListener('click',function(e){ e.stopPropagation(); set(pop.hidden); });
  document.addEventListener('click',function(e){ if(!pop.hidden && !box.contains(e.target)) set(false); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape' && !pop.hidden){ set(false); btn.focus(); } });
})();
