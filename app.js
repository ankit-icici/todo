/* ============================================================
   Off Your Mind — one list, on this phone.
   No frameworks, no build step, no dependencies, no server.
   ============================================================ */

const DAY = 864e5;
const $ = s => document.querySelector(s);
const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; };

let state = { v:4, theme:null, tasks:[] };   // theme null = follow the phone
let busy = false;

/* ---------- storage: IndexedDB, with graceful fallbacks ---------- */
const store = (() => {
  let mem = new Map(), db = null;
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
      try { db = await openDb(); } catch(e){ console.warn('No durable storage here.'); }
    },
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
const SUN  = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3.1"/><path d="M8 .9v1.7M8 13.4V15M2.1 2.1l1.2 1.2M12.7 12.7l1.2 1.2M.9 8h1.7M13.4 8H15M2.1 13.9l1.2-1.2M12.7 3.3l1.2-1.2"/></svg>';
const MOON = '<svg viewBox="0 0 16 16"><path d="M13.4 9.9A5.7 5.7 0 0 1 6.1 2.6a5.9 5.9 0 1 0 7.3 7.3z"/></svg>';
const media = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
const isDark = () => state.theme === 'dark' || (state.theme == null && !!(media && media.matches));

function applyTheme(){
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const tc = $('#tc');
  if (tc) tc.setAttribute('content', dark ? '#141B17' : '#E7EDE7');
  const b = $('#theme');
  b.innerHTML = dark ? SUN : MOON;                       // show what tapping will do
  b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
if (media && media.addEventListener)
  media.addEventListener('change', () => { if (state.theme == null) applyTheme(); });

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

/* ---------- render ---------- */
const TICK  = '<svg viewBox="0 0 12 12"><path d="M2 6.3 4.6 9 10 3"/></svg>';
const TRASH = '<svg viewBox="0 0 16 16"><path d="M3.5 4.5h9M6.4 4.5V3h3.2v1.5M4.8 4.5 5.4 13h5.2l.6-8.5"/></svg>';

function row(t){
  const li = el('li', 'row' + (t.done ? ' done' : ''));

  const chk = el('button','check');
  chk.innerHTML = TICK;
  chk.setAttribute('aria-label', (t.done ? 'Reopen: ' : 'Mark done: ') + t.text);
  chk.setAttribute('aria-pressed', t.done);
  chk.onclick = () => toggle(t.id, li);

  const body = el('div','body');
  body.append(el('span','text', t.text));
  if (t.done) body.append(el('div','meta', clearsIn(t.doneAt)));

  const del = el('button','ib trash');
  del.innerHTML = TRASH;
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

/* ---------- wiring ---------- */
$('#new').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = e.target.value.trim();
  if (!v) return;
  add(v);
  e.target.value = '';
});
$('#theme').onclick = () => { state.theme = isDark() ? 'light' : 'dark'; applyTheme(); save(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

/* ---------- start ---------- */
(async function init(){
  await store.init();
  try{
    const raw = await store.get('state');
    if (raw){
      const d = JSON.parse(raw);
      state.theme = (d.theme === 'dark' || d.theme === 'light') ? d.theme : null;
      state.tasks = Array.isArray(d.tasks) ? d.tasks
        : Array.isArray(d.profiles)                          // carried over from an earlier version
          ? d.profiles.flatMap(p => (p.open && p.open.tasks) || []).filter(t => !t.deleted)
          : [];
    }
  }catch(e){}
  applyTheme();
  render();
  setInterval(render, 30000);

  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
