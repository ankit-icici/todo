/* ============================================================
   Off Your Mind — a shared to-do list that outlives its author.
   No frameworks, no build step, no dependencies. One file.
   Your phone is the source of truth; sync is optional.
   ============================================================ */

const DAY = 864e5, VER = '1.0';
const $ = s => document.querySelector(s);
const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; };

/* ---------- 1. storage: IndexedDB, with graceful fallbacks ---------- */
const store = (() => {
  let mode = 'mem', mem = new Map(), db = null;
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
      try { db = await openDb(); mode = 'idb'; return; } catch(e){}
      if (window.storage) { mode = 'host'; return; }
      console.warn('No durable storage available; this session will not persist.');
    },
    get mode(){ return mode; },
    async get(k){
      try{
        if (mode === 'idb') return (await tx(s => s.get(k))) ?? null;
        if (mode === 'host'){ const r = await window.storage.get(k); return r ? r.value : null; }
      }catch(e){}
      return mem.has(k) ? mem.get(k) : null;
    },
    async set(k, v){
      mem.set(k, v);
      try{
        if (mode === 'idb') return void await tx(s => s.put(v, k), true);
        if (mode === 'host') return void await window.storage.set(k, v);
      }catch(e){ console.warn('save failed', e); }
    }
  };
})();

/* ---------- 2. crypto: PIN -> key -> AES-GCM ---------- */
const TE = new TextEncoder(), TD = new TextDecoder();
const canCrypt = !!(window.crypto && crypto.subtle);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ITER = 310000;

async function deriveKey(pin, saltB64){
  const base = await crypto.subtle.importKey('raw', TE.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2', salt:unb64(saltB64), iterations:ITER, hash:'SHA-256'},
    base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function seal(key, obj){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, TE.encode(JSON.stringify(obj)));
  return {iv:b64(iv), ct:b64(ct)};
}
async function unseal(key, blob){
  const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(blob.iv)}, key, unb64(blob.ct));
  return JSON.parse(TD.decode(pt));
}
const rand = n => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[^a-zA-Z0-9]/g,'').slice(0, n);
const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
const digits4 = () => {
  let c; do { c = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4,'0'); }
  while (['0000','1111','1234','0123'].includes(c));
  return c;
};
/* Each locked list has its own random data key. The list is encrypted with that
   key, and the key itself is wrapped twice: once under the person's 4 digits,
   and once under the admin's public key so a forgotten code can be reissued. */
const newDK = () => crypto.subtle.generateKey({name:'AES-GCM', length:256}, true, ['encrypt','decrypt']);
const impDK = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt','decrypt']);
const rawOf = k => crypto.subtle.exportKey('raw', k);

async function wrapUnderCode(dk, code, salt){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await deriveKey(code, salt), await rawOf(dk));
  return {iv:b64(iv), ct:b64(ct)};
}
async function unwrapUnderCode(w, code, salt){
  return impDK(await crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(w.iv)}, await deriveKey(code, salt), unb64(w.ct)));
}
const impPub  = j => crypto.subtle.importKey('jwk', j, {name:'RSA-OAEP', hash:'SHA-256'}, false, ['encrypt']);
const impPriv = p => crypto.subtle.importKey('pkcs8', p, {name:'RSA-OAEP', hash:'SHA-256'}, true, ['decrypt']);
async function wrapUnderAdmin(dk){
  if (!state.admin) return null;
  const ct = await crypto.subtle.encrypt({name:'RSA-OAEP'}, await impPub(state.admin.pub), await rawOf(dk));
  return {ct:b64(ct)};
}
async function unwrapUnderAdmin(w){
  if (!adminKey) throw new Error('Admin is not signed in');
  return impDK(await crypto.subtle.decrypt({name:'RSA-OAEP'}, adminKey, unb64(w.ct)));
}
async function sealBytes(bytes, pass){
  const salt = newSalt(), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await deriveKey(pass, salt), bytes);
  return {salt, iv:b64(iv), ct:b64(ct)};
}
async function openBytes(blob, pass){
  return crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(blob.iv)}, await deriveKey(pass, blob.salt), unb64(blob.ct));
}

/* ---------- 3. state ---------- */
let state = { v:2, spaceId:'', sync:{apiKey:'', projectId:''}, profiles:[], admin:null };
const unlocked = {};          // profileId -> {key, tasks}   (never persisted)
let adminKey = null;          // admin's private key, this session only
let me = null;                // current profile id
let busy = false, hiddenAt = 0, flash = null;

const live = () => state.profiles.filter(p => !p.deleted);
const profile = id => state.profiles.find(p => p.id === id);
const current = () => profile(me);
const initials = n => n.trim().split(/\s+/).map(w => w[0]).join('').slice(0,2).toUpperCase() || '?';
const isAdmin = id => !!(state.admin && state.admin.profileId === id);
const adminName = () => { const a = state.admin && profile(state.admin.profileId); return a ? a.name : 'the admin'; };

function tasksOf(p){
  if (!p) return null;
  if (!p.lock) return (p.open && p.open.tasks) || [];
  return unlocked[p.id] ? unlocked[p.id].tasks : null;
}
async function persist(){
  await store.set('state', JSON.stringify(state));
  await store.set('lastProfile', me || '');
}
async function commit(p, tasks){
  p.rev = Date.now();
  if (p.lock){ unlocked[p.id].tasks = tasks; p.enc = await seal(unlocked[p.id].key, {tasks}); }
  else p.open = {tasks};
  await persist();
  queueSync();
}

/* ---------- 3b. locking, unlocking, and admin reissue ---------- */
async function unlockProfile(p, code){
  let dk, tasks;
  if (!p.wrapPin){                       // a list locked by an older version of the app
    const legacy = await deriveKey(code, p.lock.salt);
    tasks = (await unseal(legacy, p.enc)).tasks || [];
    dk = await newDK();
    p.wrapPin = await wrapUnderCode(dk, code, p.lock.salt);
    p.enc = await seal(dk, {tasks});
    p.rev = Date.now();
  } else {
    dk = await unwrapUnderCode(p.wrapPin, code, p.lock.salt);   // throws if the code is wrong
    tasks = (await unseal(dk, p.enc)).tasks || [];
  }
  unlocked[p.id] = {key:dk, tasks};
  if (state.admin && !p.wrapAdmin){ p.wrapAdmin = await wrapUnderAdmin(dk); p.rev = Date.now(); }
  if (isAdmin(p.id) && state.admin.privPin){
    try { adminKey = await impPriv(await openBytes(state.admin.privPin, code)); } catch(e){ adminKey = null; }
  }
  await persist(); queueSync();
  return true;
}
async function setCode(p, code){
  if (isAdmin(p.id) && state.admin.privPin && !adminKey)
    throw new Error('Open this list with your current code first');
  const dk = unlocked[p.id] ? unlocked[p.id].key : await newDK();
  const tasks = tasksOf(p) || [];
  const salt = newSalt();
  p.lock = {salt, iterations:ITER};
  p.wrapPin = await wrapUnderCode(dk, code, salt);
  p.wrapAdmin = await wrapUnderAdmin(dk);
  p.enc = await seal(dk, {tasks});
  delete p.open;
  p.rev = Date.now();
  unlocked[p.id] = {key:dk, tasks};
  if (isAdmin(p.id) && adminKey){        // the admin's key rides along with the admin's code
    state.admin.privPin = await sealBytes(await crypto.subtle.exportKey('pkcs8', adminKey), code);
    state.admin.rev = Date.now();
  }
  await persist(); queueSync();
}
/* admin issues fresh digits for someone who forgot theirs; the list is untouched */
async function reissueCode(p){
  const dk = unlocked[p.id] ? unlocked[p.id].key
           : p.wrapAdmin   ? await unwrapUnderAdmin(p.wrapAdmin)
           : null;
  if (!dk) throw new Error(p.name + ' has no recovery key yet — that list must be opened once first');
  const code = digits4(), salt = newSalt();
  p.lock = {salt, iterations:ITER};
  p.wrapPin = await wrapUnderCode(dk, code, salt);
  p.rev = Date.now();
  await persist(); queueSync();
  return code;
}
async function clearCode(p){
  if (isAdmin(p.id)) throw new Error('The admin list has to keep a code — turn off admin first');
  const dk = unlocked[p.id] ? unlocked[p.id].key
           : p.wrapAdmin   ? await unwrapUnderAdmin(p.wrapAdmin) : null;
  if (!dk) throw new Error('No recovery key for this list');
  const tasks = (await unseal(dk, p.enc)).tasks || [];
  p.open = {tasks}; p.lock = null;
  delete p.wrapPin; delete p.wrapAdmin; delete p.enc;
  p.rev = Date.now();
  delete unlocked[p.id];
  await persist(); queueSync();
}
/* set up (or move) the admin role. Needs the admin's own 4 digits in hand. */
async function setupAdmin(p, code){
  const pair = await crypto.subtle.generateKey(
    {name:'RSA-OAEP', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'},
    true, ['encrypt','decrypt']);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  state.admin = {
    profileId: p.id,
    pub: await crypto.subtle.exportKey('jwk', pair.publicKey),
    privPin: await sealBytes(pkcs8, code),
    rev: Date.now()
  };
  adminKey = pair.privateKey;
  await setCode(p, code);                       // the admin's own list carries the same code
  p.wrapAdmin = await wrapUnderAdmin(unlocked[p.id].key);
  await persist(); queueSync();
}
/* ---------- 4. time helpers ---------- */
const clock = t => new Date(t).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
const midnight = d => { const x = new Date(d); x.setHours(0,0,0,0); return x.getTime(); };
function whenLabel(t){
  const days = Math.round((midnight(t) - midnight(Date.now())) / DAY);
  if (days === 0) return clock(t);
  if (days === 1) return 'Tmr ' + clock(t);
  if (days === -1) return 'Yst ' + clock(t);
  const d = new Date(t);
  return (days > 1 && days < 7 ? d.toLocaleDateString([], {weekday:'short'})
                               : d.toLocaleDateString([], {day:'numeric', month:'short'})) + ' ' + clock(t);
}
function clearsIn(doneAt){
  const left = doneAt + DAY - Date.now();
  if (left <= 0) return 'clearing';
  const h = Math.floor(left / 36e5);
  return h >= 1 ? `clears in ${h}h` : `clears in ${Math.max(1, Math.round(left/6e4))}m`;
}
/* ---------- 5. task operations ---------- */
async function addTask(text){
  const p = current(), list = tasksOf(p);
  list.unshift({id:rand(10), text, createdAt:Date.now(), updatedAt:Date.now(),
                done:false, doneAt:null});
  await commit(p, list); render();
}
async function toggle(id, li){
  const p = current(), list = tasksOf(p), t = list.find(x => x.id === id);
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null;
  t.updatedAt = Date.now();
  await commit(p, list);
  busy = true;
  li.classList.toggle('done', t.done);
  setTimeout(() => { busy = false; render(); }, t.done ? 480 : 200);
}
async function drop(id, li){
  busy = true; li.classList.add('leaving');
  const p = current(), list = tasksOf(p), t = list.find(x => x.id === id);
  t.deleted = true; t.updatedAt = Date.now();
  await commit(p, list);
  setTimeout(() => { busy = false; render(); }, 290);
}
/* self-clearing: done > 24h becomes a tombstone so other devices clear it too */
function sweep(){
  const p = current(); if (!p) return;
  const list = tasksOf(p); if (!list) return;
  let touched = false;
  list.forEach(t => {
    if (!t.deleted && t.done && Date.now() - t.doneAt > DAY){ t.deleted = true; t.updatedAt = Date.now(); touched = true; }
  });
  const kept = list.filter(t => !(t.deleted && Date.now() - t.updatedAt > 30*DAY));
  if (kept.length !== list.length) touched = true;
  if (touched) commit(p, kept);
  return kept;
}

/* ---------- 6. sync: Firestore over plain REST ---------- */
let lastSync = 0, syncErr = null, syncing = false, syncTimer = null, dirty = false;
const configured = () => !!(state.sync.apiKey && state.sync.projectId);

async function token(){
  const {apiKey} = state.sync;
  let a = JSON.parse(await store.get('auth') || 'null');
  if (a && a.exp > Date.now() + 6e4) return a.idToken;
  if (a && a.refreshToken){
    const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${apiKey}`, {
      method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:`grant_type=refresh_token&refresh_token=${encodeURIComponent(a.refreshToken)}`});
    if (r.ok){
      const d = await r.json();
      a = {idToken:d.id_token, refreshToken:d.refresh_token, exp:Date.now() + (+d.expires_in - 60)*1000};
      await store.set('auth', JSON.stringify(a)); return a.idToken;
    }
  }
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({returnSecureToken:true})});
  if (!r.ok){
    const e = await r.json().catch(() => ({}));
    throw new Error((e.error && e.error.message) || 'sign-in failed (' + r.status + ')');
  }
  const d = await r.json();
  a = {idToken:d.idToken, refreshToken:d.refreshToken, exp:Date.now() + (+d.expiresIn - 60)*1000};
  await store.set('auth', JSON.stringify(a));
  return a.idToken;
}

function mergeProfiles(mine, theirs){
  const byId = new Map(mine.map(p => [p.id, p]));
  theirs.forEach(t => {
    const m = byId.get(t.id);
    if (!m){ byId.set(t.id, t); return; }
    // A locked profile is an opaque blob — newest whole version wins.
    if (m.lock || t.lock){ byId.set(t.id, (t.rev||0) > (m.rev||0) ? t : m); return; }
    const tasks = new Map(((m.open && m.open.tasks) || []).map(x => [x.id, x]));
    ((t.open && t.open.tasks) || []).forEach(x => {
      const c = tasks.get(x.id);
      if (!c || (x.updatedAt||0) > (c.updatedAt||0)) tasks.set(x.id, x);
    });
    byId.set(t.id, {
      ...m,
      name: (t.rev||0) > (m.rev||0) ? t.name : m.name,
      deleted: m.deleted || t.deleted,
      rev: Math.max(m.rev||0, t.rev||0),
      open: {tasks:[...tasks.values()]}
    });
  });
  return [...byId.values()];
}
/* after a merge, re-open any profile we hold a key for */
async function refreshUnlocked(){
  for (const id of Object.keys(unlocked)){
    const p = profile(id);
    if (!p || !p.lock || !p.enc){ delete unlocked[id]; continue; }
    try { unlocked[id].tasks = (await unseal(unlocked[id].key, p.enc)).tasks; }
    catch(e){ delete unlocked[id]; if (me === id){ me = null; showGate(); } }
  }
}

async function syncNow(manual){
  if (!configured()){ syncErr = null; paintSync(); return; }
  if (syncing) return;
  if (!navigator.onLine){ syncErr = 'No connection'; paintSync(); return; }
  syncing = true; paintSync();
  const {projectId} = state.sync;
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/spaces/${state.spaceId}`;
  let pulled = false;
  try{
    const t = await token();
    const head = {Authorization:'Bearer ' + t};
    const r = await fetch(url, {headers:head});
    if (r.ok){
      const doc = await r.json();
      const raw = doc.fields && doc.fields.blob && doc.fields.blob.stringValue;
      if (raw){
        const remote = JSON.parse(raw);
        const before = JSON.stringify([state.profiles, state.admin]);
        state.profiles = mergeProfiles(state.profiles, remote.profiles || []);
        if (remote.admin && (!state.admin || (remote.admin.rev||0) > (state.admin.rev||0)))
          state.admin = remote.admin;
        pulled = JSON.stringify([state.profiles, state.admin]) !== before;
        if (pulled) await refreshUnlocked();
      }
    } else if (r.status === 403 || r.status === 401){
      throw new Error('Permission denied — check your Firestore rules');
    } else if (r.status !== 404){
      throw new Error('Could not read (' + r.status + ')');
    }
    if (!dirty && !pulled && lastSync){ lastSync = Date.now(); syncErr = null; return; }
    const w = await fetch(url + '?updateMask.fieldPaths=blob&updateMask.fieldPaths=updatedAt', {
      method:'PATCH', headers:{...head, 'Content-Type':'application/json'},
      body:JSON.stringify({fields:{
        blob:{stringValue:JSON.stringify({profiles:state.profiles, admin:state.admin})},
        updatedAt:{integerValue:String(Date.now())}
      }})});
    if (!w.ok) throw new Error('Could not save (' + w.status + ')');
    dirty = false; lastSync = Date.now(); syncErr = null;
    await persist();
    if (manual) toast('Synced');
    render();
  }catch(e){
    syncErr = e.message || 'Sync failed';
    if (manual) toast(syncErr);
  }finally{
    syncing = false; paintSync();
  }
}
function queueSync(){
  dirty = true;
  if (!configured()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(false), 2500);
}
function paintSync(){
  document.querySelectorAll('[data-sync]').forEach(n => {
    n.className = 'stat' + (syncErr ? ' err' : configured() && lastSync ? ' ok' : '');
    n.textContent = '';
    n.append(el('i'), document.createTextNode(
      syncErr ? syncErr
      : syncing ? 'Syncing…'
      : !configured() ? 'Not set up — this phone only'
      : lastSync ? 'Synced ' + (Date.now()-lastSync < 6e4 ? 'just now' : whenLabel(lastSync))
      : 'Waiting for first sync'));
  });
}

/* ---------- 7. small UI bits ---------- */
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
const ICON = {
  tick:'<svg viewBox="0 0 12 12"><path d="M2 6.3 4.6 9 10 3"/></svg>',
  trash:'<svg viewBox="0 0 16 16"><path d="M3.5 4.5h9M6.4 4.5V3h3.2v1.5M4.8 4.5 5.4 13h5.2l.6-8.5"/></svg>'
};
function leave(){                     // step away from a list: forget every key held in memory
  Object.keys(unlocked).forEach(k => delete unlocked[k]);
  adminKey = null; me = null; persist();
}
function show(id){
  ['#gate','#app'].forEach(s => $(s).classList.toggle('hide', s !== id));
  window.scrollTo(0,0);
}

/* ---------- 8. the gate ---------- */
function showGate(){
  const box = $('#people'); box.textContent = '';
  live().forEach(p => {
    const b = el('button', 'person');
    b.append(el('span','av', initials(p.name)), el('b','',p.name),
             el('small','', (isAdmin(p.id) ? 'Admin · ' : '') + (p.lock ? 'Locked' : 'No code')));
    b.onclick = () => enter(p.id);
    box.append(b);
  });
  const add = el('button','person add', live().length ? 'Add someone' : 'Add the first person');
  add.onclick = addProfile;
  box.append(add);

  const f = $('#gateFoot'); f.textContent = '';
  const s = el('span','stat'); s.dataset.sync = '1'; f.append(s);
  const link = el('button','btn','Sync & settings'); link.style.marginTop = '12px';
  link.onclick = () => sheet(null);
  f.append(el('br'), link);
  paintSync();
  show('#gate');
}
async function addProfile(){
  const name = (prompt('Name for this list') || '').trim();
  if (!name) return;
  state.profiles.push({id:rand(10), name, createdAt:Date.now(), rev:Date.now(), lock:null, open:{tasks:[]}});
  await persist(); queueSync(); showGate();
}
function enter(id){
  const p = profile(id);
  if (p.lock && !unlocked[id]) return askPin(p);
  me = id; persist(); render();
}

/* ---------- 9. pin pad ---------- */
function askPin(p, opts = {}){
  const pad = $('#pin'); pad.classList.remove('hide');
  let digits = '';
  const title = opts.title || 'Enter code';
  const note  = opts.note  || p.name + "'s list";

  pad.textContent = '';
  const top = el('div','top');
  top.append(el('span','av', initials(p ? p.name : '·')), el('h3','',title), el('p','',note));
  const dots = el('div','dots');
  for (let i=0;i<4;i++) dots.append(el('i'));
  top.append(dots);
  const keys = el('div','pad');
  const draw = () => [...dots.children].forEach((d,i) => d.classList.toggle('f', i < digits.length));

  const done = async () => {
    const code = digits;
    digits = ''; draw();
    top.querySelector('p').textContent = 'Checking…';
    top.querySelector('p').className = '';
    const ok = await opts.onCode(code);
    if (ok === true){ pad.classList.add('hide'); return; }
    dots.classList.add('shake');
    setTimeout(() => dots.classList.remove('shake'), 400);
    top.querySelector('p').textContent = ok || 'That code did not work';
    top.querySelector('p').className = 'bad';
    if (navigator.vibrate) try{ navigator.vibrate(80); }catch(e){}
  };
  const tap = v => {
    if (digits.length >= 4) return;
    digits += v; draw();
    if (digits.length === 4) setTimeout(done, 130);
  };
  '123456789'.split('').forEach(n => { const b = el('button','',n); b.onclick = () => tap(n); keys.append(b); });
  const cancel = el('button','ghost','Cancel');
  cancel.onclick = () => { pad.classList.add('hide'); if (opts.onCancel) opts.onCancel(); };
  const zero = el('button','','0'); zero.onclick = () => tap('0');
  const back = el('button','ghost','⌫'); back.onclick = () => { digits = digits.slice(0,-1); draw(); };
  keys.append(cancel, zero, back);
  pad.append(top, keys);

  if (!opts.onCode) opts.onCode = async code => {
    try{ await unlockProfile(p, code); me = p.id; await persist(); render(); return true; }
    catch(e){ return 'Wrong code'; }
  };
}

/* ask for a new code twice, then hand it over */
function askNewCode(p, label, onDone){
  let first = null;
  const step = () => askPin(p, {
    title: first ? 'Type it again' : label,
    note:  first ? 'Confirming the code' : '4 digits for ' + p.name,
    onCode: async code => {
      if (!first){ first = code; setTimeout(step, 60); return true; }
      if (code !== first){ first = null; setTimeout(step, 1300); return 'Those did not match — starting again'; }
      try{ await onDone(code); return true; }
      catch(e){ return e.message || 'Could not set that code'; }
    }
  });
  step();
}

/* ---------- 10. the list ---------- */
function row(t){
  const li = el('li','row' + (t.done ? ' done' : ''));
  const chk = el('button','check');
  chk.innerHTML = ICON.tick;
  chk.setAttribute('aria-label', (t.done ? 'Reopen: ' : 'Mark done: ') + t.text);
  chk.setAttribute('aria-pressed', t.done);
  chk.onclick = () => toggle(t.id, li);

  const body = el('div','body');
  body.append(el('span','text', t.text));
  const meta = el('div','meta');
  if (t.done) meta.append(el('span','clearing', clearsIn(t.doneAt)));
  body.append(meta);

  const acts = el('div','acts');
  const del = el('button','ib trash');
  del.innerHTML = ICON.trash;
  del.setAttribute('aria-label','Delete: ' + t.text);
  del.onclick = () => drop(t.id, li);
  acts.append(del);

  li.append(chk, body, acts);
  return li;
}

function render(){
  if (!me || !current()){ showGate(); return; }
  show('#app');
  if (busy) return;
  const p = current();
  const all = (sweep() || tasksOf(p) || []).filter(t => !t.deleted);

  $('#av').textContent = initials(p.name);
  $('#name').textContent = p.name;
  $('#today').textContent = new Date().toLocaleDateString([], {weekday:'long', day:'numeric', month:'long'});

  const open = all.filter(t => !t.done).sort((a,b) => b.createdAt - a.createdAt);
  const done = all.filter(t => t.done).sort((a,b) => b.doneAt - a.doneAt);
  $('#count').textContent = open.length ? open.length + ' open' : 'all clear';

  const main = $('#main'); main.textContent = '';
  if (!open.length && !done.length)
    main.append(el('p','empty','Nothing here yet. Start with the thing that has been nagging you longest.'));
  if (open.length){ const ul = el('ul'); open.forEach(t => ul.append(row(t))); main.append(ul); }
  if (done.length){
    const ul = el('ul'); done.forEach(t => ul.append(row(t)));
    main.append(el('div','slab','Done · clearing'), ul);
  }
}

/* ---------- 11. settings sheet ---------- */
function sheet(){
  const wrap = $('#sheet'); wrap.classList.remove('hide'); wrap.textContent = '';
  const close = () => { wrap.classList.add('hide'); flash = null; };
  const scrim = el('div','scrim'); scrim.onclick = close;
  const card = el('div','card');
  card.append(el('div','grab'));
  wrap.append(scrim, card);

  const p = current();

  /* -- sync -- */
  const sy = el('div','block');
  sy.append(el('h5','','Sync between phones'));
  const st = el('span','stat'); st.dataset.sync = '1'; sy.append(st);
  sy.append(el('p','','Paste the two values from your own free Firebase project. Both phones need the same two values and the same space code.'));
  const f1 = el('label','field'), i1 = el('input');
  i1.placeholder = 'Web API key'; i1.value = state.sync.apiKey; i1.autocapitalize = 'off'; i1.spellcheck = false;
  f1.append(i1);
  const f2 = el('label','field'), i2 = el('input');
  i2.placeholder = 'Project ID'; i2.value = state.sync.projectId; i2.autocapitalize = 'off'; i2.spellcheck = false;
  f2.append(i2);
  const f3 = el('label','field'), i3 = el('input');
  i3.placeholder = 'Space code'; i3.value = state.spaceId; i3.autocapitalize = 'off'; i3.spellcheck = false;
  f3.append(i3);
  sy.append(f1, f2, f3);
  const sb = el('div','btns');
  const save = el('button','btn solid','Save & sync now');
  save.onclick = async () => {
    state.sync = {apiKey:i1.value.trim(), projectId:i2.value.trim()};
    const code = i3.value.trim();
    if (code && code !== state.spaceId){ state.spaceId = code; await store.set('auth',''); }
    await persist(); await syncNow(true); paintSync();
  };
  const copy = el('button','btn','Copy space code');
  copy.onclick = () => {
    navigator.clipboard?.writeText(state.spaceId).then(() => toast('Space code copied'))
      .catch(() => toast(state.spaceId));
  };
  sb.append(save, copy); sy.append(sb);
  card.append(sy);

  /* -- a one-off panel for whatever the last action produced -- */
  if (flash){
    const fl = el('div','block');
    fl.append(el('h5','', flash.title));
    fl.append(el('div','val', flash.value));
    const cp = el('button','btn','Copy');
    cp.onclick = () => navigator.clipboard?.writeText(flash.value)
      .then(() => toast('Copied')).catch(() => toast(flash.value));
    const bs = el('div','btns'); bs.append(cp);
    const dn = el('button','btn','Done');
    dn.onclick = () => { flash = null; sheet(); };
    bs.append(dn);
    fl.append(el('p','', flash.note), bs);
    card.insertBefore(fl, card.children[1] || null);
  }

  /* -- this list's code -- */
  if (p){
    if (p.lock && !p.wrapAdmin && state.admin && unlocked[p.id])   // catch up if admin arrived later
      wrapUnderAdmin(unlocked[p.id].key).then(w => { p.wrapAdmin = w; p.rev = Date.now(); persist(); queueSync(); });

    const lk = el('div','block');
    lk.append(el('h5','','Private code for ' + p.name));
    const mine = isAdmin(p.id), hasAdmin = !!state.admin;
    lk.append(el('p','',
      p.lock
        ? (mine
            ? 'Locked and encrypted. This code also unlocks the admin tools and the recovery keys for every other list, so it is the one code with no way back if it is forgotten.'
            : hasAdmin
              ? 'Locked and encrypted. ' + adminName() + ' can issue you a new code if you forget this one, which also means ' + adminName() + ' can reach what is in here. Nobody else can, on any phone or in the cloud.'
              : 'Locked and encrypted, and nobody can open it without the code — including you. There is no recovery.')
        : (hasAdmin && !mine
            ? 'Add a 4-digit code and this list is encrypted. Nobody can open it without the code, except ' + adminName() + ', who can issue you a new one if you forget yours.'
            : 'Add a 4-digit code and this list is encrypted. Nobody can open it without the code. Set up admin below first if you want a way back in after a forgotten code.')));
    const b = el('div','btns');
    if (!p.lock){
      const set = el('button','btn','Set a code');
      set.onclick = () => {
        if (!canCrypt) return toast('Encryption needs a https:// address');
        close();
        askNewCode(p, 'Choose a code', async code => {
          await setCode(p, code); render();
          toast(state.admin && !isAdmin(p.id) ? 'Code set' : 'Code set — it cannot be reset');
        });
      };
      b.append(set);
    } else {
      const ch = el('button','btn','Change the code');
      ch.onclick = () => { close(); askNewCode(p, 'New code', async code => { await setCode(p, code); toast('Code changed'); }); };
      const rm = el('button','btn warn','Remove the code');
      rm.onclick = async () => {
        if (!confirm('Remove the code? This list becomes readable on both phones again.')) return;
        try{ await clearCode(p); close(); render(); toast('Code removed'); }
        catch(e){ toast(e.message); }
      };
      b.append(ch, rm);
    }
    lk.append(b); card.append(lk);
  }

  /* -- admin -- */
  const ad = el('div','block');
  ad.append(el('h5','','Admin' + (state.admin ? ' · ' + adminName() : '')));
  const adb = el('div','btns');

  if (!state.admin){
    ad.append(el('p','','One list can be the admin. The admin can issue fresh digits to anyone who forgets their code, and that person gets their list back intact. The admin\u2019s own code is the one that has to be remembered — nothing sits above it.'));
    if (p){
      const mk = el('button','btn solid','Make ' + p.name + ' the admin');
      mk.onclick = () => {
        if (!canCrypt) return toast('Encryption needs a https:// address');
        close();
        askNewCode(p, 'Choose your admin code', async code => {
          await setupAdmin(p, code);
          render();
          toast('Admin set up');
        });
      };
      adb.append(mk);
    } else ad.append(el('p','','Open a list first, then come back here.'));
  }
  else if (isAdmin(me) && adminKey){
    ad.append(el('p','','Issue fresh digits to anyone who forgets their code. Their tasks are untouched — only the code changes.'));
    const others = live().filter(x => x.id !== me && x.lock);
    if (!others.length) ad.append(el('p','','Nobody else has a code set yet.'));
    others.forEach(x => {
      const bt = el('button','btn', 'New code for ' + x.name);
      if (!x.wrapAdmin){ bt.disabled = true; bt.style.opacity = '.5'; bt.title = 'no recovery key yet'; }
      bt.onclick = async () => {
        try{
          const code = await reissueCode(x);
          flash = {title:'New code for ' + x.name, value:code,
                   note:'Give ' + x.name + ' these digits. The old code no longer works, and ' + x.name + ' can change this one from their own settings.'};
          sheet();
        }catch(e){ toast(e.message); }
      };
      adb.append(bt);
    });
    const off = el('button','btn warn','Turn off admin');
    off.onclick = async () => {
      if (!confirm('Turn off admin? Forgotten codes will no longer be recoverable by anyone.')) return;
      state.admin = null; adminKey = null;
      state.profiles.forEach(x => { if (x.wrapAdmin){ delete x.wrapAdmin; x.rev = Date.now(); } });
      await persist(); queueSync(); close(); render(); toast('Admin turned off');
    };
    adb.append(off);
    const uncovered = live().filter(x => x.lock && !x.wrapAdmin);
    if (uncovered.length)
      ad.append(el('p','', 'No recovery key yet for: ' + uncovered.map(x => x.name).join(', ') +
        '. One is created automatically the next time that list is opened with its own code.'));
  }
  else {
    ad.append(el('p','', adminName() + ' is the admin, and can issue you a new code if you forget yours.' +
      (isAdmin(me) ? ' Open this list with your code to use the admin tools.' : '')));
  }
  ad.append(adb); card.append(ad);

  /* -- backup -- */
  const bk = el('div','block');
  bk.append(el('h5','','Backup'));
  bk.append(el('p','','A plain file with everything in it. Keep one in your email now and then — it is the copy that survives no matter what happens to this app or to any cloud service.'));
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
  const imp = el('button','btn','Restore from a file');
  const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.style.display = 'none';
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try{
      const d = JSON.parse(await f.text());
      const incoming = d.state || d;
      if (!incoming.profiles) throw new Error('bad file');
      state.profiles = mergeProfiles(state.profiles, incoming.profiles);
      if (incoming.admin && (!state.admin || (incoming.admin.rev||0) > (state.admin.rev||0)))
        state.admin = incoming.admin;
      if (!state.spaceId && incoming.spaceId) state.spaceId = incoming.spaceId;
      await refreshUnlocked(); await persist(); queueSync();
      close(); showGate(); toast('Restored');
    }catch(e){ toast('That file could not be read'); }
  };
  imp.onclick = () => file.click();
  bb.append(exp, imp, file); bk.append(bb); card.append(bk);

  /* -- profile management -- */
  const pr = el('div','block');
  pr.append(el('h5','','Lists'));
  const pb = el('div','btns');
  const sw = el('button','btn','Switch person');
  sw.onclick = () => { close(); leave(); showGate(); };
  pb.append(sw);
  const nw = el('button','btn','Add a person');
  nw.onclick = () => { close(); addProfile(); };
  pb.append(nw);
  if (p){
    const rn = el('button','btn','Rename');
    rn.onclick = async () => {
      const n = (prompt('New name', p.name) || '').trim();
      if (!n) return;
      p.name = n; p.rev = Date.now(); await persist(); queueSync(); render(); close();
    };
    const dl = el('button','btn warn','Delete this list');
    dl.onclick = async () => {
      if (!confirm('Delete ' + p.name + "'s list and all its tasks? This cannot be undone.")) return;
      p.deleted = true; p.rev = Date.now(); delete p.open; delete p.enc;
      leave(); await persist(); queueSync(); close(); showGate();
    };
    pb.append(rn, dl);
  }
  pr.append(pb); card.append(pr);

  /* -- about -- */
  const ab = el('div','block');
  ab.append(el('h5','','About'));
  ab.append(el('p','', 'Off Your Mind ' + VER + ' · storage: ' + store.mode +
    (window.matchMedia('(display-mode: standalone)').matches ? ' · installed' : ' · in browser')));
  ab.append(el('p','','On iPhone: Safari, then Share → Add to Home Screen. On Android: Chrome menu → Install app. Installed, it opens instantly and works with no signal.'));
  card.append(ab);

  paintSync();
}

/* ---------- 12. wiring ---------- */
$('#new').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = e.target.value.trim(); if (!v) return;
  addTask(v); e.target.value = '';
});
$('#switch').onclick = () => { leave(); showGate(); };
$('#cog').onclick = () => sheet();
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').classList.contains('hide')) $('#sheet').classList.add('hide');
});
window.addEventListener('online', () => syncNow(false));
document.addEventListener('visibilitychange', () => {
  if (document.hidden){ hiddenAt = Date.now(); return; }
  const away = Date.now() - hiddenAt;
  const p = current();
  if (away > 3e5 && p && p.lock){          // away 5+ minutes: a locked list re-locks itself
    leave(); showGate();
  }
  render(); syncNow(false);
});

/* ---------- 13. start ---------- */
(async function init(){
  await store.init();
  try{
    const raw = await store.get('state');
    if (raw) state = Object.assign(state, JSON.parse(raw));
  }catch(e){}
  if (!state.spaceId) state.spaceId = rand(14);
  if (!state.sync) state.sync = {apiKey:'', projectId:''};

  const last = await store.get('lastProfile');
  const p = last && profile(last);
  if (p && !p.deleted && !p.lock) me = p.id;

  await persist();
  render();
  syncNow(false);

  setInterval(() => { if ($('#sheet').classList.contains('hide')) render(); }, 30000);
  setInterval(() => syncNow(false), 6e4);

  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
