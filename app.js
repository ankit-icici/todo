/* ============================================================
   Off Your Mind — one list, on this phone.
   No frameworks, no build step, no dependencies, no server.
   ============================================================ */

const DAY = 864e5, VER = '2.0';
const $ = s => document.querySelector(s);
const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; };

let state = { v:3, theme:'auto', tasks:[] };
let busy = false;

/* ---------- storage: IndexedDB, with graceful fallbacks ---------- */
const store = (() => {
  let mode = 'memory', mem = new Map(), db = null;
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('oym', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    setTimeout(() => rej(new Error('timeout')), 3000);
  });
  const tx = (fn, write) => new Promise((res, rej) => {
    const t = db.transaction('kv', write ? 'readwrite' : 'readonly');
    const rq = fn(t.objectStore('kv'));
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return {
    async init(){
      try { db = await openDb(); mode = 'on this device'; return; } catch(e){}
      if (window.storage) { mode = 'host'; return; }
      console.warn('No durable storage here — this session will not be saved.');
    },
    get mode(){ return mode; },
    async get(k){
      try{
        if (db) return (await tx(s => s.get(k))) ?? null;
        if (window.storage){ const r = await window.storage.get(k); return r ? r.value : null; }
      }catch(e){}
      return mem.has(k) ? mem.get(k) : null;
    },
    async set(k, v){
      mem.set(k, v);
      try{
        if (db) return void await tx(s => s.put(v, k), true);
        if (window.storage) return void await window.storage.set(k, v);
      }catch(e){ console.warn('save failed', e); }
    }
  };
})();

let saveTimer;
function save(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set('state', JSON.stringify(state)), 120);
}

/* ---------- theme ---------- */
const media = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme(){
  const dark = state.theme === 'dark' || (state.theme === 'auto' && media && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const tc = $('#tc');
  if (tc) tc.setAttribute('content', dark ? '#141B17' : '#E7EDE7');
}
if (media && media.addEventListener)
  media.addEventListener('change', () => { if (state.theme === 'auto') applyTheme(); });

/* ---------- time ---------- */
function clearsIn(doneAt){
  const left = doneAt + DAY - Date.now();
  if (left <= 0) return 'clearing';
  const h = Math.floor(left / 36e5);
  return h >= 1 ? `clears in ${h}h` : `clears in ${Math.max(1, Math.round(left/6e4))}m`;
}

/* ---------- tasks ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function add(text){
  state.tasks.unshift({id:uid(), text, createdAt:Date.now(), done:false, doneAt:null});
  save(); render();
}
function toggle(id, li){
  const t = state.tasks.find(x => x.id === id);
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  save();
  busy = true;
  li.classList.toggle('done', t.done);
  setTimeout(() => { busy = false; render(); }, t.done ? 480 : 200);
}
function drop(id, li){
  busy = true;
  li.classList.add('leaving');
  setTimeout(() => {
    state.tasks = state.tasks.filter(x => x.id !== id);
    save(); busy = false; render();
  }, 290);
}
/* crossed-off tasks remove themselves a day later */
function sweep(){
  const before = state.tasks.length;
  state.tasks = state.tasks.filter(t => !(t.done && Date.now() - t.doneAt > DAY));
  if (state.tasks.length !== before) save();
}

/* ---------- bits ---------- */
function toast(msg){
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
const ICON = {
  tick:'<svg viewBox="0 0 12 12"><path d="M2 6.3 4.6 9 10 3"/></svg>',
  trash:'<svg viewBox="0 0 16 16"><path d="M3.5 4.5h9M6.4 4.5V3h3.2v1.5M4.8 4.5 5.4 13h5.2l.6-8.5"/></svg>'
};

/* ---------- render ---------- */
function row(t){
  const li = el('li', 'row' + (t.done ? ' done' : ''));

  const chk = el('button','check');
  chk.innerHTML = ICON.tick;
  chk.setAttribute('aria-label', (t.done ? 'Reopen: ' : 'Mark done: ') + t.text);
  chk.setAttribute('aria-pressed', t.done);
  chk.onclick = () => toggle(t.id, li);

  const body = el('div','body');
  body.append(el('span','text', t.text));
  if (t.done) body.append(el('div','meta', clearsIn(t.doneAt)));

  const del = el('button','ib trash');
  del.innerHTML = ICON.trash;
  del.setAttribute('aria-label','Delete: ' + t.text);
  del.onclick = () => drop(t.id, li);

  li.append(chk, body, del);
  return li;
}

function render(){
  if (busy) return;
  sweep();

  $('#today').textContent = new Date().toLocaleDateString([], {weekday:'long', day:'numeric', month:'long'});
  const open = state.tasks.filter(t => !t.done);
  const done = state.tasks.filter(t => t.done).sort((a,b) => b.doneAt - a.doneAt);
  $('#count').textContent = open.length ? open.length + ' open' : 'all clear';

  const main = $('#main');
  main.textContent = '';
  if (!open.length && !done.length)
    main.append(el('p','empty','Nothing here yet. Start with the thing that has been nagging you longest.'));
  if (open.length){
    const ul = el('ul');
    open.forEach(t => ul.append(row(t)));
    main.append(ul);
  }
  if (done.length){
    const ul = el('ul');
    done.forEach(t => ul.append(row(t)));
    main.append(el('div','slab','Done · clearing'), ul);
  }
}

/* ---------- settings ---------- */
function sheet(){
  const wrap = $('#sheet');
  wrap.style.display = ''; wrap.textContent = '';
  const close = () => { wrap.style.display = 'none'; };

  const scrim = el('div','scrim'); scrim.onclick = close;
  const card = el('div','card');
  card.append(el('div','grab'));
  wrap.append(scrim, card);

  /* appearance */
  const ap = el('div','block');
  ap.append(el('h5','','Appearance'));
  const seg = el('div','seg');
  [['auto','Match phone'],['light','Light'],['dark','Dark']].forEach(([v, label]) => {
    const b = el('button','',label);
    b.setAttribute('aria-pressed', state.theme === v);
    b.onclick = () => { state.theme = v; applyTheme(); save(); sheet(); };
    seg.append(b);
  });
  ap.append(seg);
  card.append(ap);

  /* backup */
  const bk = el('div','block');
  bk.append(el('h5','','Backup'));
  bk.append(el('p','','A plain file with every task in it. Keep one in your email now and then — it is the copy that survives a lost phone.'));
  const bb = el('div','btns');

  const exp = el('button','btn','Save a backup file');
  exp.onclick = () => {
    const payload = JSON.stringify({app:'off-your-mind', v:VER, at:new Date().toISOString(), state}, null, 2);
    const url = URL.createObjectURL(new Blob([payload], {type:'application/json'}));
    const a = el('a'); a.href = url;
    a.download = 'off-your-mind-' + new Date().toISOString().slice(0,10) + '.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Backup saved');
  };

  const file = el('input');
  file.type = 'file'; file.accept = 'application/json,.json'; file.style.display = 'none';
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try{
      const d = JSON.parse(await f.text());
      const incoming = (d.state || d).tasks;
      if (!Array.isArray(incoming)) throw new Error('bad file');
      const have = new Set(state.tasks.map(t => t.id));
      let added = 0;
      incoming.forEach(t => { if (t && t.id && !have.has(t.id)){ state.tasks.push(t); added++; } });
      state.tasks.sort((a,b) => b.createdAt - a.createdAt);
      save(); close(); render();
      toast(added ? added + (added === 1 ? ' task restored' : ' tasks restored') : 'Nothing new in that file');
    }catch(e){ toast('That file could not be read'); }
  };
  const imp = el('button','btn','Restore from a file');
  imp.onclick = () => file.click();

  bb.append(exp, imp, file);
  bk.append(bb);
  card.append(bk);

  /* clear */
  const cl = el('div','block');
  cl.append(el('h5','','Start over'));
  const cb = el('div','btns');
  const wipe = el('button','btn warn','Delete every task');
  wipe.onclick = () => {
    if (!confirm('Delete all ' + state.tasks.length + ' tasks? This cannot be undone.')) return;
    state.tasks = []; save(); close(); render(); toast('All tasks deleted');
  };
  cb.append(wipe);
  cl.append(cb);
  card.append(cl);

  /* about */
  const ab = el('div','block');
  ab.append(el('h5','','About'));
  ab.append(el('p','', 'Off Your Mind ' + VER + ' · saved ' + store.mode +
    (window.matchMedia && matchMedia('(display-mode: standalone)').matches ? ' · installed' : ' · in browser')));
  ab.append(el('p','','On iPhone: Safari, then Share → Add to Home Screen. On Android: Chrome menu → Install app. Installed, it opens instantly and works with no signal.'));
  card.append(ab);
}

/* ---------- wiring ---------- */
$('#new').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = e.target.value.trim();
  if (!v) return;
  add(v);
  e.target.value = '';
});
$('#cog').onclick = sheet;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('#sheet').style.display = 'none';
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

/* ---------- start ---------- */
(async function init(){
  await store.init();
  try{
    const raw = await store.get('state');
    if (raw){
      const d = JSON.parse(raw);
      state.theme = d.theme || 'auto';
      state.tasks = Array.isArray(d.tasks) ? d.tasks
        : Array.isArray(d.profiles) ?                       // carried over from an earlier version
          d.profiles.flatMap(p => (p.open && p.open.tasks) || []).filter(t => !t.deleted) : [];
    }
  }catch(e){}
  applyTheme();
  render();
  setInterval(() => { if ($('#sheet').style.display === 'none') render(); }, 30000);

  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
