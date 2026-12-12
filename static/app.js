// CampusCare — College Complaint Management and Monitoring System
// Edit Supabase settings and local fallback defaults in the clearly marked configuration section below.
/* ============================================================
   BEGINNER-FRIENDLY GUIDE FOR THIS FILE
   ============================================================
   This file is the main brain of the CampusCare app.

   In simple words:
   - It connects the page to Supabase (the online database).
   - It stores issue information such as location, category, status and photo.
   - It handles Supabase Auth sign-in and database-assigned staff roles.
   - It draws different screens like "Report issue", "Public board", "Dashboard" and "Manage".
   - It listens for button clicks and form input so users can submit issues.

   WHO IS THIS FOR?
   This file is written for both new developers and people who are learning JavaScript.
   If you are coming from another language, think of this file as a set of tools:
   - constants hold configuration values,
   - functions do jobs,
   - objects store data,
   - DOM code updates what users see on the page,
   - events react to clicks and typing.

   SECTION 1: APPLICATION SETUP
   The first part sets up the database connection and default lists such as locations and categories.
   These are like the app's starting information before anyone reports an issue.

   SECTION 2: STORAGE AND DATA MODELS
   The app uses localStorage as a browser cache and Supabase as the shared source of truth.
   This makes the demo simple while still allowing remote syncing.

   SECTION 3: USER AUTHENTICATION
   Supabase Auth handles Google sign-in and the temporary email/password fallback.
   Staff permissions are assigned to authenticated users through database roles.

   SECTION 4: DATA SYNC FROM SUPABASE
   When the app loads, it pulls rows from Supabase and updates local data only when something changed.

   SECTION 5: ISSUE REPORTING FLOW
   When a user fills the form, the app validates the form, compresses the photo, saves the issue and uploads it.

   SECTION 6: UI RENDERING
   The app builds HTML for each view using JavaScript and then injects it into the page.

   SECTION 7: EVENT HANDLERS
   Buttons and form controls trigger functions that respond to user actions.

   NOTE:
   This file is intentionally a full app file, so it contains both the business logic and the page behavior.
   If you are learning, read it section by section instead of trying to understand all 900+ lines at once.

   HOW THIS FILE CONNECTS TO OTHER FILES
   ------------------------------------------------------------
   index.html is the entry point for the app.
   - It loads the CSS file: style.css
   - It loads the JavaScript file: app.js
   - It creates a main container: <main id="app"></main>

   The app.js file then fills that main container dynamically.
   For example, render() does this:
   $('#app').innerHTML = views[S.view]();

   That line means:
   - find the element with id="app"
   - replace its inner HTML with the correct screen
   - the screen comes from functions like viewReport(), viewPublic(), viewDash(), etc.

   The CSS file does not control logic, but it controls appearance.
   It styles classes such as .card, .btn, .stat, .badge, .toast, etc.
   Those class names are used in strings returned by the view functions.

   In short:
   - index.html = page shell + scripts
   - style.css = design and layout
   - app.js = behavior, data, navigation, events, and screen rendering

   If you want to change a screen, edit the matching view function.
   If you want to change the look, edit style.css.
   If you want to change data behavior, edit the storage or Supabase sections in app.js.
   ============================================================ */
/* ============================================================
   SUPABASE CONNECTION
   Paste your Supabase publishable/anon key below.
   NEVER put a service_role/secret key in this file.
   ============================================================ */
const APP_BACKEND_CONFIG = window.CAMPUSCARE_CONFIG || {};
const SUPABASE_URL = APP_BACKEND_CONFIG.backend === 'supabase' ? APP_BACKEND_CONFIG.supabaseUrl : '';
const SUPABASE_PUBLISHABLE_KEY = APP_BACKEND_CONFIG.backend === 'supabase' ? APP_BACKEND_CONFIG.supabasePublishableKey : '';
const SUPABASE_ENABLED = Boolean(
  window.supabase &&
  SUPABASE_URL.startsWith('https://') &&
  SUPABASE_PUBLISHABLE_KEY &&
  !SUPABASE_PUBLISHABLE_KEY.includes('PASTE_YOUR_')
);
const sb = SUPABASE_ENABLED
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: window.CampusCareMobile?.isNative ? 'pkce' : 'implicit'
      }
    })
  : null;


/* ============================================================
   DATA LAYER
   The shared source is Supabase. localStorage is only a temporary
   UI cache/fallback; issue rows are synchronized from Supabase.
   ============================================================ */
const STATUSES = ['Reported','In Progress','Resolved','Rejected'];
const normalizeStatus = status => STATUSES.includes(status) ? status : 'Reported';
const K = {issues:'cit_issues_v2', locs:'cit_locs_v2', cats:'cit_cats_v2', base:'cit_base_v2'};
const DEF = {
  cats: [
    {id:'electrical',name:'Electrical'},{id:'furniture',name:'Furniture'},{id:'water',name:'Water'},
    {id:'cleanliness',name:'Cleanliness'},{id:'equipment',name:'Equipment'},{id:'safety',name:'Safety'},{id:'other',name:'Other'}
  ],
  locs: [
    {id:'blockA-room204',name:'Block A, Room 204'},{id:'blockA-room205',name:'Block A, Room 205'},
    {id:'blockA-corridor',name:'Block A, Ground floor corridor'},{id:'blockB-lab1',name:'Block B, Computer Lab 1'},
    {id:'blockB-washroom',name:'Block B, 1st floor washroom'},{id:'library',name:'Library, Reading hall'},
    {id:'canteen',name:'Canteen'},{id:'parking',name:'Main parking'}
  ]
};
/* Supabase Auth is the identity provider. Roles and permissions are loaded from the database. */
let ROLES = {};
const ROLE_PERMISSIONS = [
  ['dashboard','View dashboard'], ['status','Update issue status and add notes'],
  ['manage','Manage locations, categories and roles'], ['review','Review flagged content'],
  ['qrs','Create and print QR codes'], ['account','Open account settings']
];
const ROLE_MANAGER = { roles: [], loading: false, loaded: false, error: '' };
const STAFF_DIRECTORY = { users: [], loading: false, loaded: false, error: '' };
function roleCan(role, permission){ return Boolean(ROLES[role]?.permissions?.includes(permission)); }
const S_AUTH = { email: '', userId: '', provider: '', loading: false, pending: false };
async function loadManageRoles(){
  ROLE_MANAGER.loading=true;
  ROLE_MANAGER.error='';
  try{
    const {data,error}=await sb.from('cit_roles')
      .select('id,role_key,display_name,is_system,cit_role_permissions(permission_key)')
      .order('display_name');
    if(error) throw error;
    ROLE_MANAGER.roles=(data||[]).map(role=>({
      id:role.id,
      key:role.role_key,
      label:role.display_name,
      isSystem:role.is_system,
      permissions:(role.cit_role_permissions||[]).map(item=>item.permission_key)
    }));
    ROLE_MANAGER.loaded=true;
  }catch(error){
    console.error('Could not load roles for management:',error);
    ROLE_MANAGER.roles=[];
    ROLE_MANAGER.loaded=false;
    ROLE_MANAGER.error='Could not load roles and permissions: ' + error.message;
  }finally{
    ROLE_MANAGER.loading=false;
  }
}
async function loadStaffDirectory(){
  STAFF_DIRECTORY.loading=true;
  STAFF_DIRECTORY.error='';
  try{
    const [profilesResult,assignmentsResult]=await Promise.all([
      sb.from('cit_user_profiles').select('user_id,email,provider,created_at').order('email'),
      sb.from('cit_user_roles').select('user_id,role_id')
    ]);
    if(profilesResult.error) throw profilesResult.error;
    if(assignmentsResult.error) throw assignmentsResult.error;
    const assignedRoles=new Map();
    for(const assignment of assignmentsResult.data||[]){
      if(assignedRoles.has(assignment.user_id)){
        throw new Error('An account has multiple role assignments. Resolve duplicate rows in cit_user_roles first.');
      }
      assignedRoles.set(assignment.user_id,assignment.role_id);
    }
    STAFF_DIRECTORY.users=(profilesResult.data||[]).map(profile=>({
      userId:profile.user_id,
      email:profile.email || '',
      provider:profile.provider || 'email',
      createdAt:profile.created_at,
      roleId:assignedRoles.get(profile.user_id) || ''
    }));
    STAFF_DIRECTORY.loaded=true;
  }catch(error){
    console.error('Could not load staff accounts:',error);
    STAFF_DIRECTORY.users=[];
    STAFF_DIRECTORY.loaded=false;
    STAFF_DIRECTORY.error='Could not load signed-in accounts: ' + error.message;
  }finally{
    STAFF_DIRECTORY.loading=false;
  }
}
async function loadSignedInRole(){
  if (!sb) { S.role=null; S_AUTH.email=''; S_AUTH.userId=''; S_AUTH.provider=''; S_AUTH.pending=false; ROLES={}; return false; }
  const {data:{user}, error:userError} = await sb.auth.getUser();
  if (userError || !user) { S.role=null; S_AUTH.email=''; S_AUTH.userId=''; S_AUTH.provider=''; S_AUTH.pending=false; return false; }
  if(user.is_anonymous || user.app_metadata?.provider==='anonymous'){
    S.role=null; S_AUTH.email=''; S_AUTH.userId=''; S_AUTH.provider=''; S_AUTH.pending=false; return false;
  }
  S_AUTH.email=user.email || '';
  S_AUTH.userId=user.id;
  const identityProviders=(user.identities||[]).map(identity=>identity.provider);
  S_AUTH.provider=identityProviders.includes('google') ? 'google' : (user.app_metadata?.provider || 'email');
  S_AUTH.pending=false;
  const {data, error} = await sb.from('cit_user_roles')
    .select('cit_roles(role_key,display_name,cit_role_permissions(permission_key))')
    .eq('user_id', user.id).maybeSingle();
  if(error){
    console.error('Could not load the signed-in user role:',error);
    S.role=null;
    S.loginError='Could not verify your assigned access. Please try again or contact an administrator.';
    return false;
  }
  if(!data?.cit_roles){
    S.role=null;
    S_AUTH.pending=true;
    return false;
  }
  const role=data.cit_roles;
  ROLES[role.role_key]={label:role.display_name, permissions:(role.cit_role_permissions||[]).map(x=>x.permission_key)};
  S.role=role.role_key;
  S_AUTH.pending=false;
  S.loginError='';
  return true;
}
async function signOut(){
  try{ await unregisterNativePushToken(); }
  catch(error){ console.warn('Could not unregister this device from mobile push alerts:',error); }
  if (sb) await sb.auth.signOut();
  S.role=null; S_AUTH.email=''; S_AUTH.userId=''; S_AUTH.provider=''; S_AUTH.pending=false; go('report'); toast('Logged out');
}
const FIELD = {locs:'loc', cats:'cat'};
const here = location.href.split(/[?#]/)[0];

const store = {
  read(k, def){
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v == null ? JSON.parse(JSON.stringify(def)) : v;
    } catch(e) {
      return JSON.parse(JSON.stringify(def));
    }
  },
  write(k, v){
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch(e) { return false; }
  }
};

/*
  LOCAL CACHE:
  The UI stays simple and synchronous. Supabase is the shared source,
  while localStorage is only a temporary cache/fallback for this demo.
*/
/* ============================================================
   SECTION: LOCAL DATA STORAGE
   ============================================================
   This object acts like a small database layer for the browser.
   It reads and writes entries into localStorage, which is similar to a
   temporary file saved inside the user's browser.

   Why do this?
   - It keeps the app fast.
   - It lets the app work even before a network sync happens.
   - It gives demo users a simple offline-friendly experience.

   Notice the keyword "this" inside each method. That means the methods are
   attached to the db object and can use its other functions.
   ============================================================ */
const db = {
  issues(){ return store.read(K.issues, []); },
  saveIssues(l){ return store.write(K.issues, l); },
  list(kind){ return store.read(K[kind], DEF[kind]); },
  saveList(kind,l){ return store.write(K[kind],l); },
  base(){ return store.read(K.base, here); },
  saveBase(b){ return store.write(K.base,b); },
  add(issue){ const l=this.issues(); l.unshift(issue); return this.saveIssues(l); },
  get(id){ return this.issues().find(i=>i.id===id); },
  update(id,fn){ const l=this.issues(); const i=l.find(x=>x.id===id); if(!i)return false; fn(i); return this.saveIssues(l); },
  remove(id){ return this.saveIssues(this.issues().filter(i=>i.id!==id)); },
  nextId(){
    // UUID-backed IDs avoid collisions between different browsers/users.
    // The database must still enforce UNIQUE(issue_id) as the final safeguard.
    const token = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? window.crypto.randomUUID().split('-')[0].toUpperCase()
      : Math.random().toString(36).slice(2, 10).toUpperCase();
    return 'CAMP-' + new Date().getFullYear() + '-' + token;
  }
};

/* Convert the browser issue object to the Supabase row. */
function issueToRow(i){
  return {
    issue_id: i.id,
    location: locName(i.loc),
    category: catName(i.cat),
    description: i.desc || null,
    photo_url: i.photo_url || i.photo || null,
    latitude: i.coords ? i.coords.latitude : null,
    longitude: i.coords ? i.coords.longitude : null,
    status: i.status,
    public: i.public !== false,
    history: i.history || [],
    created_at: i.created,
    updated_at: new Date().toISOString()
  };
}

/* Convert a Supabase row back into the shape used by the existing UI. */
function rowToIssue(r){
  const locs=db.list('locs');
  const cats=db.list('cats');
  const loc=locs.find(x=>x.name===r.location) || locs.find(x=>x.aliases?.includes(r.location));
  const cat=cats.find(x=>x.name===r.category) || cats.find(x=>x.aliases?.includes(r.category));
  return {
    id:r.issue_id,
    loc:loc ? loc.id : r.location,
    cat:cat ? cat.id : r.category,
    desc:r.description || '',
    photo:null,
    photo_url:r.photo_url || null,
    coords:(r.latitude!=null && r.longitude!=null)
      ? {latitude:Number(r.latitude),longitude:Number(r.longitude)} : null,
    status:normalizeStatus(r.status),
    created:r.created_at,
    public:r.public !== false,
    history:Array.isArray(r.history) && r.history.length
      ? r.history.map(h=>({
        ...(h && typeof h === 'object' ? h : {}),
        status:normalizeStatus(h?.status)
      }))
      : [{status:normalizeStatus(r.status),note:'Report submitted',at:r.created_at}]
  };
}

/* ============================================================
   SECTION: SUPABASE SYNC LOGIC
   ============================================================
   This part keeps the browser data in sync with the shared online database.
   Instead of reloading everything every second, it compares a "signature"
   of the remote data. If nothing changed, the app avoids a full rerender.

   The app also delays rendering while the user is typing, so a live update
   does not accidentally erase text they are currently editing.
   ============================================================ */
let lastRemoteSignature = null;
let lastCatalogSignature = null;
let pendingRemoteRender = false;
let hasCompletedFirstSync = false;
let catalogSyncWarningShown = false;

async function syncCatalogsFromSupabase(){
  const {data,error}=await sb.from('cit_catalog_items')
    .select('kind,item_id,name,aliases,sort_order')
    .order('kind')
    .order('sort_order')
    .order('name');
  if(error) throw error;
  const rows=data||[];
  const signature=JSON.stringify(rows);
  if(signature===lastCatalogSignature) return false;
  const lists={locs:[],cats:[]};
  rows.forEach(row=>{
    if((row.kind==='locs' || row.kind==='cats') && row.item_id && row.name){
      lists[row.kind].push({
        id:row.item_id,
        name:row.name,
        aliases:Array.isArray(row.aliases) ? row.aliases : []
      });
    }
  });
  db.saveList('locs',lists.locs);
  db.saveList('cats',lists.cats);
  lastCatalogSignature=signature;
  return true;
}

async function saveCatalogItems(kind,items){
  if(!SUPABASE_ENABLED) return;
  const {data,error}=await sb.from('cit_catalog_items').upsert(
    items.map((item,index)=>({
      kind,
      item_id:item.id,
      name:item.name,
      aliases:item.aliases || [],
      sort_order:item.sortOrder == null ? index : item.sortOrder,
      updated_at:new Date().toISOString()
    })),
    {onConflict:'kind,item_id'}
  ).select('item_id');
  if(error) throw error;
  if(!data || data.length!==items.length){
    throw new Error('Supabase did not confirm every location/category change.');
  }
}

async function deleteCatalogItem(kind,itemId){
  if(!SUPABASE_ENABLED) return;
  const {data,error}=await sb.from('cit_catalog_items')
    .delete()
    .eq('kind',kind)
    .eq('item_id',itemId)
    .select('item_id')
    .maybeSingle();
  if(error) throw error;
  if(!data) throw new Error('Supabase did not confirm the deletion. Check your manage access.');
}

async function saveCatalogOrder(kind,items){
  if(!SUPABASE_ENABLED) return;
  const {error}=await sb.rpc('cit_reorder_catalog',{
    p_kind:kind,
    p_item_ids:items.map(item=>item.id)
  });
  if(error) throw error;
}

function isUserEditing(){
  const active = document.activeElement;
  return !!active && (active.matches('input, textarea, select') || active.isContentEditable);
}

function preserveIssuePhotos(current, next){
  if(!current) return;
  const currentPhotos = new Map(
    [...current.querySelectorAll('img[data-photo-issue]')]
      .map(image => [image.dataset.photoIssue, image])
  );
  next.querySelectorAll('img[data-photo-issue]').forEach(image=>{
    const existing = currentPhotos.get(image.dataset.photoIssue);
    if(existing && existing.className === image.className &&
       existing.getAttribute('src') === image.getAttribute('src')){
      image.replaceWith(existing);
    }
  });
}

function refreshIssueView(){
  if(S.view === 'public'){
    refreshPublic();
  }else if(['report','dash','detail','manage','qrs'].includes(S.view)){
    render();
  }
}

function updateIssuePhotoElements(issues){
  const photos = new Map(issues.map(issue=>[issue.id, issue.photo]));
  document.querySelectorAll('img[data-photo-issue]').forEach(image=>{
    const photo = photos.get(image.dataset.photoIssue);
    if(photo && image.getAttribute('src') !== photo) image.src = photo;
  });
}

/*
  Pull shared rows without rebuilding the page on every poll.
  A full render only happens when remote data actually changes, and is
  postponed while a user is typing so unsaved text is not destroyed.
*/
async function refreshSignedPhotoUrls(){
  if(!SUPABASE_ENABLED || !campusCareOnline()) return;
  const issues = db.issues();
  let changed = false;
  for(const issue of issues){
    if(!issue.photo_url) continue;
    const freshUrl = await signedPhotoUrl(issue.photo_url);
    if(freshUrl && freshUrl !== issue.photo){ issue.photo = freshUrl; changed = true; }
  }
  if(changed){
    db.saveIssues(issues);
    updateIssuePhotoElements(issues);
  }
}

async function syncFromSupabase(){
  if(!SUPABASE_ENABLED || !campusCareOnline()) return;
  try{
    let catalogsChanged=false;
    try{
      catalogsChanged=await syncCatalogsFromSupabase();
      catalogSyncWarningShown=false;
    }catch(error){
      console.error('Could not sync shared locations and categories:',error);
      if(!catalogSyncWarningShown){
        toast('Could not load shared locations and categories. Check database/setup.sql.');
        catalogSyncWarningShown=true;
      }
    }
    if(catalogsChanged) pendingRemoteRender=true;
    const {data,error}=await sb.from('issues').select('*').order('created_at',{ascending:false});
    if(error) throw error;
    const rows=data||[];
    updatePublicStamp();
    const signature=JSON.stringify(rows);
    const changed=signature !== lastRemoteSignature;
    if(!changed){
      if(pendingRemoteRender && !isUserEditing()){
        pendingRemoteRender=false;
        refreshIssueView();
      }
      return;
    }
    lastRemoteSignature=signature;
    const cachedIssues = new Map(db.issues().map(issue=>[issue.id, issue]));
    const issues=rows.map(row=>{
      const issue=rowToIssue(row);
      const cached=cachedIssues.get(issue.id);
      if(hasCompletedFirstSync && cached && cached.photo_url === issue.photo_url){
        issue.photo=cached.photo;
      }
      return issue;
    });
    await Promise.all(issues.filter(issue=>issue.photo_url && !issue.photo).map(async issue=>{
      issue.photo=await signedPhotoUrl(issue.photo_url);
    }));
    db.saveIssues(issues);
    hasCompletedFirstSync=true;
    await refreshFeedback();
    if(isUserEditing()){
      pendingRemoteRender=true;
      return;
    }
    pendingRemoteRender=false;
    refreshIssueView();
  }catch(e){
    console.error('Supabase sync failed:',e);
    toast('Supabase sync failed. Check table/policies/key.');
  }
}

/* ============================================================
   PRIVATE STORAGE HELPERS
   issue-photos is PRIVATE, so we store the storage PATH and
   generate a temporary signed URL whenever an image is displayed.
   ============================================================ */
function storagePathFromPhotoUrl(value){
  if(!value) return null;
  try{
    const raw=String(value).trim();

    // Already a storage path, e.g. CAMP-2026-1001-123.jpg
    if(!/^https?:\/\//i.test(raw)){
      return raw.replace(/^\/+/, '').replace(/^issue-photos\//,'');
    }

    const u=new URL(raw);
    const marker='/storage/v1/object/';
    const idx=u.pathname.indexOf(marker);
    if(idx===-1) return null;

    let p=u.pathname.slice(idx + marker.length);
    // Handles public/authenticated/signed object URL forms.
    p=p.replace(/^public\/issue-photos\//,'');
    p=p.replace(/^authenticated\/issue-photos\//,'');
    p=p.replace(/^sign\/issue-photos\//,'');
    p=p.replace(/^issue-photos\//,'');
    return decodeURIComponent(p);
  }catch(e){
    console.warn('Could not determine Storage path:',value,e);
    return null;
  }
}

async function signedPhotoUrl(photoValue){
  if(!SUPABASE_ENABLED || !campusCareOnline() || !photoValue) return null;
  const path=storagePathFromPhotoUrl(photoValue);
  if(!path) return null;

  const {data,error}=await sb.storage
    .from('issue-photos')
    .createSignedUrl(path,3600);

  if(error){
    console.error('Signed photo URL failed:',error);
    return null;
  }
  return data?.signedUrl || null;
}

/* Upload a compressed image to the PRIVATE issue-photos bucket.
   Return the Storage path, not a public URL. */
async function uploadPhotoToSupabase(dataUrl, issueId){
  if(!SUPABASE_ENABLED || !dataUrl) return null;
  try{
    const res=await fetch(dataUrl);
    const blob=await res.blob();
    const path=`${issueId}-${Date.now()}.jpg`;

    const {error}=await sb.storage.from('issue-photos').upload(path,blob,{
      contentType:'image/jpeg',
      upsert:false
    });
    if(error) throw error;

    return path;
  }catch(e){
    console.error('Photo upload failed:',e);
    toast('Photo upload failed. Check Storage upload policy.');
    return null;
  }
}

/* Push one issue to Supabase. */
async function pushIssue(issue){
  if(!SUPABASE_ENABLED) return {ok:true,localOnly:true};
  try{
    const row=issueToRow(issue);
    const {error}=await sb.from('issues').insert(row);
    if(error) throw error;
    return {ok:true};
  }catch(e){
    console.error('Issue upload failed:',e);
    return {ok:false,error:e};
  }
}

/* Update only the requested issue fields and confirm that Supabase accepted them. */
async function pushIssueUpdate(issueId, updates){
  if(!SUPABASE_ENABLED) {
    return {ok:false,error:new Error('Supabase is not configured; this change cannot be shared.')};
  }
  try{
    if (Object.prototype.hasOwnProperty.call(updates,'status') ||
        Object.prototype.hasOwnProperty.call(updates,'history')) {
      const current=db.get(issueId);
      if(!current) throw new Error('Issue was not found in the local issue list.');
      const {data,error}=await sb.rpc('cit_update_issue_status',{
        p_issue_id:issueId,
        p_status:Object.prototype.hasOwnProperty.call(updates,'status') ? updates.status : current.status,
        p_history:Object.prototype.hasOwnProperty.call(updates,'history') ? updates.history : current.history
      });
      if(error) throw error;
      if(data !== true) throw new Error('Supabase did not confirm the status update. Check the issue ID and staff role.');
    }
    if (Object.prototype.hasOwnProperty.call(updates,'public')) {
      const {data,error}=await sb.rpc('cit_set_issue_public',{
        p_issue_id:issueId,
        p_public:updates.public
      });
      if(error) throw error;
      if(data !== true) throw new Error('Supabase did not confirm the visibility update. Check the issue ID and admin role.');
    }
    return {ok:true};
  }catch(e){
    console.error('Issue update failed:',e);
    return {ok:false,error:e};
  }
}

function restoreIssue(issue){
  db.update(issue.id, current=>Object.assign(current,issue));
}

function issueUpdateError(error){
  return 'Supabase did not save this change: ' + (error?.message || 'Check the issues table permissions.');
}

/* ============================================================
   HELPERS + STATE
   ============================================================ */
const $ = s => document.querySelector(s);
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const locName = id => (db.list('locs').find(l => l.id === id) || {name: id}).name;
const catName = id => (db.list('cats').find(c => c.id === id) || {name: id}).name;
const stClass = s => 'st-' + normalizeStatus(s).replace(' ', '-');
const when = iso => new Date(iso).toLocaleString([], {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
function ago(iso){
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if (h < 48) return h + ' h ago';
  return Math.round(h / 24) + ' days ago';
}
function dur(ms){
  if (ms == null) return 'No data';
  const h = ms / 3600e3; if (h < 1) return 'Under 1 hour'; if (h < 48) return Math.round(h) + ' hours';
  return (h / 24).toFixed(1) + ' days';
}
function slug(name, list){
  const b = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'item';
  let id = b, n = 2; while (list.some(x => x.id === id)) id = b + '-' + n++; return id;
}
function toast(msg){
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; t.setAttribute('role','status');
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}
const MOBILE_REMOTE_ACTIONS=[
  '#submit','#loginBtn','#googleLoginBtn','#checkAccess','#saveNote','#saveOutcome',
  '#pubToggle','#del','#markAllNotificationsRead','#enableBrowserNotifications',
  '#refreshStaffDirectory','#refreshStaffAudit','#createRole',
  '[data-st]','[data-vote]','[data-flag]','[data-open-notification]','[data-review]',
  '[data-add]','[data-save-all]','[data-move]','[data-act="del"]','[data-save-role]',
  '[data-delete-role]','[data-save-user-access]'
].join(',');
function campusCareOnline(){
  return navigator.onLine !== false &&
    (!window.CampusCareMobile || window.CampusCareMobile.isOnline !== false);
}
function isMobileOffline(){
  return Boolean(window.CampusCareMobile && !campusCareOnline());
}
function updateMobileOnlineUi(){
  if(!window.CampusCareMobile) return;
  const offline=isMobileOffline();
  const banner=$('#mobileOfflineBanner');
  if(banner) banner.hidden=!offline;
  document.body.classList.toggle('mobile-offline',offline);
  document.querySelectorAll(MOBILE_REMOTE_ACTIONS).forEach(control=>{
    if(control.dataset.onlineBaseDisabled==null){
      control.dataset.onlineBaseDisabled=String(control.disabled);
    }
    control.disabled=offline || control.dataset.onlineBaseDisabled==='true';
  });
}
function guardMobileRemoteAction(event){
  if(!isMobileOffline()) return;
  const origin=event.target instanceof Element ? event.target : event.target?.parentElement;
  const control=origin?.closest(MOBILE_REMOTE_ACTIONS);
  if(!control) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  toast('You are offline. Reconnect to use this feature.');
}
window.addEventListener('campuscare:network-change',updateMobileOnlineUi);
window.addEventListener('online',updateMobileOnlineUi);
window.addEventListener('offline',updateMobileOnlineUi);
document.addEventListener('click',guardMobileRemoteAction,true);
document.addEventListener('change',guardMobileRemoteAction,true);
let notificationServiceWorker = null;
const unreadStaffNotificationCount = () => STAFF_NOTIFICATIONS.items.filter(item=>!item.read_at).length;

async function registerNotificationServiceWorker(){
  if(!window.isSecureContext || !('serviceWorker' in navigator)) return null;
  if(!notificationServiceWorker){
    const workerUrl=new URL('static/notification-sw.js',location.href);
    notificationServiceWorker=await navigator.serviceWorker.register(workerUrl.href);
  }
  return notificationServiceWorker;
}

async function showBrowserNotification(item){
  if(window.CampusCareMobile?.isNative) return;
  if(typeof Notification==='undefined' || Notification.permission!=='granted') return;
  const options={
    body:item.message,
    icon:new URL('static/campuscare-logo.png',location.href).href,
    tag:'campuscare-'+item.id,
    data:{issueId:item.issue_id}
  };
  try{
    const registration=await registerNotificationServiceWorker();
    if(registration && registration.showNotification){
      await registration.showNotification('CampusCare staff update',options);
    }else{
      new Notification('CampusCare staff update',options);
    }
  }catch(error){
    console.error('Could not show browser notification:',error);
  }
}

async function loadStaffNotifications(){
  if(!SUPABASE_ENABLED || !campusCareOnline() || !S.role || !S_AUTH.userId) return;
  const userId=S_AUTH.userId;
  if(STAFF_NOTIFICATIONS.userId!==userId){
    STAFF_NOTIFICATIONS.items=[];
    STAFF_NOTIFICATIONS.userId=userId;
    STAFF_NOTIFICATIONS.initialized=false;
    STAFF_NOTIFICATIONS.error='';
  }
  if(STAFF_NOTIFICATIONS.loading) return;
  STAFF_NOTIFICATIONS.loading=true;
  try{
    const {data,error}=await sb.from('cit_staff_notifications')
      .select('id,notification_type,issue_id,message,created_at,read_at')
      .eq('recipient_user_id',userId)
      .order('created_at',{ascending:false})
      .limit(50);
    if(error) throw error;
    if(S_AUTH.userId!==userId) return;
    const items=data||[];
    const knownIds=new Set(STAFF_NOTIFICATIONS.items.map(item=>item.id));
    const fresh=STAFF_NOTIFICATIONS.initialized
      ? items.filter(item=>!knownIds.has(item.id))
      : [];
    const changed=JSON.stringify(items)!==JSON.stringify(STAFF_NOTIFICATIONS.items);
    STAFF_NOTIFICATIONS.items=items;
    STAFF_NOTIFICATIONS.initialized=true;
    STAFF_NOTIFICATIONS.error='';
    if(changed){
      renderNav();
      if(S.view==='notifications') render();
    }
    for(const item of fresh) await showBrowserNotification(item);
  }catch(error){
    console.error('Could not load staff notifications:',error);
    STAFF_NOTIFICATIONS.error=error.message || 'Could not load staff notifications.';
    if(S.view==='notifications') render();
  }finally{
    STAFF_NOTIFICATIONS.loading=false;
  }
}

async function markStaffNotificationRead(notificationId){
  const item=STAFF_NOTIFICATIONS.items.find(notification=>notification.id===notificationId);
  if(!item || item.read_at) return;
  const readAt=new Date().toISOString();
  const {data,error}=await sb.from('cit_staff_notifications')
    .update({read_at:readAt})
    .eq('id',notificationId)
    .eq('recipient_user_id',S_AUTH.userId)
    .select('id')
    .maybeSingle();
  if(error) throw error;
  if(!data) throw new Error('Supabase did not confirm the notification was marked read.');
  item.read_at=readAt;
  renderNav();
}

async function requestBrowserNotifications(){
  if(typeof Notification==='undefined'){
    toast('This browser does not support system notifications.');
    return;
  }
  if(!window.isSecureContext){
    toast('Browser notifications require a secure HTTPS connection.');
    return;
  }
  try{
    const permission=await Notification.requestPermission();
    if(permission==='granted'){
      await registerNotificationServiceWorker();
      toast('Browser notifications enabled while CampusCare is open.');
    }else if(permission==='denied'){
      toast('Notifications are blocked. Allow them in your browser site settings.');
    }
    render();
  }catch(error){
    console.error('Could not enable browser notifications:',error);
    toast('Could not enable browser notifications: ' + error.message);
  }
}

async function loadStaffAuditLog(){
  if(!SUPABASE_ENABLED || !campusCareOnline() || !can.manage()) return;
  STAFF_AUDIT.loading=true;
  STAFF_AUDIT.error='';
  try{
    const {data,error}=await sb.from('cit_staff_audit_log')
      .select('id,actor_user_id,actor_email,table_name,operation,record_key,old_values,new_values,created_at')
      .order('created_at',{ascending:false})
      .limit(50);
    if(error) throw error;
    STAFF_AUDIT.items=data||[];
    STAFF_AUDIT.loaded=true;
  }catch(error){
    console.error('Could not load staff audit log:',error);
    STAFF_AUDIT.error='Could not load staff activity: ' + error.message;
    STAFF_AUDIT.loaded=true;
  }finally{
    STAFF_AUDIT.loading=false;
  }
}

function openImagePreview(image){
  let modal=$('#imagePreviewModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='imagePreviewModal';
    modal.className='image-preview-modal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.innerHTML='<button type="button" aria-label="Close photo preview">×</button><img alt="">';
    document.body.appendChild(modal);
    modal.querySelector('button').onclick=()=>modal.remove();
    modal.onclick=e=>{ if(e.target===modal) modal.remove(); };
  }
  modal.querySelector('img').src=image.src;
  modal.querySelector('img').alt=image.alt;
  modal.hidden=false;
  modal.querySelector('button').focus();
}
function stats(list){
  const res = list.filter(i => i.status === 'Resolved');
  const times = res.map(i => { const h = i.history.find(x => x.status === 'Resolved'); return h ? new Date(h.at) - new Date(i.created) : null; })
                   .filter(x => x != null && x >= 0);
  return {
    total: list.length,
    reported: list.filter(i => i.status === 'Reported').length,
    progress: list.filter(i => i.status === 'In Progress').length,
    open: list.filter(i => i.status === 'Reported' || i.status === 'In Progress').length,
    resolved: res.length,
    avg: times.length ? times.reduce((a,b) => a + b, 0) / times.length : null
  };
}
function countBy(list, field, nameFn){
  const m = {}; list.forEach(i => m[i[field]] = (m[i[field]] || 0) + 1);
  return Object.entries(m).map(([k,v]) => [nameFn(k), v]).sort((a,b) => b[1] - a[1]).slice(0,5);
}
function bars(arr){
  if (!arr.length) return '<div class="hint">No data yet.</div>';
  const max = arr[0][1];
  return arr.map(([l,v]) => `<div class="brow"><span>${esc(l)}</span><div class="track"><div class="fill" style="width:${Math.round(v/max*100)}%"></div></div><b>${v}</b></div>`).join('');
}

const params = new URLSearchParams(location.search);
const qrLoc = db.list('locs').some(l => l.id === params.get('loc')) ? params.get('loc') : null;
const initialView=params.get('view');
const S = { view: initialView === 'public' ? 'public' : initialView === 'login' ? 'login' : initialView === 'notifications' ? 'notifications' : 'report', role: null, selected: null,
            loc: qrLoc, photo: null, photoName: '', loginEmail: '', loginError: '', lastId: null,
            fStatus: 'All', fCat: 'All', pf: 'All', pq: '', mobilePushPending:false };
const STAFF_NOTIFICATIONS = {items:[], userId:'', initialized:false, loading:false, error:''};
const STAFF_AUDIT = {items:[], loading:false, loaded:false, error:''};
let pendingNativePushToken = null;
const can = {
  status: () => roleCan(S.role, 'status'),
  manage: () => roleCan(S.role, 'manage'),
  review: () => roleCan(S.role, 'review'),
  qrs: () => roleCan(S.role, 'qrs'),
  dashboard: () => roleCan(S.role, 'dashboard'),
  account: () => roleCan(S.role, 'account')
};
function go(view){ S.view = view; render(); window.scrollTo(0,0); }

async function persistNativePushToken(tokenInfo){
  if(!tokenInfo?.token) return;
  if(!SUPABASE_ENABLED || !S.role || !S_AUTH.userId){
    pendingNativePushToken=tokenInfo;
    return;
  }
  const {data,error}=await sb.rpc('cit_register_push_token',{
    p_token:tokenInfo.token,
    p_platform:tokenInfo.platform
  });
  if(error) throw error;
  if(data!==true) throw new Error('Supabase did not confirm device registration.');
  pendingNativePushToken=null;
}

async function registerNativeStaffPush(requestPermission=false){
  if(!window.CampusCareMobile?.isNative || !S.role || !S_AUTH.userId) return;
  if(!campusCareOnline()){
    if(requestPermission) toast('Connect to the internet before enabling mobile push alerts.');
    return;
  }
  try{
    const registered=await window.CampusCareMobile.registerPush({requestPermission});
    if(registered && requestPermission) toast('Mobile push alerts enabled for this device.');
    else if(!registered && requestPermission) toast('Allow notifications in Android settings to receive staff alerts.');
    if(pendingNativePushToken) await persistNativePushToken(pendingNativePushToken);
  }catch(error){
    console.error('Could not register this device for mobile push alerts:',error);
    if(requestPermission) toast('Could not enable mobile push alerts: ' + error.message);
  }
}

async function activateNativeStaffFeatures(){
  if(!window.CampusCareMobile?.isNative || !S.role || !S_AUTH.userId) return;
  try{
    if(pendingNativePushToken) await persistNativePushToken(pendingNativePushToken);
    await registerNativeStaffPush(false);
  }catch(error){
    console.error('Could not activate mobile staff notifications:',error);
  }
}

async function unregisterNativePushToken(){
  const token=window.CampusCareMobile?.getDevicePushToken?.();
  if(!token || !S_AUTH.userId || !SUPABASE_ENABLED || !campusCareOnline()) return;
  const {error}=await sb.rpc('cit_unregister_push_token',{p_token:token});
  if(error) console.warn('Could not unregister this device from mobile push alerts:',error);
}

function openPendingMobileNotifications(){
  if(!S.role || !S.mobilePushPending) return false;
  S.mobilePushPending=false;
  S.view='notifications';
  return true;
}

/* ============================================================
   SECTION: NAVIGATION AND VIEW SWITCHING
   ============================================================
   The app does not load separate HTML pages for each screen.
   Instead, it keeps one page and changes the content dynamically.

   This is a common pattern in JavaScript apps: create a view function,
   return HTML strings, and then insert them into the page using innerHTML.
   That makes the app feel like a multi-page website while staying simple.
   ============================================================ */
const THEME_KEY = 'cit_theme_v1';
const FEEDBACK = {
  voteCounts: {},
  myVotes: new Set(),
  pendingPhotoIssues: new Set(),
  pendingReportIssues: new Set(),
  flags: [],
  userId: null,
  loading: true,
  error: ''
};
let feedbackRequest = null;
let anonymousSessionRequest = null;
function feedbackErrorText(error){
  const parts = [error?.message || String(error || 'Unknown Supabase error')];
  if (error?.code) parts.push(`code ${error.code}`);
  if (error?.details) parts.push(error.details);
  if (error?.hint) parts.push(`Hint: ${error.hint}`);
  return parts.join(' — ');
}
function voteCount(issueId){ return FEEDBACK.voteCounts[issueId] || 0; }
function hasVoted(issueId){ return FEEDBACK.myVotes.has(issueId); }
function isPhotoHidden(issueId){ return FEEDBACK.pendingPhotoIssues.has(issueId); }
function isReportFlagged(issueId){ return FEEDBACK.pendingReportIssues.has(issueId); }
function issueFlags(issueId){ return FEEDBACK.flags.filter(f => f.issueId === issueId && f.status === 'pending'); }
function flagCount(){ return FEEDBACK.flags.filter(f => f.status === 'pending').length; }
function feedbackReady(){ return Boolean(SUPABASE_ENABLED && FEEDBACK.userId && !FEEDBACK.loading && !FEEDBACK.error); }

async function ensureFeedbackSession(){
  if(!campusCareOnline()){
    FEEDBACK.error='Connect to the internet to use shared feedback.';
    return false;
  }
  if (!SUPABASE_ENABLED) {
    FEEDBACK.error = 'Shared feedback requires a configured Supabase connection.';
    return false;
  }
  if (anonymousSessionRequest) return anonymousSessionRequest;
  anonymousSessionRequest = (async()=>{
    const {data:{session}, error:sessionError} = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    if (session?.user) {
      FEEDBACK.userId = session.user.id;
      return true;
    }
    const {data,error} = await sb.auth.signInAnonymously();
    if (error) throw error;
    if (!data?.user) throw new Error('Supabase did not return an anonymous user.');
    FEEDBACK.userId = data.user.id;
    FEEDBACK.error = '';
    return true;
  })().catch(error=>{
    console.error('Could not establish a shared feedback identity:', error);
    FEEDBACK.userId = null;
    FEEDBACK.error = `Could not establish Supabase feedback identity: ${feedbackErrorText(error)}`;
    return false;
  }).finally(()=>{ anonymousSessionRequest = null; });
  return anonymousSessionRequest;
}

async function refreshFeedback(){
  if (feedbackRequest) return feedbackRequest;
  if(!campusCareOnline()){
    FEEDBACK.loading=false;
    refreshPublic();
    return;
  }
  if (!SUPABASE_ENABLED) {
    FEEDBACK.loading = false;
    FEEDBACK.error = 'Shared feedback requires a configured Supabase connection.';
    refreshPublic();
    return;
  }
  FEEDBACK.loading = true;
  feedbackRequest = (async()=>{
    if (!await ensureFeedbackSession()) return;
    const issueIds = db.issues().filter(i => i.public !== false && i.status !== 'Rejected').map(i => i.id);
    const nextCounts = {};
    const nextVotes = new Set();
    const nextPhotoIssues = new Set();
    const nextReportIssues = new Set();
    for (let offset = 0; offset < issueIds.length; offset += 200) {
      const batch = issueIds.slice(offset, offset + 200);
      const [countsResult, votesResult, photoFlagsResult, reportFlagsResult] = await Promise.all([
        sb.rpc('cit_vote_counts', {issue_ids: batch}),
        sb.from('cit_report_votes').select('issue_id').eq('user_id', FEEDBACK.userId).in('issue_id', batch),
        sb.rpc('cit_pending_photo_flags', {issue_ids: batch}),
        sb.rpc('cit_pending_report_flags', {issue_ids: batch})
      ]);
      if (countsResult.error) throw new Error(`cit_vote_counts failed: ${feedbackErrorText(countsResult.error)}`);
      if (votesResult.error) throw new Error(`Reading your votes failed: ${feedbackErrorText(votesResult.error)}`);
      if (photoFlagsResult.error) throw new Error(`Loading pending photo flags failed: ${feedbackErrorText(photoFlagsResult.error)}`);
      if (reportFlagsResult.error) throw new Error(`Loading pending report flags failed: ${feedbackErrorText(reportFlagsResult.error)}`);
      (countsResult.data || []).forEach(row=>{ nextCounts[row.issue_id] = Number(row.vote_count) || 0; });
      (votesResult.data || []).forEach(row=>nextVotes.add(row.issue_id));
      (photoFlagsResult.data || []).forEach(row=>nextPhotoIssues.add(row.issue_id));
      (reportFlagsResult.data || []).forEach(row=>nextReportIssues.add(row.issue_id));
    }
    let nextFlags = can.review() ? FEEDBACK.flags : [];
    if (can.review()) {
      const {data,error} = await sb.from('cit_content_flags')
        .select('id,issue_id,target_type,reason,status,created_at')
        .eq('status','pending').order('created_at',{ascending:false});
      if (error) throw new Error(`Loading the review queue failed: ${feedbackErrorText(error)}`);
      nextFlags = (data || []).map(flag=>({
        id: flag.id, issueId: flag.issue_id, target: flag.target_type,
        reason: flag.reason, status: flag.status, createdAt: flag.created_at
      }));
    }
    FEEDBACK.voteCounts = nextCounts;
    FEEDBACK.myVotes = nextVotes;
    FEEDBACK.pendingPhotoIssues = nextPhotoIssues;
    FEEDBACK.pendingReportIssues = nextReportIssues;
    FEEDBACK.flags = nextFlags;
    FEEDBACK.error = '';
  })().catch(error=>{
    console.error('Could not load shared feedback:', error);
    FEEDBACK.error = `Could not load shared feedback: ${feedbackErrorText(error)}`;
  }).finally(()=>{
    FEEDBACK.loading = false;
    feedbackRequest = null;
    refreshPublic();
    if ((S.view === 'review' && can.review()) ||
        (S.view === 'manage' && can.manage() && !isUserEditing())) render();
  });
  return feedbackRequest;
}

async function addContentFlag(issueId, target, reason){
  if (!feedbackReady()) { toast('Shared feedback is not ready. Please try again.'); return; }
  const {error} = await sb.from('cit_content_flags').insert({
    issue_id: issueId,
    target_type: target,
    reason: reason.trim().length >= 3 ? reason.trim().slice(0, 500) : 'No reason provided',
    reporter_id: FEEDBACK.userId
  });
  if (error) {
    if (error.code === '23505') {
      toast('You already flagged this content while its review is pending.');
      return;
    }
    console.error('Could not submit content flag:', error);
    toast('Could not submit flag: ' + error.message);
    return;
  }
  await refreshFeedback();
  refreshPublic();
  toast(target === 'photo' ? 'Photo hidden while awaiting admin review.' : 'Report flagged for admin review.');
}
function applyTheme(theme){
  const chosen = theme === 'light' || theme === 'dark' ? theme : 'auto';
  if(chosen === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', chosen);
  try { localStorage.setItem(THEME_KEY, chosen); } catch(e) { /* private browsing may block storage */ }
  const button = $('#themeToggle');
  if(button){
    button.textContent = chosen === 'dark' ? '☀' : chosen === 'light' ? '☾' : '◐';
    button.setAttribute('aria-label', chosen === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    button.title = 'Change colour theme';
  }
  const mobileButton = $('#mobileThemeToggle');
  if(mobileButton){
    mobileButton.textContent = chosen === 'dark' ? '☀' : '☾';
    mobileButton.setAttribute('aria-label', chosen === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
}
function toggleTheme(){
  const current = document.documentElement.getAttribute('data-theme') || 'auto';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}
function restoreTheme(){
  let theme = 'auto';
  try { theme = localStorage.getItem(THEME_KEY) || 'auto'; } catch(e) { /* use system theme */ }
  applyTheme(theme);
}

let globalNavHandlersInstalled = false;
function closeMobileStaffDrawer(){
  const drawer=$('#mobileStaffDrawer');
  if(!drawer) return;
  drawer.classList.remove('is-open');
  document.body.classList.remove('mobile-drawer-open');
  document.querySelectorAll('[data-mobile-menu],#mobileStaffMenu').forEach(trigger=>trigger.setAttribute('aria-expanded','false'));
}
function openMobileStaffDrawer(){
  const drawer=$('#mobileStaffDrawer');
  if(!drawer || drawer.hidden) return;
  if(drawer.classList.contains('is-open')){
    closeMobileStaffDrawer();
    return;
  }
  drawer.classList.add('is-open');
  document.body.classList.add('mobile-drawer-open');
  document.querySelectorAll('[data-mobile-menu],#mobileStaffMenu').forEach(trigger=>trigger.setAttribute('aria-expanded','true'));
}

function renderNav(){
  const staffPages = [];
  if(S.role){
    const unreadCount=unreadStaffNotificationCount();
    staffPages.push(['notifications',`Notifications${unreadCount ? ` (${unreadCount})` : ''}`]);
    if(can.dashboard()) staffPages.push(['dash','Dashboard']);
    if(can.manage()) staffPages.push(['manage','Manage']);
    if(can.review()) staffPages.push(['review','Content review']);
    if(can.qrs()) staffPages.push(['qrs','QR codes']);
    if(can.account()) staffPages.push(['account','Account']);
  }
  const items = [['report','Report an issue'], ['public','Public board'], ...staffPages];
  if (S.role) {
    items.push(['logout','Log out']);
  } else items.push(['login','Staff login']);
  const active = {done:'report', detail:'dash', pending:'login'}[S.view] || S.view;
  const nav=$('#nav');
  const signature=items.map(([view,label])=>`${view}:${label}`).join('|');
  let navLinks=$('#navLinks');
  if(!navLinks || navLinks.dataset.signature!==signature){
    nav.innerHTML = `<button type="button" class="nav-toggle" aria-expanded="false" aria-controls="navLinks">☰ Menu</button><div id="navLinks" class="nav-links" data-signature="${signature}">${items.map(([v,l]) => `<button data-v="${v}">${l}</button>`).join('')}</div><button type="button" class="theme-toggle" id="themeToggle">◐ Theme</button>`;
    navLinks=$('#navLinks');
    $('#themeToggle').onclick = toggleTheme;
    const navToggle=$('#nav .nav-toggle');
    navToggle.onclick=()=>{
      const open=navToggle.getAttribute('aria-expanded')!=='true';
      navToggle.setAttribute('aria-expanded',String(open));
      navLinks.classList.toggle('is-open',open);
    };
    navLinks.querySelectorAll('button').forEach(button=>button.onclick=()=>{
      navToggle.setAttribute('aria-expanded','false');
      navLinks.classList.remove('is-open');
      if(button.dataset.v==='logout') signOut();
      else go(button.dataset.v);
    });
  }
  navLinks.querySelectorAll('button[data-v]').forEach(button=>{
    if(button.dataset.v===active) button.setAttribute('aria-current','true');
    else button.removeAttribute('aria-current');
  });
  if(!$('#mobileStaffMenu')){
    document.querySelector('.bar').insertAdjacentHTML('beforeend', '<button type="button" id="mobileStaffMenu" aria-label="Open staff menu" aria-expanded="false" hidden>☰</button>');
  }
  const mobileStaffMenu=$('#mobileStaffMenu');
  mobileStaffMenu.hidden=!S.role || staffPages.length!==1;
  if(!$('#mobileThemeToggle')){
    document.querySelector('.bar').insertAdjacentHTML('beforeend', '<button type="button" id="mobileThemeToggle" aria-label="Switch dark mode">☾</button>');
  }
  $('#mobileThemeToggle').onclick = toggleTheme;
  mobileStaffMenu.onclick=openMobileStaffDrawer;
  let bottomNav=$('#bottomNav');
  if(!bottomNav){
    bottomNav=document.createElement('nav');
    bottomNav.id='bottomNav';
    bottomNav.setAttribute('aria-label','Primary');
    document.body.appendChild(bottomNav);
  }
  const staffActive = ['notifications','dash','detail','manage','review','qrs','account','login','pending'].includes(S.view);
  const reportActive = ['report','done'].includes(S.view);
  const publicActive = S.view === 'public';
  const staffTab = !S.role
    ? `<button type="button" data-mobile-view="login" ${staffActive?'aria-current="true"':''}><span aria-hidden="true">▣</span>Staff</button>`
    : staffPages.length===1
      ? `<button type="button" data-mobile-view="${staffPages[0][0]}" ${staffActive?'aria-current="true"':''}><span aria-hidden="true">▣</span>${staffPages[0][1]}</button>`
      : `<button type="button" data-mobile-menu ${staffActive?'aria-current="true"':''} aria-expanded="false"><span aria-hidden="true">☰</span>Menu</button>`;
  bottomNav.innerHTML = `
    <button type="button" data-mobile-view="public" ${publicActive?'aria-current="true"':''}><span aria-hidden="true">▦</span>Board</button>
    <button type="button" class="bottom-report" data-mobile-view="report" ${reportActive?'aria-current="true"':''} aria-label="Report an issue"><span aria-hidden="true">+</span>Report</button>
    ${staffTab}`;
  bottomNav.querySelectorAll('[data-mobile-view]').forEach(button=>{
    button.onclick=()=>go(button.dataset.mobileView);
  });
  const menuTrigger=bottomNav.querySelector('[data-mobile-menu]');
  if(menuTrigger) menuTrigger.onclick=openMobileStaffDrawer;

  let drawer=$('#mobileStaffDrawer');
  if(!drawer){
    drawer=document.createElement('div');
    drawer.id='mobileStaffDrawer';
    drawer.setAttribute('role','dialog');
    drawer.setAttribute('aria-modal','true');
    drawer.setAttribute('aria-label','Staff navigation');
    document.body.appendChild(drawer);
  }
  drawer.hidden=!S.role;
  drawer.classList.remove('is-open');
  document.body.classList.remove('mobile-drawer-open');
  drawer.innerHTML=`<div class="mobile-drawer-backdrop" data-drawer-close></div>
    <section class="mobile-drawer-panel">
      <div class="mobile-drawer-heading"><h2>Staff menu</h2><button class="btn ghost small" type="button" data-drawer-close aria-label="Close menu">×</button></div>
      <div class="mobile-drawer-items">${staffPages.map(([view,label])=>`<button type="button" data-drawer-view="${view}" ${active===view?'aria-current="true"':''}>${label}</button>`).join('')}</div>
      <button class="mobile-drawer-logout" type="button" data-drawer-logout>Log out</button>
    </section>`;
  drawer.onclick=event=>{
    const viewButton=event.target.closest('[data-drawer-view]');
    if(viewButton){
      const view=viewButton.dataset.drawerView;
      closeMobileStaffDrawer();
      go(view);
      return;
    }
    if(event.target.closest('[data-drawer-logout]')){
      closeMobileStaffDrawer();
      signOut();
      return;
    }
    if(event.target===drawer || event.target.closest('[data-drawer-close]')) closeMobileStaffDrawer();
  };
  if(!globalNavHandlersInstalled){
    document.addEventListener('click',event=>{
      const activeMenu=event.target.closest('.flag-menu');
      document.querySelectorAll('.flag-options.is-open').forEach(options=>{
        if(!activeMenu || options.closest('.flag-menu')!==activeMenu){
          options.classList.remove('is-open');
          const button=options.closest('.flag-menu').querySelector('[data-action-menu]');
          if(button) button.setAttribute('aria-expanded','false');
        }
      });
      const currentNavLinks=$('#navLinks');
      const currentNavToggle=$('#nav .nav-toggle');
      if(currentNavLinks?.classList.contains('is-open') &&
         !currentNavLinks.contains(event.target) &&
         !currentNavToggle?.contains(event.target)){
        currentNavLinks.classList.remove('is-open');
        currentNavToggle.setAttribute('aria-expanded','false');
      }
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        closeMobileStaffDrawer();
        const navLinks=$('#navLinks');
        const navToggle=$('#nav .nav-toggle');
        if(navLinks && navToggle){
          navLinks.classList.remove('is-open');
          navToggle.setAttribute('aria-expanded','false');
        }
      }
    });
    globalNavHandlersInstalled=true;
  }
  applyTheme((() => { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch(e) { return 'auto'; } })());
  const who = $('#who'); who.hidden = false; who.textContent = S.role ? ROLES[S.role].label : 'Public'; who.title=who.textContent;
}

/* ============================================================
   VIEWS
   ============================================================ */
function viewReport(){
  const locs = db.list('locs'), cats = db.list('cats');
  const locked = qrLoc && locs.some(l => l.id === qrLoc);
  return `
  <section class="report-page">
  <h1>Report a problem</h1>
  <p class="lead">Takes under a minute. No name or phone number needed.</p> 
  <div class="live"><span class="dot" aria-hidden="true"></span><span id="currentTime"></span></div>
  <div class="card stack">
    <div>
      <label for="loc">Where is the problem?</label>
      ${locked
        ? `<div class="loc-pin">${esc(locName(qrLoc))}</div><div class="hint">Location filled in from the QR code you scanned.</div>`
        : `<select id="loc"><option value="">Choose a location</option>${locs.map(l => `<option value="${esc(l.id)}" ${S.loc===l.id?'selected':''}>${esc(l.name)}</option>`).join('')}</select>
           <div class="hint">When you scan a QR code on campus, this is filled in for you.</div>`}
    </div>
    <div>
      <label for="cat">What kind of problem is it?</label>
      <select id="cat"><option value="">Choose a category</option>${cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
    </div>
    <div>
      <label>Photo (optional but recommended)</label>
      <input id="cameraPhoto" type="file" accept="image/*" capture="environment" hidden>
      <input id="galleryPhoto" type="file" accept="image/*" hidden>
      <div class="row web-photo-controls">
        <button type="button" class="btn ghost" id="cameraBtn">📷 Take photo</button>
        <button type="button" class="btn ghost" id="galleryBtn">🖼️ Choose photo</button>
      </div>
      ${window.CampusCareMobile?.isNative ? '<button type="button" class="btn ghost native-photo-button" id="nativePhotoBtn">Take or choose photo</button>' : ''}
      <div id="photoName" class="hint" style="margin-top:8px">${esc(S.photoName || 'No photo selected.')}</div>
      <div id="prev">${S.photo ? `<img class="photo-prev" src="${esc(S.photo)}" alt="Preview of your photo">` : ''}</div>
      <div class="hint">Photos are stored securely in Supabase Storage. Staff/admin/principal can view them when authorized.</div>
    </div>
    <div>
      <label for="desc">Description (optional)</label>
      <textarea id="desc" maxlength="300" placeholder="Example: Ceiling fan makes a loud noise when switched on"></textarea>
      <div class="hint">The description can appear on the public board. Please don't write names.</div>
    </div>
    <div class="row"><button class="btn" id="submit">Submit report</button><span class="hint" id="err" role="alert"></span></div>
  </div>
  </section>`;
}

function viewDone(){
  return `
  <div class="card stack">
    <h1>Report submitted</h1>
    <p class="lead" style="margin:0">Your issue ID is <b>${esc(S.lastId)}</b>. Search for it on the public board to follow progress.</p>
    <div class="row"><button class="btn" id="again">Report another issue</button><button class="btn ghost" id="toPub">Open public board</button></div>
  </div>`;
}

function viewLogin(){
  return `
  <section class="login-layout" aria-labelledby="login-title">
    <div class="login-welcome">
      <img class="login-logo" src="static/campuscare-logo.png" alt="CampusCare logo">
      <p class="login-eyebrow">CampusCare</p>
      <h1 id="login-title">Welcome back</h1>
      <p class="login-welcome-copy">Sign in to review reports and help make your campus better for everyone.</p>
      <div class="login-note"><span class="login-note-dot" aria-hidden="true"></span> A secure space for campus staff</div>
    </div>
    <div class="login-form-panel">
      <h2>Staff sign in</h2>
      <p class="login-form-copy">For campus staff only. Use your Google account or the user ID and password provided by your administrator.</p>
      <div class="login-fields">
        <div><label for="email">Email address</label><input id="email" type="email" autocomplete="username" placeholder="name@campus.edu" value="${esc(S.loginEmail)}" required></div>
        <div><label for="pw">Password</label><div class="password-field"><input id="pw" type="password" autocomplete="current-password" placeholder="Enter your password" required><button id="togglePassword" class="password-toggle" type="button" aria-label="Show password" aria-pressed="false" title="Show password"><svg class="password-eye" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle><path class="password-eye-slash" d="m3 3 18 18"></path></svg></button></div></div>
        <div class="login-actions"><button class="btn" id="loginBtn" type="button" ${!SUPABASE_ENABLED?'disabled':''}>Log in</button><span class="hint" id="err" role="alert">${esc(S.loginError)}</span></div>
        <p class="hint login-google-label">Or sign in with Google:</p>
        <button class="btn google-signin-button" id="googleLoginBtn" type="button" ${SUPABASE_ENABLED?'':'disabled'}>
          <svg class="google-signin-icon" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.64 5.93c4.46-4.13 7.13-10.2 7.13-17.58z"></path>
            <path fill="#34A853" d="M10.54 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.28-3.12.79-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.98-6.19z"></path>
            <path fill="#FBBC05" d="M24 48c6.48 0 11.93-2.13 15.9-5.87l-7.64-5.93c-2.12 1.42-4.83 2.26-8.26 2.26-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
          </svg>
          <span>Continue with Google</span>
        </button>
      </div>
      ${!SUPABASE_ENABLED ? '<div class="warn">Supabase is not connected. Configure the project URL and publishable key first.</div>' : ''}
    </div>
  </section>`;
}

function viewPendingAccess(){
  return `<section class="card pending-access">
    <h1>Access requested</h1>
    <p>Signed in as <b>${esc(S_AUTH.email)}</b>.</p>
    <p class="hint">Your account is registered. An administrator must assign a staff role before you can open staff pages.</p>
    <div class="row">
      <button class="btn" id="checkAccess" type="button">Check access</button>
      <button class="btn ghost" id="pendingSignOut" type="button">Sign out</button>
    </div>
  </section>`;
}

function viewNotifications(){
  const nativePush=Boolean(window.CampusCareMobile?.isNative);
  const permission= nativePush ? 'native' : typeof Notification==='undefined' ? 'unsupported' : Notification.permission;
  const permissionMessage=nativePush
    ? 'Enable system push alerts to receive staff notifications when the app is in the background or closed.'
    : permission==='granted'
    ? 'Browser alerts are enabled while CampusCare is open.'
    : permission==='denied'
      ? 'Browser alerts are blocked. Allow them in your browser site settings.'
      : permission==='unsupported'
        ? 'This browser does not support system notifications.'
        : 'Enable browser alerts to see system notifications while CampusCare is open.';
  const unreadCount=unreadStaffNotificationCount();
  return `
  <section class="staff-notifications">
    <h1>Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}</h1>
    <p class="lead">New issue reports and support votes appear here.</p>
    <div class="card stack">
      <div class="row notification-settings">
        <p id="notificationPermissionStatus" class="hint">${permissionMessage}</p>
        <button class="btn small" id="enableBrowserNotifications" type="button" ${!nativePush && (permission==='granted' || permission==='denied' || permission==='unsupported')?'disabled':''}>${nativePush?'Enable mobile push alerts':permission==='granted'?'Browser alerts enabled':'Enable browser alerts'}</button>
      </div>
      <p class="hint">${nativePush?'Push delivery requires the Firebase and Supabase server setup in the mobile and database guides.':'System alerts appear while this site is open or running in the background. They do not arrive after the browser is closed.'}</p>
      ${STAFF_NOTIFICATIONS.error ? `<p class="warn" role="alert">${esc(STAFF_NOTIFICATIONS.error)}</p>` : ''}
      ${STAFF_NOTIFICATIONS.loading && !STAFF_NOTIFICATIONS.initialized ? '<p class="hint" role="status">Loading notifications…</p>' : ''}
      ${STAFF_NOTIFICATIONS.items.length ? `
        <div class="row notification-tools">
          <span class="hint">${unreadCount} unread</span>
          <button class="btn ghost small" id="markAllNotificationsRead" type="button" ${unreadCount?'':'disabled'}>Mark all as read</button>
        </div>
        <div class="notification-list">${STAFF_NOTIFICATIONS.items.map(item=>`
          <article class="notification-item ${item.read_at?'is-read':'is-unread'}">
            <div class="notification-copy">
              <b>${esc(item.message)}</b>
              <span class="hint">${when(item.created_at)}${item.read_at?' · Read':' · New'}</span>
            </div>
            <button class="btn ghost small" type="button" data-open-notification="${esc(item.id)}" data-issue-id="${esc(item.issue_id)}">Open issue</button>
          </article>`).join('')}</div>` : STAFF_NOTIFICATIONS.error ? '' : '<p class="hint">No notifications yet.</p>'}
    </div>
  </section>`;
}

function viewStaffAuditLog(){
  if(!SUPABASE_ENABLED) return '<p class="hint">Connect Supabase to view the staff activity log.</p>';
  if(STAFF_AUDIT.loading && !STAFF_AUDIT.loaded) return '<p class="hint" role="status">Loading staff activity…</p>';
  if(STAFF_AUDIT.error) return `<p class="warn" role="alert">${esc(STAFF_AUDIT.error)}</p>`;
  if(!STAFF_AUDIT.items.length) return '<p class="hint">No staff activity has been recorded yet.</p>';
  return `<div class="audit-log-list">${STAFF_AUDIT.items.map(item=>`
    <article class="audit-log-item">
      <div><b>${esc(item.operation)} · ${esc(item.table_name)}</b>${item.record_key ? ` <span class="hint">(${esc(item.record_key)})</span>` : ''}</div>
      <div class="hint">${esc(item.actor_email || 'Unknown account')} · ${when(item.created_at)}</div>
      <details>
        <summary>View recorded changes</summary>
        <pre>${esc(JSON.stringify({before:item.old_values,after:item.new_values},null,2))}</pre>
      </details>
    </article>`).join('')}</div>`;
}

function viewDash(){
  const all = db.issues(), s = stats(all), cats = db.list('cats');
  const list = all.filter(i => (S.fStatus === 'All' || i.status === S.fStatus) && (S.fCat === 'All' || i.cat === S.fCat));
  const note = can.manage() ? 'You have management access based on your assigned permissions.' : can.status() ? 'You can update issue status based on your assigned permissions.' : 'Your access is limited to the permissions assigned to your role.';
  return `
  <h1>Dashboard</h1>
  <p class="lead">${note}</p>
  <div class="warn" style="margin-bottom:16px">${SUPABASE_ENABLED ? '🟢 Supabase connected: this browser syncs reports with the shared database.' : '🟡 Supabase not configured: this browser stores reports/photos locally. No Public Key is there for Database.'}</div>
  <div class="stats">
    <div class="stat"><b>${s.total}</b><span>Total issues</span></div>
    <div class="stat"><b>${s.open}</b><span>Open</span></div>
    <div class="stat"><b>${s.resolved}</b><span>Resolved</span></div>
    <div class="stat"><b>${dur(s.avg)}</b><span>Average time to fix</span></div>
  </div>
  <div class="cols">
    <div class="card"><h2>Issues by category</h2>${bars(countBy(all,'cat',catName))}</div>
    <div class="card"><h2>Issues by location</h2>${bars(countBy(all,'loc',locName))}</div>
  </div>
  <div class="row" style="margin-bottom:14px">
    <select id="fs" aria-label="Filter by status" style="width:auto"><option>All</option>${STATUSES.map(x => `<option ${S.fStatus===x?'selected':''}>${x}</option>`).join('')}</select>
    <select id="fc" aria-label="Filter by category" style="width:auto"><option value="All">All</option>${cats.map(c => `<option value="${esc(c.id)}" ${S.fCat===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
  </div>
  ${list.length ? list.map(i => `
    <button class="issue" data-id="${esc(i.id)}">
      ${i.photo ? `<img class="thumb" data-photo-issue="${esc(i.id)}" src="${esc(i.photo)}" alt="Reported issue photo" loading="lazy">` : `<div class="thumb">No photo</div>`}
      <div class="meta">
        <div class="t">${esc(catName(i.cat))} problem <span class="badge ${stClass(i.status)}">${esc(i.status)}</span></div>
        <div class="s">${esc(locName(i.loc))}</div>
        <div class="s">${esc(i.id)}, ${when(i.created)}${i.public === false ? ', hidden from public' : ''}</div>
      </div>
    </button>`).join('') : `<div class="card">No issues match. ${can.manage() ? 'Add sample issues from the Manage page.' : ''}</div>`}`;
}

function viewDetail(){
  const i = db.get(S.selected);
  if (!i) return `<div class="card">Issue not found.</div>`;
  return `
  <p><button class="btn ghost small" id="back">Back to dashboard</button></p>
  <div class="card stack">
    <div><h1>${esc(catName(i.cat))} problem</h1>
      <div class="row"><b>${esc(i.id)}</b><span class="badge ${stClass(i.status)}">${esc(i.status)}</span></div></div>
    <div><b>Location:</b> ${esc(locName(i.loc))}</div>
    <div><b>Reported:</b> ${when(i.created)}</div>
    <div><b>Description:</b> ${i.desc ? esc(i.desc) : '<span class="hint">None given</span>'}</div>
    ${i.photo ? `<div><img class="photo-prev detail-photo" data-photo-issue="${esc(i.id)}" src="${esc(i.photo)}" alt="Photo of the reported problem" loading="lazy" role="button" tabindex="0"><div class="hint detail-photo-hint">Click photo to enlarge</div></div>` : ''}
    ${can.status() ? `
    <div>
      <label for="note">Update status</label>
      <input id="note" type="text" maxlength="120" autocomplete="off" placeholder="Note, for example: Electrician will visit tomorrow">
      <div class="hint">Press Enter or Save note to add a note without changing status. Choosing a status button saves the note with that status change.</div>
      <label class="inline note-visibility-control"><input type="checkbox" id="notePublic"> Show this note on the public board</label>
      <div class="hint">Notes are not shown on the public board unless this box is checked.</div>
      <div class="row" style="margin-top:8px"><button class="btn ghost small" id="saveNote" type="button">Save note</button></div>
      <div class="row view-detail-status-row" style="margin-top:10px">
        ${STATUSES.map(x => `<button class="btn small ${x===i.status?'':'ghost'}" data-st="${x}">${x==='Resolved'?'Resolve':x==='Rejected'?'Reject':x}</button>`).join('')}
      </div>
      <div class="card stack outcome-form" id="outcomeForm" hidden>
        <h3 id="outcomeTitle"></h3>
        <div id="rejectionFields" hidden>
          <label for="rejectionReason">Reason for rejection</label>
          <textarea id="rejectionReason" maxlength="300" placeholder="Explain why this report is being rejected"></textarea>
        </div>
        <div id="resolutionFields" hidden>
          <label for="resolutionNote">Resolution summary</label>
          <textarea id="resolutionNote" maxlength="300" placeholder="Briefly describe how the issue was resolved (optional if you add a photo)"></textarea>
          <label for="resolutionPhoto">Resolved photo (optional if you add a summary)</label>
          <input id="resolutionPhoto" type="file" accept="image/*">
          ${window.CampusCareMobile?.isNative ? '<button class="btn ghost small native-photo-button" id="nativeResolutionPhotoBtn" type="button">Take or choose resolved photo</button>' : ''}
          <span id="resolutionPhotoName" class="hint">No resolution photo selected.</span>
          <p class="hint">Provide a summary, a photo, or both. These details are visible to staff only.</p>
        </div>
        <div class="row">
          <button class="btn ghost small" id="cancelOutcome" type="button">Cancel</button>
          <button class="btn small" id="saveOutcome" type="button">Save decision</button>
        </div>
      </div>
    </div>` : `<div class="warn">View-only access. Staff or admin can change the status.</div>`}
    ${can.manage() ? `
    <div class="row" style="justify-content:space-between">
      <label class="inline"><input type="checkbox" id="pubToggle" ${i.public !== false ? 'checked' : ''}> Show on public board</label>
      <button class="btn danger small" id="del">Delete issue</button>
    </div>` : ''}
    <div><h2>History</h2>
      <ul class="history">${i.history.map((entry,index)=>({entry,index})).reverse().map(({entry,index}) => `<li><b>${esc(entry.status)}</b> <span class="hint">${when(entry.at)}</span>${entry.note ? `<div>${esc(entry.note)}</div>` : ''}${entry.photo_url ? `<img class="resolution-photo" data-resolution-photo="${index}" alt="Photo showing the resolution" hidden>` : ''}${entry.author ? `<div class="hint">Written by ${esc(entry.author)} · ${entry.public === false ? 'Staff only' : 'Public'}</div>` : ''}</li>`).join('')}</ul>
    </div>
  </div>`;
}

function viewPublic(){
  return `
  <h1>Campus issues, live</h1>
  <p class="lead">Problems reported on campus and what is being done about them.</p>
  <div class="live"><span class="dot" aria-hidden="true"></span><span id="stamp"></span></div>
  <div class="row pub-filter-row" style="margin-bottom:14px">
    <input type="text" id="pq" placeholder="Search by issue ID, place or category" aria-label="Search issues" value="${esc(S.pq)}" style="flex:1 1 240px;width:auto">
    <select id="pf" aria-label="Filter by status" style="width:auto"><option>All</option>${['Reported','In Progress','Resolved'].map(x => `<option ${S.pf===x?'selected':''}>${x}</option>`).join('')}</select>
  </div>
  <div id="pubBody"></div>`;
}
function pubBody(){
  const base = db.issues().filter(i => i.public !== false && i.status !== 'Rejected');
  const s = stats(base), q = S.pq.trim().toLowerCase();
  const list = base.filter(i => (S.pf === 'All' || i.status === S.pf) &&
    (!q || (i.id + ' ' + locName(i.loc) + ' ' + catName(i.cat) + ' ' + (isReportFlagged(i.id) ? 'This report is flagged.' : (i.desc || ''))).toLowerCase().includes(q)));
  return `
  <div class="stats">
    <div class="stat"><b>${s.reported}</b><span>Reported</span></div>
    <div class="stat"><b>${s.progress}</b><span>Being fixed</span></div>
    <div class="stat"><b>${s.resolved}</b><span>Resolved</span></div>
    <div class="stat"><b>${dur(s.avg)}</b><span>Avg time</span></div>
  </div>
  ${list.length ? list.map(i => {
    const publicUpdate = i.history.slice().reverse().find(h=>
      h && h.note && (h.public === true || h.public == null)
    );
    return `<article class="pub-item">
      <div class="pub-layout">
        <div class="pub-media">
          ${i.photo && !isPhotoHidden(i.id) ? `<img class="pub-photo" data-photo-issue="${esc(i.id)}" src="${esc(i.photo)}" alt="Photo attached to report ${esc(i.id)}" loading="lazy" role="button" tabindex="0">` : ''}
        </div>
        <div class="pub-details">
          <div class="row"><span class="badge ${stClass(i.status)}">${esc(i.status)}</span><b>${esc(catName(i.cat))}</b></div>
          <h2 class="pub-location">${esc(locName(i.loc))}</h2>
          ${isReportFlagged(i.id) ? '<p class="pub-description">This report is flagged.</p>' : i.desc ? `<p class="pub-description">${esc(i.desc)}</p>` : ''}
          ${publicUpdate ? `<p class="hint pub-update">Update: ${esc(publicUpdate.note)}${publicUpdate.author ? ` <span>— ${esc(publicUpdate.author)}</span>` : ''}</p>` : ''}
          <div class="hint pub-id">${esc(i.id)}, reported ${ago(i.created)}</div>
        </div>
      </div>
      <div class="feedback-actions" aria-label="Community feedback">
        <button class="btn ghost small support-button" type="button" data-vote="${esc(i.id)}" ${feedbackReady() ? '' : 'disabled'}>${hasVoted(i.id) ? '↩ Withdraw' : '▲ Support'} ${voteCount(i.id)}</button>
        <div class="flag-menu">
          <button class="btn ghost small action-menu" type="button" data-action-menu aria-label="More report actions" aria-expanded="false">⋯</button>
          <div class="flag-options">
            <button class="btn ghost small" type="button" data-flag="report" data-id="${esc(i.id)}" ${feedbackReady() ? '' : 'disabled'}>Flag report</button>
            ${i.photo && !isPhotoHidden(i.id) ? `<button class="btn ghost small" type="button" data-flag="photo" data-id="${esc(i.id)}" ${feedbackReady() ? '' : 'disabled'}>Flag photo</button>` : ''}
          </div>
        </div>
      </div>
    </article>`; }).join('') : `<div class="card">No issues to show.</div>`}
  ${FEEDBACK.error ? `<p class="hint" role="status">${esc(FEEDBACK.error)}</p>` : FEEDBACK.loading ? '<p class="hint" role="status">Loading shared feedback…</p>' : ''}`;
}
function refreshPublic(){
  if (S.view !== 'public' || !$('#pubBody')) return;
  const body=$('#pubBody');
  const openIssueIds=new Set(
    [...body.querySelectorAll('.flag-options.is-open')]
      .map(options=>options.closest('.pub-item')?.querySelector('[data-vote]')?.dataset.vote)
      .filter(Boolean)
  );
  const template=document.createElement('template');
  template.innerHTML=pubBody();
  preserveIssuePhotos(body,template.content);
  body.replaceChildren(template.content);
  body.querySelectorAll('.pub-item').forEach(item=>{
    const issueId=item.querySelector('[data-vote]')?.dataset.vote;
    if(!issueId || !openIssueIds.has(issueId)) return;
    const options=item.querySelector('.flag-options');
    const button=item.querySelector('[data-action-menu]');
    if(options) options.classList.add('is-open');
    if(button) button.setAttribute('aria-expanded','true');
  });
  updatePublicStamp();
  updateMobileOnlineUi();
}
function updatePublicStamp(){
  const stamp=$('#stamp');
  if(stamp) stamp.textContent = 'Live. Checked ' + new Date().toLocaleString([], {dateStyle:'medium', timeStyle:'medium'});
}

function viewManage(){
  const issues = db.issues();
  const sec = (kind, title, items, ph) => `
  <div class="card stack">
    <div class="row" style="justify-content:space-between;align-items:center">
      <h2>${title}</h2>
      <button class="btn small" type="button" data-save-all="${kind}">Save names</button>
    </div>
    <p class="hint">Use the arrows to arrange the order shown across the app.</p>
    <div>${items.map((x,index) => `
      <div class="edit-row" data-kind="${kind}" data-id="${esc(x.id)}">
        <div class="catalog-order-controls">
          <button class="btn ghost small" type="button" data-move="up" aria-label="Move ${esc(x.name)} up" title="Move up" ${index===0?'disabled':''}>↑</button>
          <button class="btn ghost small" type="button" data-move="down" aria-label="Move ${esc(x.name)} down" title="Move down" ${index===items.length-1?'disabled':''}>↓</button>
        </div>
        <input type="text" value="${esc(x.name)}" maxlength="60" aria-label="${title} name">
        <button class="btn ghost small" data-act="del">Delete</button>
        <span class="hint">${issues.filter(i => i[FIELD[kind]] === x.id).length} issues</span>
      </div>`).join('')}</div>
    <div class="edit-row"><input type="text" id="new-${kind}" placeholder="${ph}" maxlength="60" aria-label="New name"><button class="btn small" data-add="${kind}">Add</button></div>
  </div>`;
  const knownPermissions=new Set(ROLE_PERMISSIONS.map(([key])=>key));
  const roleEditor = ROLE_MANAGER.loading
      || (SUPABASE_ENABLED && !ROLE_MANAGER.loaded && !ROLE_MANAGER.error)
      ? '<p class="hint" role="status">Loading roles and permissions…</p>'
      : ROLE_MANAGER.error
        ? `<p class="warn" role="alert">${esc(ROLE_MANAGER.error)}</p>`
        : !ROLE_MANAGER.loaded
          ? '<p class="hint">Role management is unavailable until Supabase is connected.</p>'
          : ROLE_MANAGER.roles.length
          ? ROLE_MANAGER.roles.map(role=>{
            const unknown=role.permissions.filter(permission=>!knownPermissions.has(permission));
            return `<div class="role-row" data-role-id="${esc(role.id)}">
              <div class="role-heading">
                <div><b>${esc(role.label)}</b> <span class="hint">${role.isSystem ? 'System role' : 'Custom role'}</span></div>
                <div class="role-admin-actions">
                  <span class="hint">Key: ${esc(role.key)}</span>
                  <button class="btn danger small" type="button" data-delete-role="${esc(role.id)}" ${role.isSystem?'disabled title="System roles cannot be deleted"':''}>Delete</button>
                </div>
              </div>
              <label for="role-name-${esc(role.id)}">Display name</label>
              <input id="role-name-${esc(role.id)}" type="text" data-role-name value="${esc(role.label)}" maxlength="60">
              <fieldset>
                <legend>Permissions</legend>
                <div class="permission-grid">${ROLE_PERMISSIONS.map(([key,label])=>{
                  const selfManage=role.key===S.role && key==='manage';
                  return `<label class="inline"><input type="checkbox" data-role-permission="${esc(key)}" ${role.permissions.includes(key)?'checked':''} ${selfManage?'disabled':''}><span>${esc(label)}${selfManage?' (required for your current access)':''}</span></label>`;
                }).join('')}</div>
              </fieldset>
              ${unknown.length ? `<p class="hint">Other permissions are preserved: ${unknown.map(esc).join(', ')}</p>` : ''}
              <div class="role-editor-actions"><button class="btn small" type="button" data-save-role="${esc(role.id)}">Save changes</button></div>
            </div>`;
          }).join('')
          : '<p class="hint">No roles were found in Supabase.</p>';
  const staffDirectory = STAFF_DIRECTORY.loading
      || (SUPABASE_ENABLED && !STAFF_DIRECTORY.loaded && !STAFF_DIRECTORY.error)
      || (SUPABASE_ENABLED && !ROLE_MANAGER.loaded && !ROLE_MANAGER.error)
      ? '<p class="hint" role="status">Loading signed-in accounts…</p>'
      : STAFF_DIRECTORY.error
        ? `<p class="warn" role="alert">${esc(STAFF_DIRECTORY.error)}</p>`
        : ROLE_MANAGER.error
          ? `<p class="warn" role="alert">${esc(ROLE_MANAGER.error)}</p>`
          : !STAFF_DIRECTORY.loaded
            ? '<p class="hint">Connect Supabase to manage staff access.</p>'
            : STAFF_DIRECTORY.users.length
              ? STAFF_DIRECTORY.users.map(user=>{
                const currentRole=ROLE_MANAGER.roles.find(role=>role.id===user.roleId);
                const missingRole=user.roleId && !currentRole;
                const provider=user.provider==='google' ? 'Google' : user.provider;
                return `<div class="staff-access-row" data-staff-user="${esc(user.userId)}" data-search="${esc(user.email.toLowerCase())}">
                  <div class="staff-account">
                    <b>${esc(user.email || 'No email available')}</b>
                    <span class="hint">${esc(provider)}${user.createdAt ? ` · First seen ${when(user.createdAt)}` : ''}</span>
                    <span class="hint">${currentRole ? `Current access: ${esc(currentRole.label)}` : missingRole ? 'Current role is missing' : 'No role assigned yet'}</span>
                  </div>
                  <div class="staff-access-actions">
                    <select data-user-role aria-label="Staff role for ${esc(user.email)}">
                      <option value="">No staff access</option>
                      ${missingRole ? `<option value="${esc(user.roleId)}" selected>Current role unavailable</option>` : ''}
                      ${ROLE_MANAGER.roles.map(role=>`<option value="${esc(role.id)}" ${role.id===user.roleId?'selected':''}>${esc(role.label)}</option>`).join('')}
                    </select>
                    <button class="btn small" type="button" data-save-user-access>Save access</button>
                  </div>
                </div>`;
              }).join('')
              : '<p class="hint">No signed-in accounts yet. Ask staff to sign in once with Google, then refresh this page.</p>';
  return `
  <section class="manage-page">
  <h1>Manage</h1>
  <p class="lead">Admin only. Changes sync to everyone automatically.</p>
  <div class="stack">
    ${sec('locs','Locations', db.list('locs'), 'Example: Block C, Room 101')}
    <div class="warn">Renaming a location keeps its QR code working, because the code stores a fixed ID, not the name.</div>
    ${sec('cats','Categories', db.list('cats'), 'Example: Internet')}
    <div class="card stack">
      <h2>Content moderation</h2>
      <p class="hint">Review shared user flags from the dedicated Content review page.</p>
      <button class="btn" type="button" data-go-review>Open content review${flagCount() ? ` (${flagCount()} pending)` : ''}</button>
    </div>
    <div class="card stack">
      <h2>Staff access</h2>
      <p class="hint">Google accounts appear here after their first sign-in. Assign an existing permission role to grant access.</p>
      ${!SUPABASE_ENABLED ? '<p class="warn" role="alert">Connect Supabase before managing roles.</p>' : ''}
      <div class="row staff-directory-tools">
        <div><label for="staffUserSearch">Search by email</label><input id="staffUserSearch" type="search" placeholder="name@example.com"></div>
        <button class="btn ghost small" id="refreshStaffDirectory" type="button">Refresh accounts</button>
      </div>
      <div class="staff-access-list">${staffDirectory}</div>
      <details class="role-presets">
        <summary>Manage permission roles</summary>
        <p class="hint">Roles are reusable permission sets. Account permissions change when you assign a role above.</p>
        <div class="stack">${roleEditor}</div>
        <div class="card stack role-create-form">
          <h3>Create a role</h3>
          <label for="new-role-name">Display name</label>
          <input id="new-role-name" type="text" maxlength="60" placeholder="Example: Facilities staff">
          <fieldset>
            <legend>Permissions</legend>
            <div class="permission-grid">${ROLE_PERMISSIONS.map(([key,label])=>`<label class="inline"><input type="checkbox" data-new-role-permission="${esc(key)}"><span>${esc(label)}</span></label>`).join('')}</div>
          </fieldset>
          <button class="btn small" type="button" id="createRole" ${SUPABASE_ENABLED?'':'disabled'}>Create role</button>
        </div>
      </details>
    </div>
    <div class="card stack">
      <div class="row audit-log-heading">
        <h2>Staff activity log</h2>
        <button class="btn ghost small" id="refreshStaffAudit" type="button">Refresh</button>
      </div>
      <p class="hint">Recent issue, role, permission, staff-access, catalog, and content-review changes. Only managers can view this log.</p>
      ${viewStaffAuditLog()}
    </div>
  </div>
  </section>`;
}

function viewContentReview(){
  const flags = FEEDBACK.flags.filter(f => f.status === 'pending');
  return `
    <h1>Content review</h1>
    <p class="lead">Admin review queue for reports and photos flagged by users.</p>
    <div class="card stack">
      <p class="hint">While a report flag is pending, its public description is replaced with “This report is flagged.” A reviewer can hide it from the public board; hiding does not delete it, and staff can still find it in the dashboard. Pending photo flags hide the photo for everyone.</p>
      ${flags.length ? flags.map(f => {
        const issue = db.get(f.issueId);
        return `<div class="moderation-row"><div><b>${esc(f.target === 'photo' ? 'Photo' : 'Report')} · ${esc(f.issueId)}</b><div>${esc(f.reason || 'No reason provided')}</div><div class="hint">${when(f.createdAt)}${issue ? ' · ' + esc(locName(issue.loc)) : ' · Issue no longer exists'}</div></div><div class="row"><button class="btn small" type="button" data-review="dismiss" data-flag-id="${esc(f.id)}">Dismiss flag</button>${f.target === 'report' && issue ? `<button class="btn ghost small" type="button" data-review="hide" data-flag-id="${esc(f.id)}">Hide from public board</button>` : ''}<button class="btn ghost small" type="button" data-review="resolve" data-flag-id="${esc(f.id)}">Resolve</button></div></div>`;
      }).join('') : '<div class="hint">No content waiting for review.</div>'}
    </div>`;
}

function viewQrs(){
  const base = db.base();
  const item = (title, path) => `<div class="qr-item"><div class="qr" data-path="${esc(path)}"></div><b>${esc(title)}</b><div class="u"></div><button class="btn ghost small noprint" data-save>Save image</button></div>`;
  return `
  <h1>QR codes</h1>
  <p class="lead">Optional until the site is hosted. Print one for each place and stick it there.</p>
  <div class="card stack noprint" style="margin-bottom:16px">
    <div><label for="base">Website address</label>
      <input id="base" type="text" value="${esc(base)}" placeholder="https://your-project.vercel.app">
      <div class="hint">After you host the site, paste its real address here. Every code below updates.</div></div>
    ${/^https?:\/\//.test(base) ? '' : '<div class="warn">This address does not start with http or https, so phones cannot open it yet.</div>'}
    <div class="row"><button class="btn small" id="applyBase">Update QR codes</button><button class="btn ghost small" id="print">Print all</button></div>
    <div class="hint">If "Save image" does nothing, press and hold the code and choose Save image.</div>
  </div>
  <h2>Public board</h2>
  <div class="qr-grid" style="margin-bottom:20px">${item('Live public board', '?view=public')}</div>
  <h2>Locations</h2>
  <div class="qr-grid">${db.list('locs').map(l => item(l.name, '?loc=' + encodeURIComponent(l.id))).join('')}</div>`;
}

/* ============================================================
   SECTION: FORM HANDLERS AND USER ACTIONS
   ============================================================
   This is the part that listens to real user actions such as:
   - choosing a photo,
   - submitting a report,
   - pressing a button,
   - filtering list items,
   - logging in or logging out.

   In web apps, these are usually attached to DOM elements with .onclick,
   .onchange or addEventListener. The browser fires these events whenever
   a user interacts with the page.
   ============================================================ */
function compressImage(file, cb){
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, 800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      cb(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => cb(null);
    img.src = reader.result;
  };
  reader.onerror = () => cb(null);
  reader.readAsDataURL(file);
}

async function imageDataUrlToFile(dataUrl, filename){
  const response=await fetch(dataUrl);
  const blob=await response.blob();
  if(!blob.type.startsWith('image/')) throw new Error('The photo capture did not return an image.');
  return new File([blob],filename,{type:blob.type});
}

let reportClockTimer = null;
function bindReport(){
  if(reportClockTimer) clearInterval(reportClockTimer);
  const sel = $('#loc');
  if (sel) sel.onchange = () => S.loc = sel.value;

  const processPhoto = (f) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      $('#err').textContent = 'Please choose an image file.';
      return;
    }
    compressImage(f, data => {
      if (!data) {
        $('#err').textContent = 'That file could not be read as an image.';
        return;
      }
      S.photo = data;
      S.photoName = f.name || 'Photo selected';
      const photoName = $('#photoName');
      const preview = $('#prev');
      const error = $('#err');
      if(photoName) photoName.textContent = S.photoName;
      if(preview) preview.innerHTML = `<img class="photo-prev" src="${data}" alt="Preview of your photo">`;
      if(error) error.textContent = '';
    });
  };

  $('#cameraBtn').onclick = () => $('#cameraPhoto').click();
  $('#galleryBtn').onclick = () => $('#galleryPhoto').click();
  $('#cameraPhoto').onchange = e => processPhoto(e.target.files[0]);
  $('#galleryPhoto').onchange = e => processPhoto(e.target.files[0]);
  const nativePhotoButton=$('#nativePhotoBtn');
  if(nativePhotoButton) nativePhotoButton.onclick=async()=>{
    nativePhotoButton.disabled=true;
    try{
      const dataUrl=await window.CampusCareMobile.pickPhoto();
      if(dataUrl) processPhoto(await imageDataUrlToFile(dataUrl,`campuscare-${Date.now()}.jpg`));
    }catch(error){
      console.error('Could not access the phone camera or photo library:',error);
      $('#err').textContent='Could not open the camera or photo library: ' + error.message;
    }finally{
      nativePhotoButton.disabled=false;
    }
  };

  const clock = () => {
    const el = $('#currentTime');
    if (el) el.textContent = 'Current device time: ' + new Date().toLocaleString();
  };
  clock();
  reportClockTimer = setInterval(clock, 1000);

  $('#submit').onclick = async () => {
    const cat = $('#cat').value, desc = $('#desc').value.trim();
    const loc = qrLoc && db.list('locs').some(l => l.id === qrLoc) ? qrLoc : S.loc;
    if (!loc) { $('#err').textContent = 'Choose where the problem is.'; return; }
    if (!cat) { $('#err').textContent = 'Choose a category.'; return; }

    // Best-effort duplicate suggestion using the reports currently loaded in this browser.
    // This is a usability aid only; shared duplicate prevention requires a database-backed query.
    const normalizedDesc = value => String(value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const newWords = new Set(normalizedDesc(desc).split(' ').filter(w => w.length > 3));
    const possibleMatches = db.issues().filter(existing => {
      if(existing.loc !== loc || existing.cat !== cat || ['Resolved','Rejected'].includes(existing.status) || existing.public === false) return false;
      const oldWords = new Set(normalizedDesc(existing.desc).split(' ').filter(w => w.length > 3));
      const overlap = [...newWords].filter(w => oldWords.has(w)).length;
      const similarity = newWords.size ? overlap / newWords.size : 0;
      return !desc || !existing.desc || similarity >= 0.45;
    }).slice(0, 3);
    if(possibleMatches.length){
      const first = possibleMatches[0];
      const summary = possibleMatches.map(i => `${i.id} — ${locName(i.loc)} / ${catName(i.cat)}\n${(i.desc || 'No description').slice(0,110)}`).join('\n\n');
      const reviewExisting = window.confirm(`A similar active report may already exist:\n\n${summary}\n\nPress OK to review existing reports instead of submitting. Press Cancel only if this is a different issue and you want to continue.`);
      if(reviewExisting){
        S.pq = first.id;
        go('public');
        setTimeout(() => { const search = $('#pq'); if(search){ search.value = first.id; search.dispatchEvent(new Event('input')); } }, 0);
        return;
      }
    }

    // ISO timestamp currently comes from the device clock; database-authoritative timestamps remain an external migration.
    const now = new Date().toISOString();
    const issue = {
      id: db.nextId(),
      loc,
      cat,
      desc,
      photo: S.photo,
      coords: null,
      status: 'Reported',
      created: now,
      public: true,
      history: [{status:'Reported', note:'Report submitted', at: now}]
    };

    /* Save locally first so the UI is responsive. */
    if (!db.add(issue)) {
      $('#err').textContent = 'Browser storage is full. Remove old demo issues or use a smaller photo.';
      return;
    }

    $('#submit').disabled = true;
    $('#submit').textContent = SUPABASE_ENABLED ? 'Uploading…' : 'Saving…';

    /* In Supabase mode, upload the image to private Storage and save its path. */
    if (SUPABASE_ENABLED && issue.photo) {
      const path = await uploadPhotoToSupabase(issue.photo, issue.id);
      if(!path){
        db.remove(issue.id);
        $('#submit').disabled = false;
        $('#submit').textContent = 'Submit report';
        $('#err').textContent = 'Photo upload failed. The report was not submitted.';
        return;
      }
      issue.photo_url = path;
      issue.photo = null;
    }

    const pushed = await pushIssue(issue);
    if (!pushed.ok) {
      // In shared-database mode, never present an unsynced local-only copy as submitted.
      db.remove(issue.id);
      if (SUPABASE_ENABLED && issue.photo_url) {
        try { await sb.storage.from('issue-photos').remove([issue.photo_url]); }
        catch (cleanupError) { console.warn('Orphan photo cleanup failed:', cleanupError); }
      }
      $('#submit').disabled = false;
      $('#submit').textContent = 'Submit report';
      $('#err').textContent = `Submission failed: ${pushed.error?.message || 'Supabase rejected the issue insert.'} Nothing was submitted to the shared board.`;
      return;
    }

    /* Keep the local copy aligned with the remote row. */
    db.update(issue.id, i => {
      i.photo_url = issue.photo_url || null;
      i.photo = issue.photo || null;
    });

    if(reportClockTimer) { clearInterval(reportClockTimer); reportClockTimer=null; }
    S.lastId = issue.id;
    S.photo = null;
    S.photoName = '';
    go('done');
  };
}
function bindLogin(){
  const doLogin = async () => {
    const email=$('#email').value.trim(); const password=$('#pw').value;
    S.loginEmail=email;
    S.loginError='';
    const error=$('#err'); error.textContent='';
    if(!email || !password){ error.textContent='Enter your email and password.'; return; }
    if(!sb){ error.textContent='Supabase is not configured.'; return; }
    $('#loginBtn').disabled=true;
    try {
      const {error:loginError}=await sb.auth.signInWithPassword({email,password});
      if(loginError) throw loginError;
      const ok=await loadSignedInRole();
      if(!ok){
        if(S_AUTH.pending){ S.view='pending'; render(); return; }
        throw new Error(S.loginError || 'Could not verify your staff access.');
      }
      S.loginEmail='';
      S.loginError='';
      await activateNativeStaffFeatures();
      if(openPendingMobileNotifications()) render();
      else go('dash');
      toast('Signed in as '+ROLES[S.role].label);
    } catch(e){
      S.loginError=e.message || 'Sign-in failed.';
      const currentError=$('#err');
      if(currentError) currentError.textContent=S.loginError;
    }
    finally { const b=$('#loginBtn'); if(b) b.disabled=false; }
  };
  const googleButton=$('#googleLoginBtn');
  googleButton.onclick=async()=>{
    S.loginError='';
    const error=$('#err');
    if(error) error.textContent='';
    if(!sb){ if(error) error.textContent='Supabase is not configured.'; return; }
    googleButton.disabled=true;
    try{
      const nativeMobile=Boolean(window.CampusCareMobile?.isNative);
      const {data,error:oauthError}=await sb.auth.signInWithOAuth({
        provider:'google',
        options:{
          redirectTo:nativeMobile ? window.CampusCareMobile.authRedirectUrl : here + '?view=login',
          ...(nativeMobile ? {skipBrowserRedirect:true} : {})
        }
      });
      if(oauthError) throw oauthError;
      if(nativeMobile){
        if(!data?.url) throw new Error('Supabase did not return the Google sign-in URL.');
        await window.CampusCareMobile.openOAuth(data.url);
      }
    }catch(e){
      S.loginError=e.message || 'Google sign-in failed.';
      const currentError=$('#err');
      if(currentError) currentError.textContent=S.loginError;
      googleButton.disabled=false;
    }
  };
  const passwordToggle=$('#togglePassword');
  passwordToggle.onclick=()=>{
    const password=$('#pw'), button=$('#togglePassword');
    const show=password.type === 'password';
    password.type=show ? 'text' : 'password';
    button.setAttribute('aria-label',show ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed',String(show));
    button.title=show ? 'Hide password' : 'Show password';
  };
  $('#loginBtn').onclick=doLogin;
  $('#email').oninput=e=>S.loginEmail=e.target.value;
  $('#pw').onkeydown=e=>{if(e.key==='Enter') doLogin();};
  $('#email').onkeydown=e=>{if(e.key==='Enter') doLogin();};
}

function bindPendingAccess(){
  $('#checkAccess').onclick=async()=>{
    const button=$('#checkAccess');
    button.disabled=true;
    try{
      const hasAccess=await loadSignedInRole();
      if(hasAccess){ S.view='dash'; render(); }
      else if(S_AUTH.pending) toast('Access is still waiting for administrator approval.');
      else toast(S.loginError || 'Could not verify your staff access.');
    }finally{
      const current=$('#checkAccess');
      if(current) current.disabled=false;
    }
  };
  $('#pendingSignOut').onclick=signOut;
}

function viewAccount(){
  const passwordSettings=S_AUTH.provider==='google'
    ? '<p class="hint">Your sign-in uses Google. Manage your password through your Google account.</p>'
    : `<div><label for="currentPassword">Current password</label><input id="currentPassword" type="password" autocomplete="current-password"></div>
      <div><label for="newPassword">New password</label><input id="newPassword" type="password" minlength="8" autocomplete="new-password"></div>
      <div><label for="confirmPassword">Confirm new password</label><input id="confirmPassword" type="password" minlength="8" autocomplete="new-password"></div>
      <div class="row"><button class="btn" id="changePassword" type="button">Change password</button><span id="accountMessage" class="hint" role="status"></span></div>`;
  return `
    <section class="account-page">
    <h1>Account settings</h1>
    <p class="lead">Your account is managed securely by Supabase.</p>
    <div class="card stack">
      <p><b>Signed in as:</b> ${esc(ROLES[S.role]?.label || S.role || '')}</p>
      <p><b>Email:</b> ${esc(S_AUTH.email)}</p>
      ${passwordSettings}
    </div>
    </section>`;
}
function bindAccount(){
  const changePasswordButton=$('#changePassword');
  if(!changePasswordButton) return;
  changePasswordButton.onclick=async()=>{
    const current=$('#currentPassword').value, next=$('#newPassword').value, confirmNew=$('#confirmPassword').value;
    const message=$('#accountMessage'); message.textContent='';
    if(next.length<8){message.textContent='Use at least 8 characters.';return;}
    if(next!==confirmNew){message.textContent='The new passwords do not match.';return;}
    try {
      const {error:verifyError}=await sb.auth.signInWithPassword({email:S_AUTH.email,password:current});
      if(verifyError) throw new Error('Current password is incorrect.');
      const {error}=await sb.auth.updateUser({password:next});
      if(error) throw error;
      $('#currentPassword').value=''; $('#newPassword').value=''; $('#confirmPassword').value='';
      message.textContent='Password updated in Supabase. Use the new password on other devices too.';
    } catch(e){message.textContent=e.message || 'Could not update password.';}
  };
}

function bindDash(){
  $('#fs').onchange = e => { S.fStatus = e.target.value; render(); };
  $('#fc').onchange = e => { S.fCat = e.target.value; render(); };
  document.querySelectorAll('.issue').forEach(b => b.onclick = () => { S.selected = b.dataset.id; go('detail'); });
}

function bindNotifications(){
  const enableButton=$('#enableBrowserNotifications');
  if(enableButton) enableButton.onclick=()=>window.CampusCareMobile?.isNative
    ? registerNativeStaffPush(true)
    : requestBrowserNotifications();
  const markAllButton=$('#markAllNotificationsRead');
  if(markAllButton) markAllButton.onclick=async()=>{
    const readAt=new Date().toISOString();
    try{
      const {error}=await sb.from('cit_staff_notifications')
        .update({read_at:readAt})
        .eq('recipient_user_id',S_AUTH.userId)
        .is('read_at',null);
      if(error) throw error;
      STAFF_NOTIFICATIONS.items.forEach(item=>{ if(!item.read_at) item.read_at=readAt; });
      render();
    }catch(error){
      console.error('Could not mark all notifications as read:',error);
      toast('Could not update notifications: ' + error.message);
    }
  };
  document.querySelectorAll('[data-open-notification]').forEach(button=>button.onclick=async()=>{
    try{
      await markStaffNotificationRead(button.dataset.openNotification);
      if(!can.dashboard()){
        render();
        toast('Your current role does not have permission to open issue details.');
        return;
      }
      S.selected=button.dataset.issueId;
      if(!db.get(S.selected)) await syncFromSupabase();
      if(db.get(S.selected)) go('detail');
      else{
        render();
        toast('That issue is no longer available.');
      }
    }catch(error){
      console.error('Could not open staff notification:',error);
      toast('Could not open notification: ' + error.message);
    }
  });
}

function bindDetail(){
  $('#back').onclick = () => go('dash');
  let pendingOutcomeStatus=null;
  let nativeResolutionPhotoFile=null;
  const detailPhoto=$('.detail-photo');
  if(detailPhoto){
    detailPhoto.onclick=()=>openImagePreview(detailPhoto);
    detailPhoto.onkeydown=e=>{
      if(e.key==='Enter' || e.key===' '){
        e.preventDefault();
        openImagePreview(detailPhoto);
      }
    };
  }
  document.querySelectorAll('[data-resolution-photo]').forEach(image=>{
    const historyEntry=db.get(S.selected)?.history[Number(image.dataset.resolutionPhoto)];
    if(!historyEntry?.photo_url) return;
    signedPhotoUrl(historyEntry.photo_url).then(url=>{
      if(url && image.isConnected){
        image.src=url;
        image.hidden=false;
        image.onclick=()=>openImagePreview(image);
      }
    }).catch(error=>console.error('Could not load resolution photo:',error));
  });
  const resolutionPhoto=$('#resolutionPhoto');
  if(resolutionPhoto) resolutionPhoto.onchange=()=>{
    const file=resolutionPhoto.files[0];
    nativeResolutionPhotoFile=null;
    $('#resolutionPhotoName').textContent=file ? file.name : 'No resolution photo selected.';
  };
  const nativeResolutionPhotoButton=$('#nativeResolutionPhotoBtn');
  if(nativeResolutionPhotoButton) nativeResolutionPhotoButton.onclick=async()=>{
    nativeResolutionPhotoButton.disabled=true;
    try{
      const dataUrl=await window.CampusCareMobile.pickPhoto();
      if(dataUrl){
        nativeResolutionPhotoFile=await imageDataUrlToFile(dataUrl,`campuscare-resolution-${Date.now()}.jpg`);
        $('#resolutionPhotoName').textContent=nativeResolutionPhotoFile.name;
      }
    }catch(error){
      console.error('Could not access a resolution photo:',error);
      toast('Could not open the camera or photo library: ' + error.message);
    }finally{
      nativeResolutionPhotoButton.disabled=false;
    }
  };
  const outcomeForm=$('#outcomeForm');
  if(outcomeForm) $('#cancelOutcome').onclick=()=>{
    pendingOutcomeStatus=null;
    nativeResolutionPhotoFile=null;
    outcomeForm.hidden=true;
    $('#rejectionReason').value='';
    $('#resolutionNote').value='';
    $('#resolutionPhoto').value='';
    $('#resolutionPhotoName').textContent='No resolution photo selected.';
  };
  const saveOutcomeButton=$('#saveOutcome');
  if(saveOutcomeButton) saveOutcomeButton.onclick=async()=>{
    if(!can.status() || !pendingOutcomeStatus) return;
    const status=pendingOutcomeStatus;
    const rejectionReason=$('#rejectionReason').value.trim();
    const resolutionNote=$('#resolutionNote').value.trim();
    const selectedFile=nativeResolutionPhotoFile || $('#resolutionPhoto').files[0];
    if(status==='Rejected' && !rejectionReason){
      toast('Enter a reason before rejecting this report.');
      $('#rejectionReason').focus();
      return;
    }
    if(status==='Resolved' && !resolutionNote && !selectedFile){
      toast('Add a resolution summary or photo before resolving this report.');
      $('#resolutionNote').focus();
      return;
    }
    if(selectedFile && !selectedFile.type.startsWith('image/')){
      toast('Choose an image for the resolved photo.');
      return;
    }

    const issue=db.get(S.selected);
    if(!issue){ toast('Issue not found. Reload and try again.'); return; }
    const previous={...issue,history:issue.history.map(entry=>({...entry}))};
    saveOutcomeButton.disabled=true;
    saveOutcomeButton.textContent=selectedFile ? 'Uploading…' : 'Saving…';
    let uploadedPath=null;
    let uploadFailureWasReported=false;
    const discardUploadedPhoto=async()=>{
      if(!uploadedPath) return;
      const path=uploadedPath;
      uploadedPath=null;
      try{
        const {error}=await sb.storage.from('issue-photos').remove([path]);
        if(error) console.warn('Could not remove the unused resolution photo:',error);
      }catch(error){
        console.warn('Could not remove the unused resolution photo:',error);
      }
    };
    try{
      if(selectedFile){
        const compressedImage=await new Promise(resolve=>compressImage(selectedFile,resolve));
        if(!compressedImage) throw new Error('The resolved photo could not be processed.');
        uploadedPath=await uploadPhotoToSupabase(compressedImage,`${issue.id}-resolution`);
        if(!uploadedPath){
          uploadFailureWasReported=true;
          throw new Error('The resolved photo could not be uploaded.');
        }
      }
      const entry={
        status,
        note:status==='Rejected' ? rejectionReason : resolutionNote,
        at:new Date().toISOString(),
        author:ROLES[S.role]?.label || S.role || 'Staff',
        public:false
      };
      if(uploadedPath) entry.photo_url=uploadedPath;
      db.update(issue.id,current=>{
        current.status=status;
        current.history.push(entry);
      });
      const updated=db.get(issue.id);
      const result=await pushIssueUpdate(issue.id,{status:updated.status,history:updated.history});
      if(!result.ok){
        restoreIssue(previous);
        await discardUploadedPhoto();
        toast(issueUpdateError(result.error));
        return;
      }
      pendingOutcomeStatus=null;
      render();
      toast(status==='Resolved' ? 'Resolution saved for staff.' : 'Rejection reason saved for staff.');
    }catch(error){
      await discardUploadedPhoto();
      restoreIssue(previous);
      console.error('Could not save issue outcome:',error);
      if(!uploadFailureWasReported) toast('Could not save decision: ' + error.message);
    }finally{
      const currentButton=$('#saveOutcome');
      if(currentButton){
        currentButton.disabled=false;
        currentButton.textContent='Save decision';
      }
    }
  };
  const saveNoteOnly = async () => {
    if (!can.status()) return;
    const field=$('#note');
    const note=field.value.trim();
    if(!note){ toast('Type a note first.'); field.focus(); return; }
    const selectedId=S.selected;
    const previous={...db.get(selectedId),history:db.get(selectedId).history.slice()};
    const author=ROLES[S.role]?.label || S.role || 'Staff';
    const isPublic=$('#notePublic').checked;
    db.update(selectedId, i => {
      i.history.push({status:i.status,note,at:new Date().toISOString(),public:isPublic,author});
    });
    const result=await pushIssueUpdate(selectedId,{history:db.get(selectedId).history});
    if(!result.ok){
      restoreIssue(previous);
      render();
      toast(issueUpdateError(result.error));
      return;
    }
    render();
    toast('Note saved to Supabase.');
  };
  const noteField=$('#note');
  if(noteField){
    noteField.addEventListener('keydown',e=>{
      if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); saveNoteOnly(); }
    });
    $('#saveNote').onclick=saveNoteOnly;
  }
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
    if (!can.status()) return;
    const note = $('#note').value.trim(), st = b.dataset.st;
    if(st==='Resolved' || st==='Rejected'){
      pendingOutcomeStatus=st;
      $('#outcomeTitle').textContent=st==='Rejected' ? 'Reject this report' : 'Resolve this report';
      $('#rejectionFields').hidden=st!=='Rejected';
      $('#resolutionFields').hidden=st!=='Resolved';
      if(st==='Rejected'){
        nativeResolutionPhotoFile=null;
        $('#resolutionNote').value='';
        $('#resolutionPhoto').value='';
        $('#resolutionPhotoName').textContent='No resolution photo selected.';
      }else{
        $('#rejectionReason').value='';
      }
      outcomeForm.hidden=false;
      (st==='Rejected' ? $('#rejectionReason') : $('#resolutionNote')).focus();
      return;
    }
    const selectedId=S.selected;
    const previous={...db.get(selectedId),history:db.get(selectedId).history.slice()};
    const author=ROLES[S.role]?.label || S.role || 'Staff';
    const entry={status:st,note,at:new Date().toISOString()};
    if(note){
      entry.public=$('#notePublic').checked;
      entry.author=author;
    }
    db.update(selectedId, i => { i.status = st; i.history.push(entry); });
    const updated=db.get(selectedId);
    const result=await pushIssueUpdate(selectedId,{status:updated.status,history:updated.history});
    if(!result.ok){
      restoreIssue(previous);
      render();
      toast(issueUpdateError(result.error));
      return;
    }
    render(); toast('Status saved to Supabase: ' + st);
  });
  const pt = $('#pubToggle');
  if (pt) pt.onchange = async () => {
    const previous={...db.get(S.selected),history:db.get(S.selected).history.slice()};
    db.update(S.selected, i => i.public = pt.checked);
    const result=await pushIssueUpdate(S.selected,{public:pt.checked});
    if(!result.ok){
      restoreIssue(previous);
      render();
      toast(issueUpdateError(result.error));
      return;
    }
    toast(pt.checked ? 'Shown on public board' : 'Hidden from public board');
  };
  const del = $('#del');
  if (del) del.onclick = async () => {
    if (!can.manage()) return;
    if (!confirm('Delete this issue for good?')) return;

    const issue = db.get(S.selected);
    if(!issue){
      toast('Issue not found.');
      return;
    }

    del.disabled = true;
    del.textContent = 'Deleting…';

    try{
      // Delete the database row first. Never remove the only photo if the row deletion fails.
      if(SUPABASE_ENABLED){
        const {data:deletedRows,error:dbError}=await sb
          .from('issues')
          .delete()
          .eq('issue_id',issue.id)
          .select('issue_id');
        if(dbError) throw dbError;
        if(!deletedRows || deletedRows.length === 0) {
          throw new Error('The database did not confirm deletion. Check permissions and try again.');
        }
      }

      // Photo cleanup happens only after the row is confirmed deleted. If it fails,
      // the report is still correctly deleted; the orphaned file can be cleaned up later.
      let photoCleanupFailed = false;
      if(SUPABASE_ENABLED && issue.photo_url){
        const path=storagePathFromPhotoUrl(issue.photo_url);
        if(path){
          const {error:storageError}=await sb.storage.from('issue-photos').remove([path]);
          if(storageError) { photoCleanupFailed = true; console.warn('Report deleted but photo cleanup failed:', storageError); }
        }
      }

      db.remove(issue.id);
      S.selected=null;
      go('dash');
      toast(photoCleanupFailed ? 'Issue deleted; photo cleanup needs admin attention.' : 'Issue deleted');
    }catch(e){
      console.error('Delete failed:',e);
      del.disabled = false;
      del.textContent = 'Delete issue';
      toast('Delete failed: ' + (e?.message || 'Check Supabase policies.'));
    }
  };
}

function bindPublic(){
  $('#pq').oninput = e => { S.pq = e.target.value; refreshPublic(); };
  $('#pf').onchange = e => { S.pf = e.target.value; refreshPublic(); };
  $('#pubBody').addEventListener('keydown', e=>{
    if((e.key==='Enter' || e.key===' ') && e.target.matches('img.pub-photo[data-photo-issue]')){
      e.preventDefault();
      e.target.click();
    }
  });
  $('#pubBody').addEventListener('click', async e => {
    const menuButton = e.target.closest('[data-action-menu]');
    if(menuButton){
      const menu=menuButton.closest('.flag-menu');
      const options=menu.querySelector('.flag-options');
      const open=options.classList.toggle('is-open');
      menuButton.setAttribute('aria-expanded',String(open));
      return;
    }
    const photo=e.target.closest('img.pub-photo[data-photo-issue]');
    if(photo){
      openImagePreview(photo);
      return;
    }
    const voteButton = e.target.closest('[data-vote]');
    if (voteButton) {
      const id = voteButton.dataset.vote;
      if (!feedbackReady()) { toast('Shared feedback is not ready. Please try again.'); return; }
      const withdrawing = hasVoted(id);
      voteButton.disabled = true;
      try {
        const result = withdrawing
          ? await sb.from('cit_report_votes').delete().eq('issue_id',id).eq('user_id',FEEDBACK.userId)
          : await sb.from('cit_report_votes').insert({issue_id:id,user_id:FEEDBACK.userId});
        if (result.error) throw result.error;
        await refreshFeedback();
        toast(withdrawing ? 'Your support has been withdrawn.' : 'Thanks for supporting this report.');
      } catch(error) {
        console.error('Could not update report support:', error);
        toast('Could not update support: ' + error.message);
        await refreshFeedback();
      }
      return;
    }
    const flagButton = e.target.closest('[data-flag]');
    if (flagButton) {
      const target = flagButton.dataset.flag, id = flagButton.dataset.id;
      const reason = prompt(target === 'photo' ? 'Why should this photo be reviewed? (optional)' : 'Why should this report be reviewed? (optional)', '');
      if (reason === null) return;
      try {
        await addContentFlag(id, target, reason.trim());
      } catch(error) {
        console.error('Could not submit content flag:', error);
        toast('Could not submit flag: ' + error.message);
      }
    }
  });
  refreshPublic();
  refreshFeedback();
}

async function reloadRoleManagement(){
  ROLE_MANAGER.loaded=false;
  STAFF_DIRECTORY.loaded=false;
  await loadSignedInRole();
  await Promise.all([loadManageRoles(),loadStaffDirectory()]);
  if(S.view==='manage') render();
}

function bindManage(){
  document.querySelectorAll('[data-go-review]').forEach(button => button.onclick = () => go('review'));
  if(S.view==='manage' && can.manage() && SUPABASE_ENABLED){
    if(!ROLE_MANAGER.loaded && !ROLE_MANAGER.loading){
      loadManageRoles().then(()=>{ if(S.view==='manage') render(); });
    }
    if(!STAFF_DIRECTORY.loaded && !STAFF_DIRECTORY.loading){
      loadStaffDirectory().then(()=>{ if(S.view==='manage') render(); });
    }
    if(!STAFF_AUDIT.loaded && !STAFF_AUDIT.loading){
      loadStaffAuditLog().then(()=>{ if(S.view==='manage') render(); });
    }
  }
  const refreshAuditButton=$('#refreshStaffAudit');
  if(refreshAuditButton) refreshAuditButton.onclick=async()=>{
    STAFF_AUDIT.loaded=false;
    const request=loadStaffAuditLog();
    render();
    await request;
    if(S.view==='manage') render();
  };
  const staffSearch=$('#staffUserSearch');
  if(staffSearch) staffSearch.oninput=()=>{
    const query=staffSearch.value.trim().toLowerCase();
    document.querySelectorAll('[data-staff-user]').forEach(row=>{
      row.hidden=!row.dataset.search.includes(query);
    });
  };
  const refreshDirectoryButton=$('#refreshStaffDirectory');
  if(refreshDirectoryButton) refreshDirectoryButton.onclick=async()=>{
    STAFF_DIRECTORY.loaded=false;
    const request=loadStaffDirectory();
    render();
    await request;
    if(S.view==='manage') render();
  };
  document.querySelectorAll('[data-save-user-access]').forEach(button=>button.onclick=async()=>{
    if(!can.manage() || !SUPABASE_ENABLED) return;
    const row=button.closest('[data-staff-user]');
    const staffUser=STAFF_DIRECTORY.users.find(item=>item.userId===row?.dataset.staffUser);
    const select=row?.querySelector('[data-user-role]');
    if(!staffUser || !select){ toast('Account not found. Reload Manage and try again.'); return; }
    const roleId=select.value;
    const role=ROLE_MANAGER.roles.find(item=>item.id===roleId);
    if(roleId && !role){ toast('Select a valid role.'); return; }
    if(staffUser.userId===S_AUTH.userId && (!role || !role.permissions.includes('manage'))){
      toast('You cannot remove your own management access.');
      select.value=staffUser.roleId;
      return;
    }
    if(roleId===staffUser.roleId){ toast('No access change to save.'); return; }
    button.disabled=true;
    button.textContent='Saving…';
    try{
      const {data:{user:admin},error:adminError}=await sb.auth.getUser();
      if(adminError) throw adminError;
      if(!admin) throw new Error('A signed-in manager is required.');
      const {data:existingRows,error:lookupError}=await sb.from('cit_user_roles')
        .select('user_id,role_id').eq('user_id',staffUser.userId);
      if(lookupError) throw lookupError;
      if(existingRows.length>1) throw new Error('This account has multiple role rows. Resolve duplicates in cit_user_roles first.');
      if(role){
        const values={role_id:role.id,assigned_by:admin.id,assigned_at:new Date().toISOString()};
        if(existingRows.length){
          const {data,error}=await sb.from('cit_user_roles').update(values)
            .eq('user_id',staffUser.userId).select('user_id').maybeSingle();
          if(error) throw error;
          if(!data) throw new Error('Role assignment was not updated. Check the manage permission and Supabase policies.');
        }else{
          const {error}=await sb.from('cit_user_roles').insert({user_id:staffUser.userId,...values});
          if(error) throw error;
        }
      }else if(existingRows.length){
        const {error}=await sb.from('cit_user_roles').delete().eq('user_id',staffUser.userId);
        if(error) throw error;
      }
      if(staffUser.userId===S_AUTH.userId) await loadSignedInRole();
      await loadStaffDirectory();
      if(S.view==='manage') render();
      toast(role ? `Access assigned to ${staffUser.email}.` : `Access removed from ${staffUser.email}.`);
    }catch(error){
      console.error('Could not update staff access:',error);
      await loadStaffDirectory();
      if(S.view==='manage') render();
      toast('Could not update staff access: ' + error.message);
    }
  });
  document.querySelectorAll('[data-save-role]').forEach(button => button.onclick = async () => {
    if(!can.manage() || !SUPABASE_ENABLED) return;
    const role=ROLE_MANAGER.roles.find(item=>item.id===button.dataset.saveRole);
    const row=button.closest('.role-row');
    if(!role || !row){ toast('Role not found. Reload Manage and try again.'); return; }
    const name=row.querySelector('[data-role-name]').value.trim();
    if(!name){ toast('Role display name cannot be empty.'); return; }
    const knownPermissions=new Set(ROLE_PERMISSIONS.map(([key])=>key));
    const selected=[...row.querySelectorAll('[data-role-permission]:checked')].map(input=>input.dataset.rolePermission);
    const preserved=role.permissions.filter(permission=>!knownPermissions.has(permission));
    const permissions=[...new Set([...selected,...preserved])];
    const added=permissions.filter(permission=>!role.permissions.includes(permission));
    const removed=role.permissions.filter(permission=>!permissions.includes(permission));
    button.disabled=true;
    button.textContent='Saving…';
    try{
      if(name!==role.label){
        const {data,error}=await sb.from('cit_roles')
          .update({display_name:name,updated_at:new Date().toISOString()})
          .eq('id',role.id).select('id').maybeSingle();
        if(error) throw error;
        if(!data) throw new Error('Role name was not updated. Check the manage permission and Supabase policies.');
      }
      if(removed.length){
        const {error}=await sb.from('cit_role_permissions').delete()
          .eq('role_id',role.id).in('permission_key',removed);
        if(error) throw error;
      }
      if(added.length){
        const {error}=await sb.from('cit_role_permissions').insert(
          added.map(permission_key=>({role_id:role.id,permission_key}))
        );
        if(error) throw error;
      }
      await reloadRoleManagement();
      toast('Role and permissions saved.');
    }catch(error){
      console.error('Could not save role:',error);
      await reloadRoleManagement();
      toast('Could not save role changes: ' + error.message);
    }
  });
  document.querySelectorAll('[data-delete-role]').forEach(button => button.onclick = async () => {
    if(!can.manage() || !SUPABASE_ENABLED || button.disabled) return;
    const role=ROLE_MANAGER.roles.find(item=>item.id===button.dataset.deleteRole);
    if(!role){ toast('Role not found. Reload Manage and try again.'); return; }
    if(!confirm(`Delete the "${role.label}" role? This cannot be undone.`)) return;
    button.disabled=true;
    button.textContent='Deleting…';
    try{
      const {count,error:assignmentError}=await sb.from('cit_user_roles')
        .select('user_id',{count:'exact',head:true})
        .eq('role_id',role.id);
      if(assignmentError) throw assignmentError;
      if(count===null) throw new Error('Could not verify whether users are assigned to this role.');
      if(count>0) throw new Error(`This role is assigned to ${count} account(s). Reassign those users before deleting it.`);
      const {data,error}=await sb.from('cit_roles')
        .delete().eq('id',role.id).select('id').maybeSingle();
      if(error) throw error;
      if(!data) throw new Error('Role was not deleted. Check the manage permission and Supabase policies.');
      await reloadRoleManagement();
      toast('Role deleted.');
    }catch(error){
      console.error('Could not delete role:',error);
      await reloadRoleManagement();
      toast('Could not delete role: ' + error.message);
    }
  });
  const createRoleButton=$('#createRole');
  if(createRoleButton) createRoleButton.onclick=async()=>{
    if(!can.manage() || !SUPABASE_ENABLED) return;
    const name=$('#new-role-name').value.trim();
    if(!name){ toast('Role display name cannot be empty.'); return; }
    const existing=ROLE_MANAGER.roles.map(role=>({id:role.key}));
    const roleKey=slug(name,existing);
    const permissions=[...document.querySelectorAll('[data-new-role-permission]:checked')]
      .map(input=>input.dataset.newRolePermission);
    createRoleButton.disabled=true;
    createRoleButton.textContent='Creating…';
    let createdRole=false;
    try{
      const {data,error}=await sb.from('cit_roles')
        .insert({role_key:roleKey,display_name:name,is_system:false})
        .select('id').single();
      if(error) throw error;
      if(!data?.id) throw new Error('Supabase did not return the new role ID.');
      createdRole=true;
      if(permissions.length){
        const {error:permissionError}=await sb.from('cit_role_permissions').insert(
          permissions.map(permission_key=>({role_id:data.id,permission_key}))
        );
        if(permissionError) throw permissionError;
      }
      await reloadRoleManagement();
      toast('Role created.');
    }catch(error){
      console.error('Could not create role:',error);
      await reloadRoleManagement();
      toast(createdRole
        ? 'Role was created, but its permissions could not be saved: ' + error.message
        : 'Could not create role: ' + error.message);
    }
  };
  document.querySelectorAll('[data-review]').forEach(button => button.onclick = async () => {
    if (!can.review()) return;
    const flag = FEEDBACK.flags.find(f => f.id === button.dataset.flagId);
    if (!flag) { toast('Flag was not found.'); render(); return; }
    try {
      const {data:{user}, error:userError} = await sb.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('A signed-in reviewer is required.');
      const action = button.dataset.review;
      let status = action === 'dismiss' ? 'dismissed' : 'resolved';
      if (action === 'hide' && flag.target === 'report') {
        const {data:hidden,error:hideError} = await sb.rpc('cit_set_issue_public',{
          p_issue_id:flag.issueId,
          p_public:false
        });
        if (hideError) throw hideError;
        if (hidden !== true) throw new Error('The report could not be hidden. Confirm ISSUE_STATUS_SETUP.sql is installed and this account has the manage permission.');
        db.update(flag.issueId, item=>{ item.public = false; });
        status = 'hidden';
      }
      const {data,error} = await sb.from('cit_content_flags').update({
        status, reviewed_by:user.id, reviewed_at:new Date().toISOString()
      }).eq('id',flag.id).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('The moderation flag could not be updated. Check reviewer permissions.');
      await Promise.all([syncFromSupabase(), refreshFeedback()]);
      render();
      toast('Moderation decision saved to Supabase.');
    } catch(error) {
      console.error('Could not save moderation decision:', error);
      toast('Could not save moderation decision: ' + error.message);
    }
  });
  document.querySelectorAll('.catalog-order-controls [data-move]').forEach(button => {
    button.onclick=async()=>{
      const row=button.closest('.edit-row[data-kind]');
      if(!row || !can.manage()) return;
      const kind=row.dataset.kind;
      const list=db.list(kind);
      const index=list.findIndex(item=>item.id===row.dataset.id);
      const target=index+(button.dataset.move==='up' ? -1 : 1);
      if(index<0 || target<0 || target>=list.length) return;
      const hasUnsavedNames=Boolean($('#new-'+kind)?.value.trim())
        || [...document.querySelectorAll(`.edit-row[data-kind="${kind}"]`)].some(itemRow=>{
          const item=list.find(entry=>entry.id===itemRow.dataset.id);
          return !item || itemRow.querySelector('input').value.trim()!==item.name;
        });
      if(hasUnsavedNames){
        toast('Save name changes and add new items before changing the order.');
        return;
      }
      const next=list.slice();
      [next[index],next[target]]=[next[target],next[index]];
      const controls=[...document.querySelectorAll('.catalog-order-controls [data-move]')];
      const previousDisabled=controls.map(control=>control.disabled);
      controls.forEach(control=>{ control.disabled=true; });
      try{
        await saveCatalogOrder(kind,next);
        db.saveList(kind,next);
        render();
        toast(SUPABASE_ENABLED ? 'Order saved for everyone.' : 'Order saved on this device.');
      }catch(error){
        console.error('Could not save shared location/category order:',error);
        toast('Could not save order: ' + error.message);
      }finally{
        controls.forEach((control,index)=>{ control.disabled=previousDisabled[index]; });
      }
    };
  });
  document.querySelectorAll('.edit-row[data-kind]').forEach(row => {
    const kind = row.dataset.kind, id = row.dataset.id;
    row.querySelector('[data-act=del]').onclick = async () => {
      const n = db.issues().filter(i => i[FIELD[kind]] === id).length;
      if (n) { toast('Used by ' + n + ' issue(s). Rename it instead.'); return; }
      const list = db.list(kind);
      if (list.length <= 1) { toast('Keep at least one.'); return; }
      if (!confirm('Delete this item?')) return;
      try{
        await deleteCatalogItem(kind,id);
        db.saveList(kind,list.filter(x=>x.id!==id));
        render();
        toast(`${kind==='locs'?'Location':'Category'} deleted for everyone.`);
      }catch(error){
        console.error('Could not delete shared location/category:',error);
        toast('Could not delete item: ' + error.message);
      }
    };
  });
  document.querySelectorAll('[data-save-all]').forEach(button => {
    button.onclick = async () => {
      const kind = button.dataset.saveAll;
      const list = db.list(kind).map(item=>({...item}));
      const originalNames=new Map(list.map(item=>[item.id,item.name]));
      for (const row of document.querySelectorAll(`.edit-row[data-kind="${kind}"]`)) {
        const name = row.querySelector('input').value.trim();
        if (!name) { toast('Name cannot be empty'); return; }
        const item = list.find(x => x.id === row.dataset.id);
        if (!item) { toast('Could not find an item to save. Reload Manage and try again.'); return; }
        item.name = name;
      }
      const names=new Set();
      for(const item of list){
        const key=item.name.toLowerCase();
        if(names.has(key)){ toast('Location/category names must be unique.'); return; }
        names.add(key);
      }
      const changedItems=list
        .map((item,index)=>{
          const previousName=originalNames.get(item.id);
          if(previousName!==item.name){
            item.aliases=[...new Set([...(item.aliases||[]),previousName])];
          }
          return {...item,sortOrder:index};
        })
        .filter(item=>originalNames.get(item.id)!==item.name);
      if(!changedItems.length){ toast('No changes to save.'); return; }
      try{
        await saveCatalogItems(kind,changedItems);
        db.saveList(kind,list);
        render();
        toast(`${kind==='locs'?'Locations':'Categories'} saved for everyone.`);
      }catch(error){
        console.error('Could not save shared locations/categories:',error);
        toast('Could not save changes: ' + error.message);
      }
    };
  });
  document.querySelectorAll('[data-add]').forEach(b => b.onclick = async () => {
    const kind = b.dataset.add, name = $('#new-' + kind).value.trim();
    if (!name) { toast('Type a name first'); return; }
    const list = db.list(kind);
    if(list.some(item=>item.name.toLowerCase()===name.toLowerCase())){
      toast('That location/category already exists.');
      return;
    }
    const item={id:slug(name,list),name,aliases:[],sortOrder:list.length};
    try{
      await saveCatalogItems(kind,[item]);
      const next=[...list,{id:item.id,name:item.name,aliases:item.aliases}];
      db.saveList(kind,next);
      render();
      toast(`${kind==='locs'?'Location':'Category'} added for everyone.`);
    }catch(error){
      console.error('Could not add shared location/category:',error);
      toast('Could not add item: ' + error.message);
    }
  });
}

function bindQrs(){
  const draw = () => {
    const base = ($('#base').value.trim() || here).replace(/[?#].*$/, '');
    document.querySelectorAll('.qr').forEach(el => {
      const url = base + el.dataset.path;
      el.innerHTML = '';
      try { new QRCode(el, { text: url, width: 160, height: 160, correctLevel: QRCode.CorrectLevel.M }); }
      catch(e){ el.textContent = 'QR library did not load'; }
      el.parentElement.querySelector('.u').textContent = url;
    });
  };
  draw();
  $('#applyBase').onclick = () => { db.saveBase($('#base').value.trim() || here); render(); toast('QR codes updated'); };
  $('#print').onclick = () => window.print();
  document.querySelectorAll('[data-save]').forEach(b => b.onclick = () => {
    const box = b.parentElement, img = box.querySelector('img'), cv = box.querySelector('canvas');
    const data = (img && img.src.startsWith('data:')) ? img.src : (cv ? cv.toDataURL('image/png') : null);
    if (!data) { toast('Press and hold the code to save it'); return; }
    const a = document.createElement('a'); a.href = data;
    a.download = box.querySelector('b').textContent.replace(/[^a-z0-9]+/gi,'-').toLowerCase() + '-qr.png';
    document.body.appendChild(a); a.click(); a.remove();
  });
}

/* ============================================================
   RENDER
   ============================================================ */
function render(){
  if (S.view === 'manage' && !can.manage()) S.view = S.role ? (can.dashboard() ? 'dash' : 'report') : 'login';
  if (S.view === 'review' && !can.review()) S.view = S.role ? (can.dashboard() ? 'dash' : 'report') : 'login';
  if (S.view === 'qrs' && !can.qrs()) S.view = S.role ? (can.dashboard() ? 'dash' : 'report') : 'login';
  if (S.view === 'dash' && (!S.role || !can.dashboard())) S.view = 'login';
  if (S.view === 'account' && (!S.role || !can.account())) S.view = 'login';
  if (S.view === 'detail' && (!S.role || !can.dashboard())) S.view = 'login';
  if (S.view === 'notifications' && !S.role) S.view = 'login';
  if (S.view === 'pending' && !S_AUTH.pending) S.view = S.role ? 'dash' : 'login';
  if (S.view === 'login' && S_AUTH.pending) S.view = 'pending';
  const views = { report: viewReport, done: viewDone, login: viewLogin, dash: viewDash, detail: viewDetail,
                pending: viewPendingAccess, public: viewPublic, notifications: viewNotifications, manage: viewManage, review: viewContentReview, qrs: viewQrs, account: viewAccount };
  const app=$('#app');
  const template=document.createElement('template');
  template.innerHTML=views[S.view]();
  preserveIssuePhotos(app,template.content);
  app.replaceChildren(template.content);
  renderNav();
  if (S.view === 'report') bindReport();
  if (S.view === 'done') { $('#again').onclick = () => go('report'); $('#toPub').onclick = () => go('public'); }
  if (S.view === 'login') bindLogin();
  if (S.view === 'pending') bindPendingAccess();
  if (S.view === 'dash') bindDash();
  if (S.view === 'notifications') bindNotifications();
  if (S.view === 'detail') bindDetail();
  if (S.view === 'public') bindPublic();
  if (S.view === 'manage') bindManage();
  if (S.view === 'review') bindManage();
  if (S.view === 'qrs') bindQrs();
  if (S.view === 'account') bindAccount();
  updateMobileOnlineUi();
}
// Restore the authenticated Supabase user and load their database-assigned role.
S.role = null;
restoreTheme();
if(window.CampusCareMobile?.isNative){
  window.CampusCareMobile.onAuthCallback(async url=>{
    try{
      if(!sb) throw new Error('Supabase is not configured in the mobile app.');
      const callbackUrl=new URL(url);
      const authError=callbackUrl.searchParams.get('error_description') || callbackUrl.searchParams.get('error');
      if(authError) throw new Error(authError);
      const code=callbackUrl.searchParams.get('code');
      if(!code) throw new Error('Google sign-in callback did not include an authorization code.');
      const {error}=await sb.auth.exchangeCodeForSession(code);
      if(error) throw error;
      window.CampusCareMobile.closeOAuth().catch(error=>console.warn('Could not close the sign-in browser:',error));
    }catch(error){
      console.error('Could not complete the mobile Google sign-in:',error);
      S.loginError='Could not complete Google sign-in: ' + error.message;
      if(S.view==='login') render();
      toast(S.loginError);
    }
  });
  window.CampusCareMobile.onPushOpen(()=>{
    if(S.role) go('notifications');
    else S.mobilePushPending=true;
  });
  window.addEventListener('campuscare:push-token',event=>{
    pendingNativePushToken=event.detail;
    persistNativePushToken(event.detail).catch(error=>{
      console.error('Could not save the mobile push token:',error);
      toast('Could not register this device for staff notifications: ' + error.message);
    });
  });
  window.addEventListener('campuscare:push-received',()=>loadStaffNotifications());
  window.addEventListener('campuscare:push-error',event=>{
    console.error('Native push registration failed:',event.detail);
    if(S.view==='notifications') toast('Mobile push registration failed. Check Firebase setup.');
  });
}
if (sb) {
  sb.auth.onAuthStateChange(() => {
    setTimeout(async()=>{
      const previousRole=S.role;
      const previousEmail=S_AUTH.email;
      const previousUserId=S_AUTH.userId;
      const previousProvider=S_AUTH.provider;
      const previousPending=S_AUTH.pending;
      const previousPermissions=JSON.stringify(ROLES[S.role]?.permissions || []);
      await loadSignedInRole();
      await activateNativeStaffFeatures();
      await loadStaffNotifications();
      await ensureFeedbackSession();
      await refreshFeedback();
      const permissions=JSON.stringify(ROLES[S.role]?.permissions || []);
      if(S.role && ['login','pending'].includes(S.view)) S.view='dash';
      else if(S_AUTH.pending && ['report','login'].includes(S.view)) S.view='pending';
      else if(!S_AUTH.email && S.view==='pending') S.view='login';
      openPendingMobileNotifications();
      if(S.role!==previousRole || S_AUTH.email!==previousEmail || S_AUTH.userId!==previousUserId ||
         S_AUTH.provider!==previousProvider || S_AUTH.pending!==previousPending || permissions!==previousPermissions){
        if(S.view==='report') renderNav();
        else render();
      }
    },0);
  });
  (async()=>{
    await ensureFeedbackSession();
    await loadSignedInRole();
    await activateNativeStaffFeatures();
    await loadStaffNotifications();
    await refreshFeedback();
    if(S.role && ['login','pending'].includes(S.view)) S.view='dash';
    else if(S_AUTH.pending && S.view==='report') S.view='pending';
    openPendingMobileNotifications();
    render();
  })();
}
// Keep the requested page (for example a QR-linked report form) even if a role is remembered.
if (SUPABASE_ENABLED) {
  setInterval(refreshFeedback, 30000);
  setInterval(loadStaffNotifications, 15000);
}
window.addEventListener('storage', () => { if(S.view==='public') refreshPublic(); });
render();
if (SUPABASE_ENABLED) {
  setTimeout(syncFromSupabase, 100);
  setInterval(syncFromSupabase, 10000); // polls shared data; render only when data changes
  // Signed photo URLs expire; refresh them before the one-hour expiry window.
  setInterval(refreshSignedPhotoUrls, 45 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refreshSignedPhotoUrls();
      loadStaffNotifications();
    }
  });
}
