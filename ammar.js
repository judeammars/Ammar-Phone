(function ammarPhone(API,KEY) {
  "use strict";
  const titles={notes:"Notes",messages:"Messages",photos:"Photos",music:"Music",calendar:"Calendar",clock:"Clock",phone:"Phone",about:"Contacts",safari:"Safari",instagram:"Instagram",mail:"Mail",letterboxd:"Letterboxd",settings:"Settings"};
  let publicRows=[],allRows=[],session=null,admin=false,editing=null,adminApp="notes",busy=false,notice="",loaded=false,loadError="";
  const origRender=render, origBack=back;
  const safeUrl=v=>{try{const u=new URL(v);return u.protocol==="https:"?u.href:""}catch{return ""}};
  const E=esc;
  const status=()=>notice?'<p role="status" class="ammar-status">'+E(notice)+'</p>':"";
  const button=(action,label,extra="")=>'<button type="button" class="ammar-btn" data-ammar="'+E(action)+'" '+extra+'>'+E(label)+'</button>';
  const row=(title,sub,attr="")=>'<button type="button" class="ios-row" '+attr+'><span class="row-main"><strong>'+E(title)+'</strong><span class="row-sub">'+E(sub)+'</span></span><span class="end">›</span></button>';

  // Tab-scoped persistence survives reload without storing the owner's password.
  const SESSION_KEY="ammar-phone-owner-session-v1";
  let refreshTask=null;
  function normalizeSession(value){
    if(typeof value?.access_token!=="string"||typeof value?.refresh_token!=="string"||!value.access_token||!value.refresh_token)throw Error("Invalid session.");
    let expires=Number(value.expires_at);
    if(!Number.isFinite(expires)||expires<=0){
      try{const p=value.access_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");expires=Number(JSON.parse(atob(p)).exp)}catch{}
    }
    if(!Number.isFinite(expires)||expires<=0)expires=Math.floor(Date.now()/1000)+Math.max(1,Number(value.expires_in)||3600);
    return {access_token:value.access_token,refresh_token:value.refresh_token,expires_at:expires};
  }
  function rememberSession(){try{if(session)sessionStorage.setItem(SESSION_KEY,JSON.stringify(session));else sessionStorage.removeItem(SESSION_KEY)}catch{}}
  function forgetSession(){try{sessionStorage.removeItem(SESSION_KEY)}catch{}}
  function readRemembered(){try{const v=sessionStorage.getItem(SESSION_KEY);return v?normalizeSession(JSON.parse(v)):null}catch{forgetSession();return null}}
  function clearOwnerSession(message){
    session=null;admin=false;allRows=[];editing=null;forgetSession();media.clearOwner();work.reset();
    if(state.view==="ammar-admin"||state.view==="ammar-edit")state.view="ammar-login";
    notice=message||"Please sign in again.";render();
  }
  async function ensureFreshSession(force=false){
    if(refreshTask)return refreshTask;
    if(!session)throw Error("Sign in first.");
    if(!force&&session.expires_at*1000>Date.now()+60000)return session;
    const previous=session;
    refreshTask=(async()=>{
      try{
        const fresh=await req("/auth/v1/token?grant_type=refresh_token",{method:"POST",token:null,body:{refresh_token:previous.refresh_token}});
        if(session!==previous)throw Error("Session changed.");
        session=normalizeSession(fresh);rememberSession();return session;
      }catch(err){
        if(session===previous&&[400,401,403].includes(err.status))clearOwnerSession("Session expired. Please sign in again.");
        throw err;
      }finally{refreshTask=null}
    })();
    return refreshTask;
  }
  async function verifyOwner(){
    await req("/auth/v1/user");
    const allowed=await req("/rest/v1/ammar_phone_admins?select=user_id");
    if(!Array.isArray(allowed)||!allowed.length){const err=Error("This account does not have Ammar Phone access.");err.status=403;throw err}
  }
  async function restoreOwner(){
    const saved=readRemembered();if(!saved)return false;
    busy=true;session=saved;
    try{
      await ensureFreshSession();await verifyOwner();admin=true;rememberSession();await loadAdmin();
      notice="Session restored.";if(work.active())goHome();work.show();render();return true;
    }catch(err){
      const invalid=[400,401,403].includes(err.status);
      if(invalid)forgetSession();
      session=null;admin=false;allRows=[];media.clearOwner();work.reset();notice=invalid?"Session expired. Please sign in again.":"Could not restore session. Refresh to retry.";return false;
    }finally{busy=false}
  }
  async function req(path,{method="GET",body,token,prefer,signal}={}){
    if(token===undefined){token=session?(await ensureFreshSession()).access_token:null;}
    const headers={apikey:KEY,"Content-Type":"application/json"};
    if(token)headers.Authorization="Bearer "+token;
    if(prefer)headers.Prefer=prefer;
    const res=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",signal});
    const raw=await res.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=null}
    if(!res.ok){const error=Error(data?.message||data?.msg||data?.error_description||data?.error||("Request failed ("+res.status+")"));error.status=res.status;throw error;}
    return data;
  }
  const base="/rest/v1/ammar_phone_entries";


  const PIN_ID="fcba96e5-a16f-4b37-9341-e4ce27360188";
  function applySavedPin(){
    const record=publicRows.find(r=>r.id===PIN_ID&&r.app==="settings");
    const pin=String(record?.body||"1314");
    const next=/^\d{4}$/.test(pin)?pin:"1314";
    if(PHONE_PIN!==next){PHONE_PIN=next;clearPasscode()}
  }
  function pinForm(){
    return '<div class="aw-section-head"><h2>Lock Screen PIN</h2></div><form id="aw-pin" class="ammar-form aw-form"><p class="aw-muted">Choose a new four-digit passcode for the simulated phone. Your admin login stays unchanged.</p><label>New PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" autocomplete="off" required placeholder="••••"></label><label>Confirm PIN<input name="confirm_pin" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" autocomplete="off" required placeholder="••••"></label><label class="ammar-check"><input type="checkbox" data-aw-show-pin> Show PIN</label><small class="aw-muted">This PIN is a public simulation setting, not a security password. Do not reuse a real device or account PIN.</small><button type="submit" class="aw-primary">Save PIN</button><button type="button" class="aw-button" data-aw="test-pin">Test Lock Screen</button><p class="aw-muted" role="status" id="aw-pin-status"></p></form>';
  }
  const APPEARANCE_ID="5b50df62-66d1-4a6d-94f4-07e94dc8ae21";
  const WALL_CACHE_KEY="ammar-wallpaper-cache-v1",NEUTRAL_WALL="linear-gradient(155deg,#232a38,#101319)";
  const wallpaperReady=new Map();
  let wallpaperCache={config:null,images:{}},wallpaperRefresh=null;
  try{const c=JSON.parse(localStorage.getItem(WALL_CACHE_KEY)||"null");if(c&&c.config&&c.images)wallpaperCache=c}catch{}
  let appearance={theme:"dark",lock:"",home:"",lockDateMode:"auto",lockDate:""},appearancePreview=null,localTheme=null;
  function normalizeAppearance(v){v=v||{};return {theme:v.theme==="light"?"light":"dark",lock:safeUrl(v.lock),home:safeUrl(v.home),lockDateMode:v.lockDateMode==="custom"&&validLockDate(v.lockDate)?"custom":"auto",lockDate:validLockDate(v.lockDate)?v.lockDate:""}}
  appearance=normalizeAppearance(window.__ammarWallpaper?.config||wallpaperCache.config);
  const serverWallpaper=window.__ammarWallpaper;
  if(serverWallpaper){
    const nextImages={};
    for(const slot of ["lock","home"]){
      const source=appearance[slot],url=serverWallpaper.assets?.[source];
      if(url){wallpaperReady.set(source,url)}
      const previous=wallpaperCache.images?.[slot];
      if(source&&previous?.url===source)nextImages[slot]=previous;
      if(typeof url==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url)&&url.length<1500000)nextImages[slot]={url:source,data:url};
    }
    wallpaperCache={config:appearance,images:nextImages};persistWallpaperCache();
  }
  function cachedWallpaper(slot,source){
    const image=wallpaperCache.images?.[slot];
    return source&&image?.url===source&&typeof image.data==="string"&&image.data.length<1500000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image.data)?image.data:"";
  }
  function persistWallpaperCache(){try{localStorage.setItem(WALL_CACHE_KEY,JSON.stringify(wallpaperCache))}catch{}}
  function setPublishedAppearance(row){
    let v={};try{v=JSON.parse(row?.body||"{}")||{}}catch{}
    const next=normalizeAppearance(v),images={};
    for(const slot of ["lock","home"]){const data=cachedWallpaper(slot,next[slot]);if(data)images[slot]={url:next[slot],data}}
    for(const source of wallpaperReady.keys())if(source!==next.lock&&source!==next.home)wallpaperReady.delete(source);
    appearance=next;wallpaperCache={config:next,images};persistWallpaperCache();applyAppearance();
  }
  async function decodeWallpaper(url){
    const img=new Image();
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{img.onload=img.onerror=null;reject(Error("Wallpaper load timed out"))},7000);img.onload=()=>{clearTimeout(timer);resolve()};img.onerror=()=>{clearTimeout(timer);reject(Error("Wallpaper unavailable"))};img.src=url});
    return img;
  }
  function cacheDecodedWallpaper(source,img){
    try{
      const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)return;
      const scale=Math.min(1,1280/Math.max(w,h)),canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL("image/jpeg",.82);if(data.length>=1500000||!data.startsWith("data:image/jpeg;base64,"))return;
      for(const slot of ["lock","home"])if(appearance[slot]===source)wallpaperCache.images[slot]={url:source,data};
      persistWallpaperCache();
    }catch{} // Cross-origin external images and full storage still work online.
  }
  async function preloadPublishedWallpapers(row){
    const snapshot=appearance;
    if(row&&[snapshot.lock,snapshot.home].some(source=>source&&!wallpaperReady.has(source)))await media.hydrate([row],false,true);
    await Promise.all([...new Set([snapshot.lock,snapshot.home].filter(Boolean))].map(async source=>{
      if(wallpaperReady.has(source))return;
      const url=mediaUrl(source);if(!url)return;
      for(let attempt=0;attempt<2;attempt++){
        try{const image=await decodeWallpaper(url);if(appearance.lock!==source&&appearance.home!==source)return;wallpaperReady.set(source,url);cacheDecodedWallpaper(source,image);applyAppearance();return}
        catch{if(attempt===0)await new Promise(r=>setTimeout(r,450))}
      }
    }));
  }
  async function refreshPublishedWallpaper(){
    if(wallpaperRefresh)return wallpaperRefresh;
    wallpaperRefresh=(async()=>{
      for(let attempt=0;attempt<2;attempt++){
        try{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);let rows;
          try{rows=await req(base+"?select=id,app,body&published=eq.true&id=eq."+APPEARANCE_ID,{token:null,signal:controller.signal})}finally{clearTimeout(timer)}
          if(!Array.isArray(rows))throw Error("Appearance unavailable");
          const row=rows[0];setPublishedAppearance(row);await preloadPublishedWallpapers(row);return true;
        }catch{if(attempt===0)await new Promise(r=>setTimeout(r,500))}
      }
      return false;
    })().finally(()=>{wallpaperRefresh=null});
    return wallpaperRefresh;
  }
  function validLockDate(value){
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.slice(0,4)==="0000")return false;
    const d=new Date(value+"T12:00:00Z");
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
  }
  function jakartaDate(){
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const get=t=>parts.find(p=>p.type===t)?.value;
    return get("year")+"-"+get("month")+"-"+get("day");
  }
  function formatLockDate(a){
    const fixed=a.lockDateMode==="custom"&&validLockDate(a.lockDate);
    return new Intl.DateTimeFormat("en-US",{weekday:"long",day:"numeric",month:"long",timeZone:fixed?"UTC":"Asia/Jakarta"}).format(fixed?new Date(a.lockDate+"T12:00:00Z"):new Date());
  }
  function applyLockDate(){const el=$("lock-date");if(el)el.textContent=formatLockDate(appearancePreview||appearance)}
  let obbyStop=null,obbyLoading=null,obbyHost=null;
  function stopObby(){if(obbyStop){obbyStop();obbyStop=null}obbyHost=null}
  function loadObby(){if(window.AmmarObby)return Promise.resolve(window.AmmarObby);if(!obbyLoading)obbyLoading=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="./ammar-obby.js";script.onload=()=>window.AmmarObby?resolve(window.AmmarObby):reject(Error("Game unavailable."));script.onerror=()=>reject(Error("Could not load the game."));document.head.append(script)}).catch(err=>{obbyLoading=null;throw err});return obbyLoading}
  function renderObby(){
    if(obbyHost?.isConnected)return;
    frame(pageHeader("Home","Roblox"),'<div class="ammar-obby"><div class="ob-hud"><div><strong>Pastel Obby</strong><small class="ob-stage">Stage 1 / 10</small></div><span class="ob-attempts">Falls: 0</span><button class="ob-reset" type="button" aria-label="Respawn">↻</button></div><div class="ob-world"><canvas aria-label="3D obstacle course"></canvas><div class="ob-loading">Loading game…</div><div class="ob-win" hidden><strong>Obby complete! ♡</strong><p>You made it to the end.</p><button class="ob-replay" type="button">Play again</button></div><div class="ob-joystick" aria-label="Movement joystick"><span class="ob-knob"></span></div><button type="button" class="ob-jump" aria-label="Jump"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div><div class="ob-help">WASD / arrow keys · Space to jump<br>Or use the joystick and jump button.</div></div>');
    const host=document.querySelector("#phone .ammar-obby");obbyHost=host;
    loadObby().then(game=>{if(obbyHost!==host||!host.isConnected||state.screen!=="app"||state.app!=="roblox")return;obbyStop=game.mount(host);host.querySelector(".ob-loading").hidden=true}).catch(err=>{if(obbyHost===host&&host.isConnected){host.querySelector(".ob-loading").textContent=err.message;obbyHost=null}});
  }
  const originalLayer=layer;
  function readAppearance(){setPublishedAppearance(publicRows.find(x=>x.id===APPEARANCE_ID&&x.app==="settings"))}
  function applyAppearance(){
    const a=appearancePreview||appearance;
    darkMode=(appearancePreview?a.theme:(localTheme||a.theme))==="dark";
    document.body.classList.toggle("ammar-workspace-light",!darkMode);
    const workspacePanel=document.getElementById("ammar-workspace");
    if(workspacePanel)workspacePanel.dataset.theme=darkMode?"dark":"light";
    const p=$("phone"),slot=state.screen==="lock"?"lock":"home",source=a[slot];
    const url=appearancePreview?(mediaUrl(source)||cachedWallpaper(slot,source)):(wallpaperReady.get(source)||cachedWallpaper(slot,source));
    p.style.setProperty("--wall",url?"url("+JSON.stringify(url)+")":NEUTRAL_WALL);
    p.classList.toggle("dark-ui",state.screen==="app"&&darkMode);
    p.classList.toggle("ammar-light-ui",state.screen==="app"&&!darkMode);applyLockDate();
  }
  layer=function(which){if(which!=="app"||state.app!=="messages"||state.view!=="ammar-thread")$("phone").classList.remove("ammar-glass-chat");if(which!=="app")stopPlayback();if(which!=="app"||state.app!=="roblox")stopObby();originalLayer(which);applyAppearance()};
  function appearanceForm(a){
    return '<div class="aw-section-head"><h2>Wallpaper & Appearance</h2></div><p class="aw-muted">Customize the phone for everyone. Preview changes before saving.</p><form id="aw-appearance" class="ammar-form aw-form"><div class="aw-theme-options">'+["light","dark"].map(t=>'<label class="aw-theme-choice"><input type="radio" name="theme" value="'+t+'" '+(a.theme===t?"checked":"")+'><span class="aw-theme-sample '+t+'"><i></i><i></i><i></i></span><strong>'+ (t==="light"?"Light":"Dark")+'</strong></label>').join("")+'</div><label>Lock Screen wallpaper URL<input name="lock" type="url" maxlength="4000" placeholder="https://… (empty = neutral)" value="'+E(a.lock)+'"></label><div class="aw-lock-date-settings"><h3>Lock Screen Date</h3><label>Date mode<select name="lockDateMode"><option value="auto" '+(a.lockDateMode!=="custom"?"selected":"")+'>Automatic · current date</option><option value="custom" '+(a.lockDateMode==="custom"?"selected":"")+'>Custom · fixed story date</option></select></label><label>Custom date<input type="date" name="lockDate" min="0001-01-01" max="9999-12-31" value="'+E(a.lockDate||jakartaDate())+'" '+(a.lockDateMode==="custom"?"":"disabled")+'></label><p class="aw-muted">Changes the date shown on the Lock Screen only. The clock stays live.</p></div><button type="button" class="aw-button" data-aw="preview-lock">Preview Lock Screen</button><label>Home Screen wallpaper URL<input name="home" type="url" maxlength="4000" placeholder="https://… (empty = neutral)" value="'+E(a.home)+'"></label><button type="button" class="aw-button" data-aw="preview-home">Preview Home Screen</button><button type="button" class="aw-button" data-aw="copy-wallpaper">Use lock wallpaper for Home Screen</button><button type="button" class="aw-button" data-aw="reset-appearance">Reset wallpaper & dark theme</button><p class="aw-muted">Empty URLs use a neutral background. Saved settings are public.</p><button class="aw-primary" type="submit">Save appearance</button></form>';
  }
  function readAppearanceForm(form){
    const d=new FormData(form), lock=String(d.get("lock")||"").trim(),home=String(d.get("home")||"").trim();
    if((lock&&!safeUrl(lock))||(home&&!safeUrl(home)))throw Error("Use valid HTTPS image URLs.");
    const lockDateMode=d.get("lockDateMode")==="custom"?"custom":"auto",lockDate=String(form.elements.lockDate?.value||"");
    if(lockDateMode==="custom"&&!validLockDate(lockDate))throw Error("Choose a valid Lock Screen date.");
    return {theme:d.get("theme")==="light"?"light":"dark",lock,home,lockDateMode,lockDate:validLockDate(lockDate)?lockDate:""};
  }
function installMedia(ANON){
 const prefix=API+"/storage/v1/object/authenticated/ammar-phone-media/";
 const publicMedia=new Map(),ownerMedia=new Map();
 function privatePath(v){return typeof v==="string"&&v.startsWith(prefix)&&/^images\/[a-f0-9-]+\.jpg$/.test(v.slice(prefix.length))?v.slice(prefix.length):null}
 function mediaUrl(v){return privatePath(v)?publicMedia.get(v)||(admin?ownerMedia.get(v):null)||"":safeUrl(v)}
 function revoke(map){for(const u of map.values())URL.revokeObjectURL(u);map.clear()}
 async function hydrate(rows,owner=false,wallpaperPriority=false){
  const map=owner?ownerMedia:publicMedia,urls=new Set();
  for(const r of rows){if(privatePath(r.url))urls.add(r.url);if(privatePath(r.chat_wallpaper))urls.add(r.chat_wallpaper);if(r.id===APPEARANCE_ID){try{const a=JSON.parse(r.body);for(const u of [a.lock,a.home])if(privatePath(u))urls.add(u)}catch{}}}
  if(!owner&&!wallpaperPriority){for(const [v,u] of map)if(!urls.has(v)){URL.revokeObjectURL(u);map.delete(v)}}
  const token=owner?(session?(await ensureFreshSession()).access_token:null):ANON;
  if(!token)return;
  await Promise.all([...urls].filter(v=>!map.has(v)).map(async v=>{
   for(let attempt=0;attempt<(wallpaperPriority?3:1);attempt++){
    let timer;
    try{
     const controller=wallpaperPriority?new AbortController():null;
     if(controller)timer=setTimeout(()=>controller.abort(),7000);
     const res=await fetch(v,{headers:{apikey:KEY,Authorization:"Bearer "+token},cache:"no-store",...(controller?{signal:controller.signal}:{})});
     if(!res.ok)throw Error("Image unavailable");
     const blob=await res.blob();if(!blob.type.startsWith("image/"))throw Error("Invalid image");
     if(owner&&(!admin||session?.access_token!==token))return;
     const u=URL.createObjectURL(blob);if(map.has(v))URL.revokeObjectURL(u);else map.set(v,u);return;
    }catch{if(wallpaperPriority&&attempt<2)await new Promise(r=>setTimeout(r,350*(attempt+1)))}
    finally{clearTimeout(timer)}
   }
  }));
 }
 async function upload(blob){
  if(!admin||!session)throw Error("Sign in first.");
  const token=(await ensureFreshSession()).access_token,path="images/"+crypto.randomUUID()+".jpg";
  const response=await fetch(API+"/storage/v1/object/ammar-phone-media/"+path,{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+token,"Content-Type":"image/jpeg","x-upsert":"false"},body:blob});
  if(!response.ok){let msg="Upload failed ("+response.status+")";try{const j=await response.json();msg=j.message||j.error||msg}catch{}throw Error(msg)}
  if(!admin||session?.access_token!==token)throw Error("Session changed. Sign in again.");
  const value=prefix+path;ownerMedia.set(value,URL.createObjectURL(blob));return value;
 }
 // Gallery batches preserve original aspect ratio rather than opening a crop dialog for each photo.
 async function uploadOriginal(file){
  if(!/^image\//.test(file.type)&&!/\.(jpg|jpeg|png|webp|avif|gif|bmp|heic|heif|tiff?)$/i.test(file.name))throw Error("Choose an image file.");
  if(file.size>25*1024*1024)throw Error("Image exceeds 25 MB.");
  const src=URL.createObjectURL(file),image=new Image();
  try{
   image.src=src;await image.decode();
   const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h)throw Error("Invalid image.");
   const scale=Math.min(1,1600/Math.max(w,h)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   let blob;for(const q of [.9,.82,.7,.55]){blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",q));if(blob&&blob.size<=3*1024*1024)break}
   if(!blob||blob.size>3*1024*1024)throw Error("Compressed image is too large.");
   return await upload(blob);
  }finally{URL.revokeObjectURL(src)}
 }
 function crop(file,kind){
  return new Promise(async(resolve,reject)=>{
   if(!/^image\/(jpeg|png|webp|avif|gif|bmp|heic|heif|tiff)$/.test(file.type)&&!/\.(jpg|jpeg|png|webp|avif|gif|bmp|heic|heif|tiff?)$/i.test(file.name)){reject(Error("Choose a supported image file."));return}
   if(file.size>25*1024*1024){reject(Error("Choose an image smaller than 25 MB."));return}
   const src=URL.createObjectURL(file),image=new Image();
   try{image.src=src;await image.decode()}catch{URL.revokeObjectURL(src);reject(Error("This image could not be decoded. Try JPG, PNG or WebP."));return}
   if(!image.naturalWidth||!image.naturalHeight){URL.revokeObjectURL(src);reject(Error("Invalid image."));return}
   const d=document.createElement("dialog");d.className="ammar-crop-dialog";d.dataset.theme=darkMode?"dark":"light";
   const options=kind==="avatar"?[["Square (1:1)",1]]:kind==="wallpaper"?[["Phone wallpaper (9:19.5)",9/19.5]]:kind==="post"?[["Square (1:1)",1],["Portrait (4:5)",.8],["Landscape (1.91:1)",1.91],["Original",image.naturalWidth/image.naturalHeight]]:[["Original",image.naturalWidth/image.naturalHeight],["Square (1:1)",1],["Portrait (4:5)",.8],["Portrait (3:4)",.75],["Landscape (16:9)",16/9]];
   d.innerHTML='<div class="ac-head"><div><h2>Crop image</h2><p>Drag the image to reposition. Adjust zoom to frame it.</p></div><button type="button" data-ac="cancel" aria-label="Close">×</button></div><label>Aspect ratio <select name="ratio">'+options.map(([label,r],i)=>'<option value="'+i+'">'+label+'</option>').join("")+'</select></label><div class="ac-stage"><canvas aria-label="Image crop preview"></canvas></div><label>Zoom <input type="range" name="zoom" min="1" max="4" step=".01" value="1"></label><div class="ac-actions"><button type="button" data-ac="reset">Reset crop</button><button type="button" data-ac="cancel">Cancel</button><button type="button" data-ac="save">Crop & upload</button></div><p class="ac-status" role="status"></p>';
   document.body.append(d);const canvas=d.querySelector("canvas"),ctx=canvas.getContext("2d"),ratioEl=d.querySelector('[name="ratio"]'),zoomEl=d.querySelector('[name="zoom"]'),status=d.querySelector(".ac-status");
   let ratio=options[0][1],zoom=1,x=0,y=0,drag=null,done=false;
   const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
   function dims(w,h){const base=Math.max(w/image.naturalWidth,h/image.naturalHeight)*zoom,iw=image.naturalWidth*base,ih=image.naturalHeight*base;return {iw,ih,dx:(w-iw)/2+x*Math.max(0,iw-w)/2,dy:(h-ih)/2+y*Math.max(0,ih-h)/2}}
   function draw(c,context){const g=dims(c.width,c.height);context.fillStyle="#fff";context.fillRect(0,0,c.width,c.height);context.drawImage(image,g.dx,g.dy,g.iw,g.ih)}
   function renderCrop(){const max=500,w=ratio>=1?max:Math.max(1,Math.round(max*ratio)),h=ratio>=1?Math.max(1,Math.round(max/ratio)):max;canvas.width=w;canvas.height=h;draw(canvas,ctx)}
   function reset(){zoom=1;x=0;y=0;zoomEl.value="1";renderCrop()}
   function finish(value){if(done)return;done=true;d.close();d.remove();URL.revokeObjectURL(src);resolve(value)}
   ratioEl.addEventListener("change",()=>{ratio=options[Number(ratioEl.value)][1];reset()});zoomEl.addEventListener("input",()=>{zoom=Number(zoomEl.value);renderCrop()});
   canvas.addEventListener("pointerdown",e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)});
   canvas.addEventListener("pointermove",e=>{if(!drag)return;const g=dims(canvas.width,canvas.height),r=canvas.getBoundingClientRect();const dx=(e.clientX-drag.x)*canvas.width/r.width,dy=(e.clientY-drag.y)*canvas.height/r.height;drag={x:e.clientX,y:e.clientY};if(g.iw>canvas.width+.1)x=clamp(x+2*dx/(g.iw-canvas.width),-1,1);if(g.ih>canvas.height+.1)y=clamp(y+2*dy/(g.ih-canvas.height),-1,1);renderCrop()});
   for(const evt of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(evt,()=>{drag=null});
   d.addEventListener("cancel",e=>{e.preventDefault();if(!d.dataset.busy)finish(null)});
   d.addEventListener("keydown",e=>e.stopPropagation());
   d.addEventListener("click",async e=>{const b=e.target.closest("[data-ac]");if(!b||d.dataset.busy)return;const a=b.dataset.ac;if(a==="cancel")return finish(null);if(a==="reset")return reset();if(a!=="save")return;d.dataset.busy="1";b.disabled=true;status.textContent="Preparing image…";try{
    const out=document.createElement("canvas"),max=kind==="avatar"?640:kind==="wallpaper"?1920:1600;out.width=ratio>=1?max:Math.max(1,Math.round(max*ratio));out.height=ratio>=1?Math.max(1,Math.round(max/ratio)):max;draw(out,out.getContext("2d"));let blob;for(const q of [.9,.82,.7,.55]){blob=await new Promise(r=>out.toBlob(r,"image/jpeg",q));if(blob&&blob.size<=3*1024*1024)break}if(!blob||blob.size>3*1024*1024)throw Error("Cropped image is too large.");status.textContent="Uploading to private storage…";const value=await upload(blob);finish(value);
   }catch(err){status.textContent=err.message;delete d.dataset.busy;b.disabled=false}});
   d.showModal();renderCrop();
  })
 }
 function attach(form,field,kind){
  if(!field||field.dataset.cropAttached)return;field.dataset.cropAttached="1";
  const box=document.createElement("div");box.className="aw-media-control";
  const btn=document.createElement("button");btn.type="button";btn.className="aw-button";btn.textContent="＋ Upload from device";
  const picker=document.createElement("input");picker.type="file";picker.accept="image/*";picker.hidden=true;
  const preview=document.createElement("img");preview.alt="Selected image preview";preview.className="aw-media-preview";preview.referrerPolicy="no-referrer";
  const note=document.createElement("small");note.className="aw-muted";note.setAttribute("role","status");
  const refresh=()=>{const url=mediaUrl(field.value);preview.hidden=!url;if(url)preview.src=url;else preview.removeAttribute("src")};
  box.append(btn,picker,preview,note);field.insertAdjacentElement("afterend",box);refresh();
  field.addEventListener("change",refresh);btn.addEventListener("click",()=>picker.click());
  picker.addEventListener("change",async()=>{const file=picker.files?.[0];picker.value="";if(!file)return;btn.disabled=true;try{const value=await crop(file,kind);if(!value||!field.isConnected)return;field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}));note.textContent="Image uploaded. Save changes to keep it in this entry.";refresh()}catch(err){note.textContent=err.message}finally{btn.disabled=false}});
 }
 return {attach,hydrate,mediaUrl,uploadOriginal,clearOwner:()=>revoke(ownerMedia)};
}
  const media=installMedia("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJzbWFwbWl4ZnBpd3ZvcHRwYnh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNTg2NDUsImV4cCI6MjExMDYzNDY0NX0.pNA6nxkiLKQVXtk_dN0Jy0rLJK3w1qZiniw3j3X4ACw");
  const mediaUrl=v=>media.mediaUrl(v);
  async function fetchAllEntries(filter="",options={}){
    const pageSize=500,result=[];
    for(let offset=0;;offset+=pageSize){
      const page=await req(base+"?select=*&order=position.asc,created_at.asc,id.asc&limit="+pageSize+"&offset="+offset+filter,options);
      if(!Array.isArray(page))throw Error("Could not load entries.");
      result.push(...page);if(page.length<pageSize)return result;
    }
  }
  async function loadPublic(){
    try{
      if(!serverWallpaper)await refreshPublishedWallpaper();
      publicRows=await fetchAllEntries("&published=eq.true",{token:null});loaded=true;loadError="";applySavedPin();
      readAppearance();
      const row=publicRows.find(x=>x.id===APPEARANCE_ID&&x.app==="settings");
      await preloadPublishedWallpapers(row);
      await media.hydrate(publicRows);
      await preloadPublishedWallpapers();
      applyAppearance();
    }
    catch(e){loadError=e.message;loaded=true}
    if(state.screen==="app"&&state.view!=="ammar-admin"&&state.view!=="ammar-edit"&&state.view!=="ammar-login")render();
  }
  async function loadAdmin(){allRows=await fetchAllEntries();await media.hydrate(allRows,true)}
  const displayRows=app=>(work.preview()?[...allRows,...work.pendingRows()].sort((a,b)=>Number(a.position)-Number(b.position)||String(a.created_at||"").localeCompare(String(b.created_at||""))||String(a.id).localeCompare(String(b.id))):publicRows).filter(x=>x.app===app);
  function empty(){return '<p class="fine-title ammar-empty">'+E(!loaded?"Loading…":loadError?"Could not load content. Please refresh.":"Nothing here yet.")+'</p>'}
  // A single continuous vector outline forms both the rounded body and its
  // curved tail. This avoids an overlapping, darker seam on translucent bubbles.
  function iosBubblePath(width,height,side,tail){
    const w=Math.max(24,width),h=Math.max(24,height),r=Math.min(20,h/2,w/2),n=v=>Math.round(v*100)/100;
    const p=(x,y)=>n(1+(side==="them"?w-x:x))+" "+n(1+y);
    const bottom=tail?
      "Q "+p(w,h-r*.35)+" "+p(w-7,h-4)+" C "+p(w-11,h-1)+" "+p(w-10,h+3)+" "+p(w-6,h+6)+" Q "+p(w-5,h+8)+" "+p(w-9,h+7)+" C "+p(w-15,h+6)+" "+p(Math.max(r,w-19),h+1)+" "+p(Math.max(r,w-22),h):
      "Q "+p(w,h)+" "+p(w-r,h);
    return "M "+p(r,0)+" L "+p(w-r,0)+" Q "+p(w,0)+" "+p(w,r)+" L "+p(w,h-r)+" "+bottom+" L "+p(r,h)+" Q "+p(0,h)+" "+p(0,h-r)+" L "+p(0,r)+" Q "+p(0,0)+" "+p(r,0)+" Z";
  }
  let bubbleShapeObserver=null;
  function attachBubbleShapes(){
    const nodes=Array.from(document.querySelectorAll("#phone .glass-conversation .bubble-row:is([data-chat-id],.ammar-incoming-indicator) .bubble"));
    if(!nodes.length)return;
    const paint=(el,w,h)=>{
      if(!w||!h||!el.isConnected)return;
      const row=el.closest(".bubble-row"),next=row.nextElementSibling,side=row.classList.contains("me")?"me":"them";
      const tail=!(next?.classList.contains("bubble-row")&&next.classList.contains(side)&&!next.classList.contains("ammar-incoming-indicator"));
      const d=iosBubblePath(w,h,side,tail),svg=el.querySelector(".glass-bubble-shape");
      if(!svg)return;
      svg.setAttribute("viewBox","0 0 "+(w+2)+" "+(h+10));
      svg.style.width=(w+2)+"px";svg.style.height=(h+10)+"px";
      svg.querySelector("path").setAttribute("d",d);
      el.style.setProperty("--glass-bubble-path",'path("'+d+'")');
      el.classList.add("glass-bubble-shaped");
    };
    const sizes=nodes.map(el=>[el,el.offsetWidth,el.offsetHeight]);
    sizes.forEach(([el,w,h])=>paint(el,w,h));
    if(typeof ResizeObserver!=="undefined"){
      bubbleShapeObserver=new ResizeObserver(entries=>{
        for(const entry of entries){const size=entry.borderBoxSize?.[0];paint(entry.target,size?.inlineSize||entry.target.offsetWidth,size?.blockSize||entry.target.offsetHeight)}
      });
      nodes.forEach(el=>bubbleShapeObserver.observe(el));
    }
  }
  // Temporary before/after screenshot mode. Set false to restore Liquid Glass.
  const CLASSIC_MESSAGES_PREVIEW=false;
  function classicKeyboardMarkup(){

 const key=(char,label=char,extra='')=>{const iconKey=char==='shift'||char==='delete';const aria=iconKey?char:char==='globe'?'Language':char==='space'?'Space':char==='return'?'Return':label;return '<button type="button" tabindex="-1" class="au-key '+extra+'" data-au-key="'+E(char)+'" aria-label="'+E(aria)+'">'+(iconKey?label:E(label))+'</button>'};
 const row=(letters,extra='')=>'<div class="au-key-row '+extra+'">'+Array.from(letters).map(char=>key(char,char)).join('')+'</div>';
 const shift='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 1.8 13h5.6v8h9.2v-8h5.6L12 2z"/></svg>';
 const del='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H22v16H9L1 12 9 4z"/><path d="m12 9 6 6m0-6-6 6"/></svg>';
 return '<div class="au-visual-keyboard" id="au-visual-keyboard" aria-label="Simulated iPhone keyboard">'+
  row('qwertyuiop')+row('asdfghjkl','au-middle-row')+
  '<div class="au-key-row au-key-row-third">'+key('shift',shift,'au-key-modifier')+Array.from('zxcvbnm').map(char=>key(char,char)).join('')+key('delete',del,'au-key-modifier')+'</div>'+
  '<div class="au-key-row au-key-row-bottom">'+key('123','123','au-key-modifier au-key-numbers')+key('globe','◎','au-key-modifier au-key-globe')+key('space','space','au-key-space')+key('return','return','au-key-modifier au-key-return')+'</div>'+
  '<div class="au-keyboard-footer"><span></span></div></div>';
}
function classicPlaybackMarkup(g){
    const p=playbackState(state.thread,g.arr),done=p.count>=g.arr.length,next=g.arr[p.count],typing=!done&&!p.paused&&next?.direction==="me";
    const plus='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>';
    const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
    const controls='<div class="ammar-playback-controls"><span class="ammar-playback-label">'+(done?"Conversation complete":p.paused?"Paused":"Automatic chat")+'</span><button type="button" data-ammar="play-toggle" '+(done?'disabled':'')+'>'+(p.paused?"Resume":"Pause")+'</button><button type="button" data-ammar="play-restart">Replay</button><button type="button" data-ammar="play-skip" '+(done?'disabled':'')+'>Show all</button><button type="button" data-ammar="chat-sound" aria-pressed="'+chatSoundEnabled+'">'+(chatSoundEnabled?"Sound on":"Sound off")+'</button></div>';
    return controls+'<div class="ammar-playback-composer'+(typing?' ammar-keyboard-visible':'')+'"><span class="ammar-auto-plus" aria-hidden="true">'+plus+'</span><div id="ammar-auto-typing" aria-live="off" data-placeholder="iMessage"></div><span class="ammar-auto-send" aria-hidden="true">'+arrow+'</span></div>'+(typing?classicKeyboardMarkup():"");
  }
function classicMessages(items){
 const groups=new Map();
 const avatar=(r,name)=>mediaUrl(r?.url)?'<img class="ammar-contact-avatar" src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':E(name.slice(0,2).toUpperCase());
 for(const r of items.filter(r=>r.kind==="thread"))groups.set(r.id,{name:r.title,profile:r,arr:[]});
 for(const r of items){if(r.kind==="message"){groups.get(r.parent_id)?.arr.push(r)}else if(!r.kind||r.kind==="entry"){if(!groups.has(r.title))groups.set(r.title,{name:r.title,arr:[]});groups.get(r.title).arr.push(r)}}
 if(state.view==="ammar-thread"){
  const g=groups.get(state.thread);
  if(!g){state.view=null;return classicMessages(items)}
  const automatic=g.profile?.playback_mode==="automatic";const p=automatic?playbackState(state.thread,g.arr):null;const shown=automatic?g.arr.slice(0,p.count):g.arr;
  const incoming=automatic&&!p.paused&&g.arr[p.count]?.direction==="them"?'<div class="bubble-row them ammar-incoming-indicator"><div class="ammar-typing-dots" aria-label="'+E(g.name)+' is typing"><i></i><i></i><i></i></div></div>':"";
  if(automatic)pendingPlayback=g;
  const classicDividers=messageDayDividers(shown);
  return ['<button class="plain-btn" data-action="back">‹ Messages</button><div class="convo-head"><div class="mini-avatar">'+avatar(g.profile,g.name)+'</div><div class="contact-name">'+E(g.name)+'</div></div><span style="width:75px"></span>',
  '<div class="conversation"><div class="convo-scroll" id="chat-scroll">'+shown.map((r,i)=>(classicDividers[i]?'<div class="date-divider">'+E(classicDividers[i])+'</div>':"")+'<div class="bubble-row '+(r.direction==="me"?"me":"them")+'"><div class="bubble">'+(mediaUrl(r.url)?'<img class="ammar-chat-photo" src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':"")+E(r.body)+'</div></div>').join("")+incoming+'</div>'+(automatic?classicPlaybackMarkup(g):'<div class="convo-local">Read-only conversation</div>')+'</div>',true];
 }
 return [pageHeader("Home","Messages",work.active()?'<button class="round-action" data-ammar="quick-chat" aria-label="New chat">✎</button>':" "),'<div class="large-title">Messages</div><div class="smallcaps">All Messages</div><div class="threads">'+Array.from(groups,([id,g])=>{const r=g.profile?.playback_mode==="automatic"?g.arr[playbackState(id,g.arr).count-1]:g.arr.at(-1);return '<button class="thread" data-ammar="thread" data-name="'+E(id)+'"><span class="avatar">'+avatar(g.profile,g.name)+'</span><span class="thread-main"><span class="thread-line"><span class="thread-name">'+E(g.name)+'</span><span class="thread-date">'+E(r?.subtitle||"")+'</span></span><span class="thread-preview">'+E(r?.body||(r?.url?"Photo":"No messages"))+'</span></span><span class="thread-arrow">›</span></button>'}).join("")+'</div>'+(groups.size?"":empty())];
}
  let lastGlassFrameHeader="",lastGlassFrameThread=null;
  function frame(header,html,convo=false){
    if(bubbleShapeObserver){bubbleShapeObserver.disconnect();bubbleShapeObserver=null}
    const head=$("app-header"),body=$("app-content");
    const modern=convo&&!CLASSIC_MESSAGES_PREVIEW;
    const sameThread=modern&&lastGlassFrameThread===state.thread&&$("phone").classList.contains("ammar-glass-chat");
    // Keep the mounted glass controls alive across playback frames. Replacing
    // their canvases used to expose the fallback material for a brief flash.
    if(!sameThread||lastGlassFrameHeader!==header)head.innerHTML=header;
    if(sameThread){
      const next=document.createElement("template");next.innerHTML=html;
      for(const selector of [".glass-composer .ammar-auto-plus",".glass-composer .glass-input"]){
        const old=body.querySelector(selector),fresh=next.content.querySelector(selector);
        if(!old||!fresh||!old.querySelector(":scope > .ammar-lg-layer"))continue;
        if(selector.endsWith(".glass-input")){
          const layer=old.querySelector(":scope > .ammar-lg-layer");
          for(const child of Array.from(old.childNodes))if(child!==layer)child.remove();
          old.append(...Array.from(fresh.childNodes));
        }else old.setAttribute("aria-expanded","false");
        fresh.replaceWith(old);
      }
      body.replaceChildren(next.content);
    }else body.innerHTML=html;
    lastGlassFrameThread=modern?state.thread:null;
    lastGlassFrameHeader=modern?header:"";
    $("app-screen").classList.toggle("in-conversation",convo);
    $("phone").classList.toggle("ammar-glass-chat",convo&&!CLASSIC_MESSAGES_PREVIEW);
    const surface=$("app-screen");const bg=convo&&!CLASSIC_MESSAGES_PREVIEW?mediaUrl(displayRows("messages").find(r=>r.kind==="thread"&&r.id===state.thread)?.chat_wallpaper):"";surface.classList.toggle("ammar-chat-wallpaper",!!bg);if(bg)surface.style.setProperty("--chat-wallpaper","url("+JSON.stringify(bg)+")");else surface.style.removeProperty("--chat-wallpaper");
    $("app-screen").classList.remove("np-photo-page");
    $("phone").classList.remove("nakula-photos-mode");
    $("app-content").style.padding=convo?"0":"16px 21px 37px";
    $("app-content").style.overflow=convo?"hidden":"auto";
    if(convo){if(!CLASSIC_MESSAGES_PREVIEW)attachBubbleShapes();const el=$("chat-scroll");if(el)el.scrollTop=el.scrollHeight}
    else $("app-content").scrollTop=0;
  }
  function galleryPhotos(items){return items.filter(r=>!r.kind||r.kind==="entry")}
  function galleryAlbums(items){return items.filter(r=>r.kind==="album")}
  function photosInAlbum(items,id){return galleryPhotos(items).filter(r=>Array.isArray(r.album_ids)&&r.album_ids.includes(id))}
  let gallerySlide=0;
  function gallerySequence(items,albumId){return albumId?photosInAlbum(items,albumId):galleryPhotos(items)}
  function galleryNeighbor(list,id,step){const index=list.findIndex(r=>r.id===id);return index<0?null:list[index+step]||null}
  function navigatePhoto(step){
    if(state.screen!=="app"||state.app!=="photos"||state.view!=="ammar-detail")return false;
    const list=gallerySequence(displayRows("photos"),state.ammarAlbum),next=galleryNeighbor(list,state.note,step);
    if(!next)return false;
    state.note=next.id;gallerySlide=step;render();return true;
  }
  function attachPhotoSwipe(){
    const stage=document.querySelector("#phone .ammar-photo-swipe");if(!stage)return;
    let gesture=null;
    const track=stage.querySelector(".ammar-photo-track");
    if(gallerySlide){
      const direction=gallerySlide;gallerySlide=0;
      if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&track?.animate)track.animate([{transform:"translateX("+direction*32+"px)",opacity:.65},{transform:"translateX(0)",opacity:1}],{duration:220,easing:"cubic-bezier(.2,.7,.25,1)"});
    }
    const reset=()=>{if(track){track.style.transition="transform 160ms ease";track.style.transform="translateX(0)"}gesture=null};
    stage.addEventListener("pointerdown",e=>{
      if(!e.isPrimary||e.button!==0||e.target.closest("button"))return;
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),dx:0,horizontal:false};
      if(track)track.style.transition="none";
      try{stage.setPointerCapture(e.pointerId)}catch{}
    });
    stage.addEventListener("pointermove",e=>{
      if(!gesture||e.pointerId!==gesture.id)return;
      const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
      if(!gesture.horizontal&&Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){reset();return}
      if(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy))gesture.horizontal=true;
      if(!gesture.horizontal)return;
      gesture.dx=dx;
      const list=gallerySequence(displayRows("photos"),state.ammarAlbum),step=dx<0?1:-1;
      const offset=galleryNeighbor(list,state.note,step)?dx:dx*.2;
      if(track)track.style.transform="translateX("+offset+"px)";
    });
    stage.addEventListener("pointerup",e=>{
      if(!gesture||e.pointerId!==gesture.id)return;
      const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y,elapsed=Math.max(1,performance.now()-gesture.t);
      const threshold=Math.min(80,stage.clientWidth*.2),fast=Math.abs(dx)>26&&Math.abs(dx)/elapsed>.5;
      if(Math.abs(dx)>Math.abs(dy)*1.2&&(Math.abs(dx)>=threshold||fast)){
        gesture=null;if(navigatePhoto(dx<0?1:-1))return;
      }
      reset();
    });
    stage.addEventListener("pointercancel",reset);
    stage.addEventListener("lostpointercapture",()=>{if(gesture)reset()});
    // Preload adjacent images for faster navigation; respect draft visibility.
    for(const step of [-1,1]){const r=galleryNeighbor(gallerySequence(displayRows("photos"),state.ammarAlbum),state.note,step),url=mediaUrl(r?.url);if(url){const image=new Image();image.src=url}}
  }
  document.addEventListener("keydown",e=>{
    if(state.screen!=="app"||state.app!=="photos"||state.view!=="ammar-detail"||document.querySelector("dialog[open]")||e.target.closest?.("input,textarea,select,[contenteditable],#ammar-workspace")||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();navigatePhoto(e.key==="ArrowLeft"?-1:1)}
  });
  function photoMarkup(items){
    const photos=galleryPhotos(items),albums=galleryAlbums(items);
    const grid=list=>'<div class="ammar-photo-grid">'+list.map(r=>'<button type="button" data-ammar="gallery-detail" data-id="'+E(r.id)+'" aria-label="'+E(r.title)+'">'+(mediaUrl(r.url)?'<img src="'+E(mediaUrl(r.url))+'" loading="lazy" alt="'+E(r.title)+'" referrerpolicy="no-referrer">':E(r.title))+'</button>').join("")+'</div>'+(list.length?"":'<p class="fine-title ammar-empty">No photos yet.</p>');
    const tabs='<nav class="ammar-gallery-tabs" aria-label="Photos navigation"><button type="button" data-ammar="gallery-library" class="'+(state.view!=="ammar-albums"&&state.view!=="ammar-album"?"active":"")+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 15l5-5 4 4 3-3 6 6"/><circle cx="16" cy="8" r="1.5"/></svg>Library</button><button type="button" data-ammar="gallery-albums" class="'+(state.view==="ammar-albums"||state.view==="ammar-album"?"active":"")+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="7" width="16" height="14" rx="3"/><path d="M3 17V6a3 3 0 013-3h11"/></svg>Albums</button></nav>';
    if(state.view==="ammar-detail"){
      const list=gallerySequence(items,state.ammarAlbum),index=list.findIndex(x=>x.id===state.note),r=list[index];if(!r){state.view=state.ammarAlbum?"ammar-album":null;return photoMarkup(items)}
      const url=mediaUrl(r.url);
      const arrow=(step,label,disabled)=>'<button type="button" class="ammar-photo-arrow '+(step<0?"prev":"next")+'" data-ammar="gallery-step" data-step="'+step+'" aria-label="'+label+'" '+(disabled?"disabled":"")+'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="'+(step<0?"M15 5l-7 7 7 7":"M9 5l7 7-7 7")+'"/></svg></button>';
      return [pageHeader(state.ammarAlbum?"Album":"Photos",r.title),'<div class="ammar-photo-viewer"><div class="ammar-photo-swipe" aria-label="Swipe to browse photos"><div class="ammar-photo-track">'+(url?'<img class="ammar-photo-full" draggable="false" src="'+E(url)+'" alt="'+E(r.title)+'" referrerpolicy="no-referrer">':'<div class="ammar-photo-placeholder">'+E(r.title)+'</div>')+'</div>'+(list.length>1?arrow(-1,"Previous photo",index===0)+arrow(1,"Next photo",index===list.length-1):"")+'</div><div class="ammar-photo-meta"><p class="ammar-photo-counter" aria-live="polite">'+(index+1)+' / '+list.length+'</p><h2>'+E(r.title)+'</h2><p class="fine-title">'+E(r.subtitle)+'</p><div class="note-text">'+E(r.body)+'</div></div></div>'];
    }
    if(state.view==="ammar-album"){
      const album=albums.find(r=>r.id===state.ammarAlbum);
      if(!album){state.ammarAlbum=null;state.view="ammar-albums";return photoMarkup(items)}
      const list=photosInAlbum(items,album.id);
      return [pageHeader("Albums",album.title),'<div class="ammar-gallery-content"><div class="large-title">'+E(album.title)+'</div><p class="smallcaps">'+list.length+' Photos</p>'+grid(list)+'</div>'+tabs];
    }
    if(state.view==="ammar-albums"){
      const cards=albums.map(album=>{const list=photosInAlbum(items,album.id),cover=list.find(r=>mediaUrl(r.url));return '<button type="button" class="ammar-album-card" data-ammar="gallery-open-album" data-id="'+E(album.id)+'"><div class="ammar-album-cover">'+(cover?'<img src="'+E(mediaUrl(cover.url))+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 15l5-5 4 4 3-3 6 6"/></svg>')+'</div><strong>'+E(album.title)+'</strong><small>'+list.length+'</small></button>'}).join("");
      return [pageHeader("Home","Photos"),'<div class="ammar-gallery-content"><div class="large-title">Albums</div><p class="smallcaps">My Albums</p><div class="ammar-album-grid">'+cards+'</div>'+(albums.length?"":'<p class="fine-title ammar-empty">No albums yet.</p>')+'</div>'+tabs];
    }
    return [pageHeader("Home","Photos"),'<div class="ammar-gallery-content"><div class="large-title">Library</div><p class="smallcaps">'+photos.length+' Photos</p>'+grid(photos)+'</div>'+tabs];
  }

  // Scripted playback is independent of publication and never sends real messages.
  const playedChats=new Map();
  let playbackTimer=null,playbackRun=0,playbackContext=null;
  function stopPlayback(){if(playbackTimer!==null)clearTimeout(playbackTimer);playbackTimer=null;playbackRun++;playbackContext=null}
  function playbackKey(id){return (admin&&work.preview()?"owner:":"visitor:")+id}
  function playbackState(id,items){
    const key=playbackKey(id),signature=JSON.stringify(items.map(r=>[r.id,r.updated_at,r.direction,r.body,r.url,r.reply_to]));
    let p=playedChats.get(key);
    if(!p||p.signature!==signature){p={signature,count:0,paused:false};playedChats.set(key,p)}
    return p;
  }
function ammarKeyboardMarkup(){

 const key=(char,label=char,extra='')=>{const iconKey=char==='shift'||char==='delete'||char==='return';const aria=iconKey?char:char==='globe'?'Language':char==='space'?'Space':char==='return'?'Return':label;return '<button type="button" tabindex="-1" class="au-key '+extra+'" data-au-key="'+E(char)+'" aria-label="'+E(aria)+'">'+(iconKey?label:E(label))+'</button>'};
 const row=(letters,extra='')=>'<div class="au-key-row '+extra+'">'+Array.from(letters).map(char=>key(char,char)).join('')+'</div>';
 const shift='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 1.8 13h5.6v8h9.2v-8h5.6L12 2z"/></svg>';
 const ret='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6a3 3 0 0 1-3 3H4m5-5-5 5 5 5"/></svg>';
 const emoji='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14.5c2.3 2.7 5.7 2.7 8 0"/><circle cx="9" cy="9" r=".8" fill="currentColor"/><circle cx="15" cy="9" r=".8" fill="currentColor"/></svg>';
 const del='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H22v16H9L1 12 9 4z"/><path d="m12 9 6 6m0-6-6 6"/></svg>';
 return '<div class="au-visual-keyboard" id="au-visual-keyboard" aria-label="Simulated iPhone keyboard">'+
  '<div class="au-predictive"><span>I</span><span>The</span><span>I\'m</span></div>'+row('qwertyuiop')+row('asdfghjkl','au-middle-row')+
  '<div class="au-key-row au-key-row-third">'+key('shift',shift,'au-key-modifier')+Array.from('zxcvbnm').map(char=>key(char,char)).join('')+key('delete',del,'au-key-modifier')+'</div>'+
  '<div class="au-key-row au-key-row-bottom">'+key('123','123','au-key-modifier au-key-numbers')+key('space',' ','au-key-space')+key('return',ret,'au-key-modifier au-key-return')+'</div>'+
  '<div class="au-keyboard-footer"><span class="au-footer-emoji" aria-hidden="true">'+emoji+'</span>'+glassIcon('mic')+'</div></div>';
}


  // Sound envelopes ported from Nakula Phone; a user gesture unlocks Web Audio.
  let chatAudioContext=null,chatSoundEnabled=true,lastChatKeySound=-Infinity;
  try{chatSoundEnabled=localStorage.getItem("ammar-phone-chat-sound")!=="off"}catch{}
  function armChatAudio(){
    if(!chatSoundEnabled)return;
    try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
      chatAudioContext=chatAudioContext||new AC();
      if(chatAudioContext.state==="suspended")chatAudioContext.resume().catch(()=>{});
    }catch{}
  }
  function toggleChatAudio(button){
    chatSoundEnabled=!chatSoundEnabled;
    try{localStorage.setItem("ammar-phone-chat-sound",chatSoundEnabled?"on":"off")}catch{}
    button.textContent=chatSoundEnabled?"Sound on":"Sound off";
    button.setAttribute("aria-pressed",String(chatSoundEnabled));
    if(chatSoundEnabled)armChatAudio();
  }
  document.addEventListener("pointerdown",e=>{if(e.isTrusted)armChatAudio()},true);
  document.addEventListener("keydown",e=>{if(e.isTrusted&&!e.repeat)armChatAudio()},true);
  function ammarIncomingSound(){
    if(!chatSoundEnabled||!chatAudioContext||chatAudioContext.state!=="running"||document.hidden)return;
    try{
      const t=chatAudioContext.currentTime+.016;
      [[0,880],[.13,1175]].forEach(([delay,f])=>{
        const o=chatAudioContext.createOscillator(),g=chatAudioContext.createGain();
        o.type="sine";o.frequency.value=f;g.gain.setValueAtTime(.0001,t+delay);
        g.gain.exponentialRampToValueAtTime(.075,t+delay+.018);
        g.gain.exponentialRampToValueAtTime(.0001,t+delay+.24);
        o.connect(g).connect(chatAudioContext.destination);o.start(t+delay);o.stop(t+delay+.25);
      });
    }catch{}
  }
  function ammarKeySound(){
    if(!chatSoundEnabled||!chatAudioContext||chatAudioContext.state!=="running"||document.hidden)return;
    try{
      const t=chatAudioContext.currentTime,osc=chatAudioContext.createOscillator(),gain=chatAudioContext.createGain();
      osc.type="triangle";
      osc.frequency.setValueAtTime(650,t);osc.frequency.exponentialRampToValueAtTime(370,t+.017);
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.048,t+.002);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.022);
      osc.connect(gain).connect(chatAudioContext.destination);osc.start(t);osc.stop(t+.025);
    }catch{}
  }
  function ammarKeyFeedback(char){
    const keys=Array.from(document.querySelectorAll("#au-visual-keyboard [data-au-key]"));
    const value=char===" "?"space":String(char).toLowerCase();
    const preferred=/^[a-z]$/.test(value)?value:/[0-9]/.test(value)?"123":/[.,!?\n]/.test(value)?"return":"space";
    const key=keys.find(k=>k.dataset.auKey===preferred);
    if(key){key.classList.remove("au-key-pressed");void key.offsetWidth;key.classList.add("au-key-pressed");clearTimeout(key.ammarPressTimer);key.ammarPressTimer=setTimeout(()=>key.classList.remove("au-key-pressed"),105)}
    const t=performance.now();if(t-lastChatKeySound>=72){lastChatKeySound=t;ammarKeySound()}
  }
  function glassIcon(name){
    const paths={back:'<path d="m15 4-8 8 8 8"/>',chevron:'<path d="m9 5 7 7-7 7"/>',video:'<rect x="2.5" y="5.5" width="13.5" height="13" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',plus:'<path d="M12 4v16M4 12h16"/>',mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5.5 10v2a6.5 6.5 0 0 0 13 0v-2M12 19v3m-4 0h8"/>',send:'<path d="M12 20V4m-7 7 7-7 7 7"/>',camera:'<rect x="2" y="6" width="20" height="15" rx="4"/><circle cx="12" cy="13" r="4"/><path d="m8 6 2-3h4l2 3"/>',photos:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="16" cy="8" r="2"/><path d="m4 17 5-6 5 5 3-3 4 4"/>',audio:'<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>',sticker:'<path d="M20 13a8 8 0 1 0-7 7l7-7Z"/><path d="M13 20v-4a3 3 0 0 1 3-3h4"/>',store:'<path d="m12 3-9 16m9-16 9 16M3 14h18"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',heart:'<path d="M12 21 3 12C-2 3 8 0 12 7c4-7 14-4 9 5Z"/>'};
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.plus)+'</svg>';
  }
  function chatComposer(g,typing=false,automatic=false){
    const sms=g.profile?.chat_transport==="sms",placeholder=sms?"Text Message • SMS":"iMessage";
    return '<div class="ammar-playback-composer glass-composer'+(typing?' ammar-keyboard-visible':'')+'"><button type="button" class="ammar-auto-plus glass-control" data-ammar="glass-attachments" aria-label="Attachments" aria-expanded="false">'+glassIcon("plus")+'</button><div class="glass-input"><div id="ammar-auto-typing" aria-live="off" data-placeholder="'+E(placeholder)+'"></div><span class="ammar-auto-send" aria-hidden="true">'+glassIcon(typing?"send":"mic")+'</span></div></div>'+(typing?ammarKeyboardMarkup():"");
  }
  function playbackMarkup(g){
    const p=playbackState(state.thread,g.arr),done=p.count>=g.arr.length,next=g.arr[p.count],typing=!done&&!p.paused&&next?.direction==="me";
    const controls='<div class="ammar-playback-controls"><span class="ammar-playback-label">'+(done?"Complete":p.paused?"Paused":"Playback")+'</span><button type="button" data-ammar="play-toggle" '+(done?'disabled':'')+'>'+(p.paused?"Resume":"Pause")+'</button><button type="button" data-ammar="play-restart">Replay</button><button type="button" data-ammar="play-skip" '+(done?'disabled':'')+'>Show all</button><button type="button" data-ammar="chat-sound" aria-pressed="'+chatSoundEnabled+'">'+(chatSoundEnabled?"Sound on":"Sound off")+'</button></div>';
    return controls+chatComposer(g,typing,true);
  }
  function openGlassAttachments(){
    const conversation=document.querySelector("#phone .conversation");if(!conversation)return;
    const old=conversation.querySelector(".glass-attachment-layer");if(old){old.remove();conversation.querySelector(".ammar-auto-plus")?.setAttribute("aria-expanded","false");return}
    if(playbackContext&&playbackContext.id===state.thread&&!playbackContext.p.paused&&playbackContext.p.count<playbackContext.items.length){playbackContext.p.paused=true;render();return openGlassAttachments()}
    const target=document.querySelector("#phone .conversation");if(!target)return;
    const choices=[["camera","Camera","#626c79"],["photos","Photos","#a479d7"],["sticker","Stickers","#ac9be3"],["audio","Audio","#fa765c"],["store","Store","#3184ef"],["search","#images","#ef536f"],["heart","Digital Touch","#ea5086"]];
    const layer=document.createElement("div");layer.className="glass-attachment-layer";layer.innerHTML='<button type="button" class="glass-attachment-dismiss" data-ammar="glass-attachments" aria-label="Close attachments"></button><div class="glass-attachment-menu glass-control" role="group" aria-label="Attachment menu">'+choices.map(([k,t,c])=>'<button type="button" data-ammar="glass-attachment-choice" data-choice="'+k+'" '+(k==="photos"?"":'aria-disabled="true"')+'><span class="glass-attachment-icon" style="--attachment-color:'+c+'">'+glassIcon(k)+'</span><span>'+E(t)+'</span>'+(k==="photos"?"":'<small>Preview</small>')+'</button>').join("")+'</div>';target.append(layer);target.querySelector(".ammar-auto-plus")?.setAttribute("aria-expanded","true");
  }
  function schedulePlayback(g){
    stopPlayback();
    if(g.profile?.playback_mode!=="automatic")return;
    const id=state.thread,p=playbackState(id,g.arr),run=playbackRun;
    playbackContext={id,p,items:g.arr};
    if(p.paused||p.count>=g.arr.length)return;
    const m=g.arr[p.count],body=String(m.body||""),field=document.getElementById("ammar-auto-typing");
    const alive=()=>run===playbackRun&&state.screen==="app"&&state.app==="messages"&&state.view==="ammar-thread"&&state.thread===id;
    const later=(fn,ms)=>{playbackTimer=setTimeout(()=>{if(alive())fn()},ms)};
    const reveal=()=>{if(!alive())return;p.count++;if(m.direction!=="me")ammarIncomingSound();render();
      // A short, local send cue, never a flash on the keyboard or entire screen.
      if(m.direction==="me"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
        const row=Array.from(document.querySelectorAll("#chat-scroll .bubble-row[data-chat-id]")).find(el=>el.dataset.chatId===m.id);
        row?.querySelector(".bubble")?.animate?.([{opacity:.78},{opacity:1}],{duration:140,easing:"ease-out"});
      }
    };
    if(m.direction==="me"){
      let i=0;const chars=Array.from(body);
      if(field)field.textContent="";
      function type(){
        if(!alive())return;
        if(i>=chars.length){document.querySelector(".ammar-auto-send")?.classList.add("ready");later(reveal,620);return}
        i++;if(field){field.textContent=chars.slice(0,i).join("");field.scrollTop=field.scrollHeight}ammarKeyFeedback(chars[i-1]);
        const ch=chars[i-1],delay=/[.,?!;:]/.test(ch)?230:ch===" "?130:ch==="\n"?290:70+Math.random()*55;later(type,delay);
      }
      later(type,550);
    }else{
      later(reveal,Math.min(4800,1550+body.length*28));
    }
  }
function replySnippet(r){return String(r?.body||"Photo").replace(/\s+/g," ").trim().slice(0,100)}
// Display a date divider only when the archived conversation changes calendar day.
function messageDayKey(label){
 const raw=String(label||"").trim().toLowerCase();
 const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
 const aliases=["januari","februari","maret","april","mei","juni","juli","agustus","september","oktober","november","desember"];
 const monthIndex=t=>{const i=months.indexOf(t),j=aliases.indexOf(t);return i>=0?i+1:j>=0?j+1:months.findIndex(m=>m.slice(0,3)===t)+1};
 let y,m,d,x;
 if(x=raw.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)){y=+x[1];m=+x[2];d=+x[3]}
 else if(x=raw.match(/\b(\d{1,2})[ /-]+([a-z]+)[ ,/-]+(\d{4})\b/)){d=+x[1];m=monthIndex(x[2]);y=+x[3]}
 else if(x=raw.match(/\b([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/)){m=monthIndex(x[1]);d=+x[2];y=+x[3]}
 else if(x=raw.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/)){d=+x[1];m=+x[2];y=+x[3]}
 else return "";
 if(m<1||m>12||d<1||d>31||y<1000)return "";
 const dt=new Date(Date.UTC(y,m-1,d));
 return dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):"";
}
function messageDayDividers(rows){
 let last="";
 return rows.map(r=>{const day=messageDayKey(r.subtitle);if(!day||day===last)return "";last=day;return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))});
}
function glassMessageRows(shown){
 const dividers=messageDayDividers(shown);
 const byId=new Map(shown.map((r,i)=>[r.id,{r,i}])),replies=new Map();
 for(const [i,r] of shown.entries()){const target=byId.get(r.reply_to);if(target&&target.i<i){if(!replies.has(target.r.id))replies.set(target.r.id,[]);replies.get(target.r.id).push({r,i})}}
 return shown.map((r,i)=>{
  const side=r.direction==="me"?"me":"them",target=byId.get(r.reply_to),valid=target&&target.i<i,adjacent=valid&&target.i===i-1&&!dividers[i];
  const children=replies.get(r.id)||[],inline=children.find(x=>x.i===i+1&&!dividers[x.i]);
  const count=children.length>1||(children.length===1&&!inline)?'<button type="button" class="glass-reply-count" data-ammar="reply-jump" data-id="'+E(children[0].r.id)+'">'+children.length+' '+(children.length===1?"Reply":"Replies")+' '+glassIcon("chevron")+'</button>':"";
  const line=inline?'<button type="button" class="glass-reply-connector '+side+'" data-ammar="reply-jump" data-id="'+E(inline.r.id)+'" aria-label="View reply"><svg viewBox="0 0 42 30" fill="none" aria-hidden="true"><path d="M5 3V7Q5 25 25 25H39" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></svg></button>':"";
  const quote=valid&&!adjacent?'<button type="button" class="glass-reply-quote '+side+'" data-ammar="reply-jump" data-id="'+E(target.r.id)+'" aria-label="Jump to original message"><span>'+E(replySnippet(target.r))+'</span><svg viewBox="0 0 42 30" fill="none" aria-hidden="true"><path d="M5 3V7Q5 25 25 25H39" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg></button>':"";
  return (dividers[i]?'<div class="date-divider">'+E(dividers[i])+'</div>':"")+quote+'<div class="bubble-row '+side+'" data-chat-id="'+E(r.id)+'"><div class="bubble"><svg class="glass-bubble-shape" aria-hidden="true" focusable="false"><path/></svg>'+(mediaUrl(r.url)?'<img class="ammar-chat-photo" src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':"")+E(r.body)+'</div></div>'+(count?'<div class="glass-reply-meta '+side+'">'+count+'</div>':"")+line;
 }).join("");
}

let messageListFilter="all",messageListMenu="",messageRead={};
try{messageRead=JSON.parse(localStorage.getItem("ammar-message-read-v1")||"{}")||{}}catch{}
function markListRead(id,key){messageRead[id]=key;try{localStorage.setItem("ammar-message-read-v1",JSON.stringify(messageRead))}catch{}}
function messageListIcon(name){
 const paths={filter:'<path d="M3 6h18M6 12h12M9 18h6"/>',compose:'<path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M14 5l5 5M10 14l1-5L20 1l3 3-9 9-4 1Z"/>',person:'<circle cx="12" cy="8" r="4" fill="currentColor" stroke="none"/><path d="M3 23a9 9 0 0 1 18 0" fill="currentColor" stroke="none"/>'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
}
function filterMessageList(value){
 const q=value.trim().toLowerCase();let visible=0;
 document.querySelectorAll(".am-msg-list .thread").forEach(row=>{row.hidden=!!q&&!row.textContent.toLowerCase().includes(q);if(!row.hidden)visible++});
 const status=document.querySelector(".am-msg-no-results");if(status)status.hidden=visible>0;
}

function messages(items){
 if(CLASSIC_MESSAGES_PREVIEW)return classicMessages(items);
 const groups=new Map();
 const avatar=(r,name)=>mediaUrl(r?.url)?'<img class="ammar-contact-avatar" src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':E(name.slice(0,2).toUpperCase());
 for(const r of items.filter(r=>r.kind==="thread"))groups.set(r.id,{name:r.title,profile:r,arr:[]});
 for(const r of items){if(r.kind==="message"){groups.get(r.parent_id)?.arr.push(r)}else if(!r.kind||r.kind==="entry"){if(!groups.has(r.title))groups.set(r.title,{name:r.title,arr:[]});groups.get(r.title).arr.push(r)}}
 if(state.view==="ammar-thread"){
  const g=groups.get(state.thread);
  if(!g){state.view=null;return messages(items)}
  const automatic=g.profile?.playback_mode==="automatic";const p=automatic?playbackState(state.thread,g.arr):null;const shown=automatic?g.arr.slice(0,p.count):g.arr;
  const incoming=automatic&&!p.paused&&g.arr[p.count]?.direction==="them"?'<div class="bubble-row them ammar-incoming-indicator"><div class="bubble glass-typing-bubble" role="status" aria-label="'+E(g.name)+' is typing"><svg class="glass-bubble-shape" aria-hidden="true" focusable="false"><path/></svg><span class="ammar-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>':"";
  if(automatic)pendingPlayback=g;
  const sms=g.profile?.chat_transport==="sms",header='<button type="button" class="glass-back glass-control" data-action="back" aria-label="Back to Messages">'+glassIcon("back")+'<span class="glass-back-count">'+groups.size+'</span></button><div class="convo-head glass-contact"><div class="mini-avatar">'+avatar(g.profile,g.name)+'</div><button type="button" class="contact-name glass-control" data-ammar="glass-contact-info">'+E(g.name)+glassIcon("chevron")+'</button></div><button type="button" class="glass-video glass-control" data-ammar="glass-video" aria-label="Video call preview">'+glassIcon("video")+'</button>';
  return [header,
  '<div class="conversation glass-conversation'+(sms?' glass-sms':'')+'"><div class="convo-scroll" id="chat-scroll"><div class="glass-chat-service">'+(sms?"Text Message • SMS":"iMessage")+'</div>'+glassMessageRows(shown)+incoming+'</div>'+(automatic?playbackMarkup(g):chatComposer(g))+'</div>',true];
 }

 const header='<button type="button" class="am-msg-pill am-shared-glass" data-ammar="msg-edit" aria-expanded="'+(messageListMenu==="edit")+'">Edit</button><button type="button" class="am-msg-circle am-shared-glass" data-ammar="msg-filter" aria-label="Filter messages" aria-expanded="'+(messageListMenu==="filter")+'">'+messageListIcon("filter")+'</button>';
 const menu=messageListMenu==="edit"?'<div class="am-msg-menu am-shared-glass"><button data-ammar="msg-read-all">Mark all as read</button><button data-action="back">Home</button></div>':messageListMenu==="filter"?'<div class="am-msg-menu am-msg-filter-menu am-shared-glass"><button data-ammar="msg-filter-all">All Messages'+(messageListFilter==="all"?" ✓":"")+'</button><button data-ammar="msg-filter-unread">Unread Messages'+(messageListFilter==="unread"?" ✓":"")+'</button></div>':"";
 const entries=Array.from(groups,([id,g])=>{const r=g.profile?.playback_mode==="automatic"?g.arr[playbackState(id,g.arr).count-1]:g.arr.at(-1);const key=r?.id||"";const unread=!!key&&r.direction==="them"&&messageRead[id]!==key;return {id,g,r,key,unread}});
 const rows=entries.filter(x=>messageListFilter==="all"||x.unread).map(({id,g,r,key,unread})=>'<button type="button" class="thread" data-ammar="thread" data-name="'+E(id)+'" data-read-key="'+E(key)+'"'+(unread?' data-unread="true"':"")+'><span class="am-msg-unread" aria-label="'+(unread?"Unread":"Read")+'"></span><span class="avatar">'+(mediaUrl(g.profile?.url)?avatar(g.profile,g.name):messageListIcon("person"))+'</span><span class="thread-main"><span class="thread-line"><span class="thread-name">'+E(g.name)+'</span><span class="thread-date">'+E(r?.subtitle||"")+'</span></span><span class="thread-preview">'+E(r?.body||(r?.url?"Photo":"No messages"))+'</span></span><span class="thread-arrow" aria-hidden="true">›</span></button>').join("");
 return [header,'<div class="am-msg-shell"><div class="am-msg-list"><h1 class="am-msg-title">Messages</h1><div class="threads">'+rows+'</div><p class="am-msg-no-results" '+(rows?"hidden":"")+'>'+ (messageListFilter==="unread"?"No unread messages":"No messages found")+'</p></div>'+menu+'<div class="am-msg-bottom"><label class="am-msg-search am-shared-glass">'+glassIcon("search")+'<input type="search" id="am-msg-search" placeholder="Search" aria-label="Search conversations"><button type="button" data-ammar="msg-mic" aria-label="Voice search">'+glassIcon("mic")+'</button></label><button type="button" class="am-msg-circle am-shared-glass" '+(work.active()?'data-ammar="quick-chat"':'data-action="compose"')+' aria-label="Compose">'+messageListIcon("compose")+'</button></div></div>'];

}
function instagram(items){
 const accounts=items.filter(r=>r.kind==="account"),posts=items.filter(r=>r.kind==="post"&&accounts.some(a=>a.id===r.parent_id));
 const avatar=a=>mediaUrl(a?.url)?'<img class="ammar-ig-avatar" src="'+E(mediaUrl(a.url))+'" alt="" referrerpolicy="no-referrer">':'<span class="ammar-ig-avatar ammar-ig-initial">'+E((a?.title||"?").slice(0,2).toUpperCase())+'</span>';
 const profile=state.view==="ammar-ig-profile"?accounts.find(a=>a.id===state.note):null;
 const list=profile?posts.filter(p=>p.parent_id===profile.id):posts;
 const header=pageHeader("Home","Instagram",work.active()?'<button class="round-action" data-ammar="quick-ig" aria-label="Manage Instagram">＋</button>':"");
 const profileHtml=profile?'<div class="ammar-ig-profile">'+avatar(profile)+'<div><strong>'+E(profile.title)+'</strong><p>'+E(profile.subtitle)+'</p><p>'+E(profile.body)+'</p><small>'+list.length+' posts</small></div></div>':'<div class="ammar-ig-accounts">'+accounts.map(a=>'<button data-ammar="ig-profile" data-id="'+E(a.id)+'">'+avatar(a)+'<small>'+E(a.title)+'</small></button>').join("")+'</div>';
 const feed=list.map(p=>{const a=accounts.find(a=>a.id===p.parent_id);return '<article class="ammar-ig-post"><button class="ammar-ig-author" data-ammar="ig-profile" data-id="'+E(a.id)+'">'+avatar(a)+'<strong>'+E(a.title)+'</strong><span>···</span></button>'+(mediaUrl(p.url)?'<img class="ammar-ig-image" src="'+E(mediaUrl(p.url))+'" alt="Post by '+E(a.title)+'" referrerpolicy="no-referrer">':"")+'<div class="ammar-ig-actions" aria-hidden="true">♡　♧　➤ <span>♧</span></div><p><strong>'+E(a.title)+'</strong> '+E(p.body)+'</p><small>'+E(p.subtitle)+'</small></article>'}).join("");
 return [header,'<div class="ammar-ig-feed">'+(profile?'<button class="plain-btn" data-ammar="ig-home">‹ Feed</button>':'<div class="ammar-ig-wordmark">Instagram</div>')+profileHtml+feed+(list.length?"":empty())+'</div>'];
}
  const lbLogo='<span class="lb-logo" aria-hidden="true"><i></i><i></i><i></i></span>';
  let lbTab="films";
  function lbPoster(r){const url=mediaUrl(r.url);return '<div class="lb-poster"><span class="lb-poster-fallback">'+E(r.title)+'</span>'+(url?'<img src="'+E(url)+'" alt="'+E(r.title)+' poster" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true">':"")+'</div>'}
  function lbStars(r){const n=Number(r.film_rating);return n>0?'<span class="lb-stars" aria-label="'+E(n)+' out of 5 stars">'+("★".repeat(Math.floor(n)))+(n%1?"½":"")+'</span>':'<span class="lb-unrated">Not rated</span>'}
  function lbFilms(items,tab){return items.filter(r=>tab==="favorites"?r.film_favorite:tab==="watchlist"?r.film_watchlist||r.film_status==="watchlist":tab==="watched"?r.film_status==="watched":true)}
  function letterboxd(items){
    const selected=items.find(r=>r.id===state.note),header=pageHeader(state.view==="ammar-detail"?"Films":"Home","Letterboxd");
    if(state.view==="ammar-detail"&&selected){const r=selected;return [header,'<div class="lb-app lb-detail"><div class="lb-detail-top">'+lbPoster(r)+'<div><h2>'+E(r.title)+'</h2><p>'+E(r.film_year||"")+'</p><p>'+E(r.subtitle||"")+'</p>'+lbStars(r)+(r.film_favorite?'<p class="lb-heart">♥ Favorite</p>':"")+(r.film_status==="watched"?'<p class="lb-watched">✓ Watched</p>':"")+(r.film_watchlist||r.film_status==="watchlist"?'<p class="lb-tag">On the watchlist</p>':"")+'</div></div><div class="lb-review"><h3>A LITTLE NOTE</h3><p>'+E(r.body||"No note yet.")+'</p></div><p class="lb-disclaimer">Personal film diary · not connected to Letterboxd</p></div>']}
    if(state.view==="ammar-detail"){state.view=null;state.note=null}
    const favorites=items.filter(r=>r.film_favorite),watched=items.filter(r=>r.film_status==="watched"),watchlist=lbFilms(items,"watchlist"),list=lbFilms(items,lbTab);
    const card=r=>'<button type="button" class="lb-film" data-ammar="detail" data-id="'+E(r.id)+'" aria-label="'+E(r.title)+'">'+lbPoster(r)+'<strong>'+E(r.title)+'</strong><small>'+E(r.film_year||"")+(r.film_favorite?' <span class="lb-heart">♥</span>':"")+'</small>'+lbStars(r)+'</button>';
    return [header,'<div class="lb-app"><div class="lb-brand">'+lbLogo+'<strong>letterboxd</strong></div><div class="lb-profile"><div class="lb-avatar">A</div><div><h2>Our little cinema</h2><p>Films, memories &amp; things to watch together.</p></div></div><div class="lb-stats"><span><b>'+items.length+'</b>FILMS</span><span><b>'+watched.length+'</b>WATCHED</span><span><b>'+watchlist.length+'</b>WATCHLIST</span></div>'+(favorites.length&&lbTab==="films"?'<h3>FAVORITE FILMS</h3><div class="lb-grid lb-faves">'+favorites.slice(0,4).map(card).join("")+'</div>':"")+'<nav class="lb-tabs" aria-label="Film collection">'+[["films","Films"],["favorites","Favorites"],["watched","Watched"],["watchlist","Watchlist"]].map(([k,t])=>'<button type="button" data-ammar="lb-tab" data-tab="'+k+'" aria-pressed="'+(lbTab===k)+'" class="'+(lbTab===k?"active":"")+'">'+t+'</button>').join("")+'</nav><div class="lb-grid">'+list.map(card).join("")+'</div>'+(list.length?"":'<p class="lb-empty">No films in this collection yet.</p>')+'<p class="lb-disclaimer">A personal archive inspired by Letterboxd.</p></div>'];
  }
  function lbFields(r){return '<label>Release year<input name="film_year" type="number" min="1888" max="2100" step="1" value="'+E(r.film_year??"")+'"></label><label>Rating<select name="film_rating"><option value="">Not rated</option>'+Array.from({length:10},(_,i)=>(i+1)/2).map(n=>'<option value="'+n+'" '+(Number(r.film_rating)===n?"selected":"")+'>'+n+' / 5</option>').join("")+'</select></label><label>Film status<select name="film_status">'+[["mentioned","Mentioned / not logged"],["watched","Watched"],["watchlist","To watch"]].map(([k,t])=>'<option value="'+k+'" '+((r.film_status||"mentioned")===k?"selected":"")+'>'+t+'</option>').join("")+'</select></label><label class="ammar-check"><input name="film_favorite" type="checkbox" '+(r.film_favorite?"checked":"")+'> Favorite film</label><label class="ammar-check"><input name="film_watchlist" type="checkbox" '+(r.film_watchlist?"checked":"")+'> Add to watchlist</label>'}
  function readFilmFields(d,fd){if(d.app!=="letterboxd")return;d.film_year=fd.get("film_year")?Number(fd.get("film_year")):null;d.film_rating=fd.get("film_rating")?Number(fd.get("film_rating")):null;d.film_status=fd.get("film_status")||"mentioned";d.film_favorite=fd.has("film_favorite");d.film_watchlist=fd.has("film_watchlist")}
  function musicEmbed(value){
    let u;try{u=new URL(String(value||""))}catch{return null}
    if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
    if(u.hostname==="open.spotify.com"){
      const m=u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{22})\/?$/);
      if(m)return {provider:"Spotify",src:"https://open.spotify.com/embed/track/"+m[1]+"?theme=0",height:152,href:"https://open.spotify.com/track/"+m[1]};
    }
    if(["music.apple.com","embed.music.apple.com"].includes(u.hostname)){
      const m=u.pathname.match(/^\/([a-z]{2})\/(album|song)\/([^/]+)\/(\d+)\/?$/i);
      if(m){const track=u.searchParams.get("i");if(track&&!/^\d+$/.test(track))return null;
        if(m[2]==="album"&&!track)return null;
        const path="/"+m[1]+"/"+m[2]+"/"+m[3]+"/"+m[4]+(track?"?i="+track:"");
        return {provider:"Apple Music",src:"https://embed.music.apple.com"+path,height:175,href:"https://music.apple.com"+path};
      }
    }
    return null;
  }
  function musicDetail(r){
    const embed=musicEmbed(r.url),url=safeUrl(r.url);
    const play=embed?'<div class="am-music-player"><iframe title="'+E(r.title+' · '+embed.provider)+'" src="'+E(embed.src)+'" height="'+embed.height+'" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="am-music-help">Playback is provided by '+E(embed.provider)+'. Preview or full playback depends on availability and your account.</p><a class="am-music-open" href="'+E(embed.href)+'" target="_blank" rel="noopener noreferrer">Open in '+E(embed.provider)+' ↗</a>':url?'<div class="am-music-empty">Preview unavailable for this link. <a href="'+E(url)+'" target="_blank" rel="noopener noreferrer">Open original link ↗</a></div>':'<div class="am-music-empty">No song link added yet.</div>';
    return '<div class="am-music-detail"><div class="am-music-art" aria-hidden="true">'+svg("music")+'</div><h2>'+E(r.title)+'</h2><p class="am-music-artist">'+E(r.subtitle)+'</p>'+play+(r.body?'<div class="am-music-note"><h3>ABOUT THIS SONG</h3><p>'+E(r.body)+'</p></div>':"")+'</div>';
  }
  function entryList(app,items){
    const title=titles[app];
    if(state.view==="ammar-detail"){
      const r=items.find(x=>x.id===state.note);
      if(!r){state.view=null;return entryList(app,items)}
      if(app==="music")return [pageHeader("Music","Now Playing"),musicDetail(r)];
      const url=mediaUrl(r.url);
      return [pageHeader(title,r.title),'<p class="fine-title">'+E(r.subtitle)+'</p><h2 class="large-title" style="font-size:26px">'+E(r.title)+'</h2><div class="note-text">'+E(r.body)+'</div>'+(url?'<p><a class="ammar-link" href="'+E(url)+'" target="_blank" rel="noopener noreferrer">Open link ↗</a></p>':"")];
    }
    let body='<div class="large-title">'+E(title)+'</div>';
    if(app==="clock"||app==="calendar"){body+='<div class="profile-banner"><div><strong style="font-size:30px">'+E(app==="clock"?new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"}).format(new Date()):new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date()))+'</strong><p>Jakarta</p></div></div>'}
    if(app==="notes")body+='<p class="smallcaps yellow">All Notes · '+items.length+'</p>';
    if(app==="music")return [pageHeader("Home","Music"),'<div class="am-music-library"><div class="large-title">Library</div><p class="smallcaps red">'+items.length+' songs</p><div class="am-music-list">'+items.map(r=>'<button type="button" class="am-music-track" data-ammar="detail" data-id="'+E(r.id)+'"><span class="am-music-thumb">'+svg("music")+'</span><span class="am-music-track-label"><strong>'+E(r.title)+'</strong><small>'+E(r.subtitle||"Unknown artist")+'</small></span><span class="am-music-play" aria-label="'+(musicEmbed(r.url)?"Open player":"Open song details")+'">'+(musicEmbed(r.url)?"▶":"›")+'</span></button>').join("")+'</div>'+(items.length?"":empty())+'</div>'];
    body+='<div class="ios-list">'+items.map(r=>row(r.title,r.subtitle||r.body.slice(0,90),'data-ammar="detail" data-id="'+E(r.id)+'"')).join("")+'</div>'+(items.length?"":empty());
    return [pageHeader("Home",title),body];
  }
  function settings(){
    if(state.view==="ammar-login"){
      return [pageHeader("Settings","Admin Login"),'<div class="large-title">Admin Login</div><p class="fine-title">Sign in with your personal UNFILED account.</p><form id="ammar-login" class="ammar-form"><label>Username<input name="username" type="text" autocomplete="username" autocapitalize="characters" spellcheck="false" placeholder="AMMAR" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="ios-btn" type="submit" '+(busy?"disabled":"")+'>Sign in</button></form>'+status()];
    }
    if(state.view==="ammar-edit"&&admin){
      const r=editing||{app:adminApp,title:"",subtitle:"",body:"",url:"",direction:"me",position:0,published:false};
      return [pageHeader("Editor",editing?.id?"Edit content":"New content"),'<form id="ammar-entry" class="ammar-form"><label>Application<select name="app" id="ammar-app-select">'+Object.entries(titles).filter(([a])=>a!=="settings").map(([a,t])=>'<option value="'+a+'" '+(r.app===a?"selected":"")+'>'+E(t)+'</option>').join("")+'</select></label><label>Title / contact name<input name="title" maxlength="250" value="'+E(r.title)+'" required></label><label>Subtitle / date / artist<input name="subtitle" maxlength="500" value="'+E(r.subtitle)+'"></label><label>Content / message / caption<textarea name="body" rows="7" maxlength="50000">'+E(r.body)+'</textarea></label><label>HTTPS photo or external link<input name="url" type="url" maxlength="4000" value="'+E(r.url)+'" placeholder="https://…"></label><label>Message sender<select name="direction"><option value="me" '+(r.direction==="me"?"selected":"")+'>Me (blue)</option><option value="them" '+(r.direction==="them"?"selected":"")+'>Partner (gray)</option></select></label><label>Display order<input name="position" type="number" value="'+E(r.position)+'" required></label><label class="ammar-check"><input name="published" type="checkbox" '+(r.published?"checked":"")+'> Publish for visitors</label><p class="fine-title">Published content is public to anyone with access to this site or its API. Drafts are owner-only.</p><button type="submit" class="ios-btn" '+(busy?"disabled":"")+'>Save changes</button></form>'+(editing?.id?button("delete","Delete entry"):"")+status()];
    }
    if(state.view==="ammar-admin"&&admin){
      const items=allRows.filter(r=>r.app===adminApp&&(!r.kind||r.kind==="entry"));
      return [pageHeader("Settings","Content Editor"),'<div class="large-title">Content Editor</div><p class="fine-title">Manage your phone. Changes save to Supabase.</p><label class="ammar-filter">Application<select id="ammar-filter">'+Object.entries(titles).filter(([a])=>a!=="settings").map(([a,t])=>'<option value="'+a+'" '+(adminApp===a?"selected":"")+'>'+E(t)+'</option>').join("")+'</select></label>'+button("new","＋ Add content")+status()+'<div class="ios-list">'+items.map(r=>row(r.title,(r.published?"Published":"Draft")+' · '+(r.subtitle||r.body.slice(0,75)),'data-ammar="edit" data-id="'+E(r.id)+'"')).join("")+'</div>'+(items.length?"":'<p class="fine-title">No entries yet.</p>')+button("logout","Sign out")];
    }
    return [pageHeader("Home","Settings"),'<div class="large-title">Settings</div><div class="profile-banner"><span class="profile-silhouette">'+svg("about")+'</span><div><h2>Ammar’s Phone</h2><p>Personal archive</p></div></div><div class="list-group"><div class="ios-row"><span class="row-main"><strong>Appearance</strong><span class="row-sub">Dark mode · this session</span></span><button class="switch '+(darkMode?"on":"")+'" data-action="dark-mode" role="switch" aria-checked="'+darkMode+'"></button></div>'+row("Lock Screen","Return to lock screen",'data-action="lock"')+row(admin?"Content Editor":"Admin Login",admin?"Manage published content and drafts":"Owner access only",'data-ammar="'+(admin?"admin":"login")+'"')+'</div>'+status()];
  }
function workspace(){
 const mq=matchMedia("(min-width: 900px)");
 const panel=document.createElement("aside");panel.id="ammar-workspace";panel.hidden=true;panel.setAttribute("aria-label","Desktop content editor");document.querySelector(".site").append(panel);
 let selected=null,parent=null,draft=null,preview=false,filter="",saving=false,error="";
 let chatModes={};try{chatModes=JSON.parse(sessionStorage.getItem("ammar-phone-chat-modes-v1")||"{}")||{}}catch{}
 const autoPublish=()=>!!(parent&&getParent()?.published&&chatModes[parent]===true);
 function setAuto(value){if(!parent)return;chatModes[parent]=!!value;try{sessionStorage.setItem("ammar-phone-chat-modes-v1",JSON.stringify(chatModes))}catch{}}
 function rememberComposer(){const form=panel.querySelector("#aw-compose");return form?Object.fromEntries(new FormData(form)):null}
 function restoreComposer(values){const form=panel.querySelector("#aw-compose");if(!form||!values)return;for(const [k,v] of Object.entries(values)){if(form.elements[k])form.elements[k].value=v}form.elements.url?.dispatchEvent(new Event("change",{bubbles:true}))}
 function refreshChat(values){show();restoreComposer(values);syncPhone()}

 const groups=[["Social",["instagram"]],["Messaging",["messages","mail","phone","about"]],["Library",["photos","notes","music","letterboxd"]],["Utilities",["calendar","clock","safari"]],["Personalization",["settings"]]];
 const A=(a,t,extra="")=>'<button type="button" class="aw-button" data-aw="'+a+'" '+extra+'>'+E(t)+'</button>';
 const img=(r,cls="aw-avatar")=>mediaUrl(r?.url)?'<img class="'+cls+'" src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':'<span class="'+cls+' aw-initial">'+E((r?.title||"?").slice(0,2).toUpperCase())+'</span>';
 const rows=()=>allRows.filter(r=>r.app===selected);
 const roots=()=>rows().filter(r=>r.kind===(selected==="messages"?"thread":"account"));
 const pendingSends=new Map();
 let bulkBusy=false,globalPostStatus="";
 const savedDrafts=()=>allRows.filter(r=>!r.published&&r.app!=="settings");
 const ordered=(a,b)=>Number(a.position)-Number(b.position)||String(a.created_at||"").localeCompare(String(b.created_at||""))||String(a.id).localeCompare(String(b.id));
 const mergeSaved=(rows,row,visible=true)=>{const next=rows.filter(r=>r.id!==row.id);if(visible)next.push(row);return next.sort(ordered)};
 const children=()=>[...rows().filter(r=>r.parent_id===parent),...Array.from(pendingSends.values()).filter(x=>x.row.parent_id===parent).map(x=>x.row)].sort(ordered);
 const sendStatus=r=>{const q=pendingSends.get(r.id);return q?q.status==="failed"?"Save failed · Retry":q.status==="removing"?"Removing…":"Saving…":r.published?"Published":"Draft"};
 function pendingNotice(){const node=panel.querySelector(".aw-send-status");if(node){const failed=[...pendingSends.values()].filter(x=>x.status==="failed").length;node.textContent=failed?failed+" message(s) could not be saved. Retry or remove them.":pendingSends.size?pendingSends.size+" message(s) saving…":"All messages saved.";node.classList.toggle("aw-send-error",failed>0)}}
 function updatePendingRow(id){
   const row=panel.querySelector('.aw-msg-row[data-message-id="'+id+'"]');if(!row)return;
   const q=pendingSends.get(id),saved=allRows.find(r=>r.id===id),r=q?.row||saved;
   if(!r)return;
   const status=row.querySelector(".aw-msg-status");if(status)status.textContent=(r.subtitle?r.subtitle+" · ":"")+sendStatus(r);
   const retry=row.querySelector('[data-aw="retry-send"]'),del=row.querySelector('[data-aw="delete-message"]'),edit=row.querySelector('[data-aw="edit"]');
   if(retry)retry.hidden=q?.status!=="failed";
   if(del)del.disabled=!!q&&q.status!=="failed";
   if(edit)edit.disabled=!!q;
   row.classList.toggle("aw-msg-pending",!!q);row.classList.toggle("aw-msg-failed",q?.status==="failed");pendingNotice();
 }
 async function saveQueued(q){
   if(!admin||!session||q.status==="saving"||q.status==="removing")return;
   q.status="saving";updatePendingRow(q.row.id);
   try{
    const {created_at,...payload}=q.row;
    const result=await req(base+"?on_conflict=id",{method:"POST",body:payload,prefer:"resolution=merge-duplicates,return=representation"});
    const saved=result?.find(r=>r.id===q.row.id);if(!saved)throw Error("Save denied.");
    if(!admin||!pendingSends.has(q.row.id))return;
    allRows=mergeSaved(allRows,saved);publicRows=mergeSaved(publicRows,saved,!!saved.published);pendingSends.delete(q.row.id);
    updatePendingRow(q.row.id);pendingNotice();
    // A newly uploaded private image already has an owner preview. Populate
    // the public image cache separately after the row has been committed.
    if(saved.url&&saved.published){media.hydrate(publicRows).catch(()=>{})}
    if(!preview&&state.screen==="app"&&state.app==="messages")syncPhone();
   }catch(err){if(pendingSends.has(q.row.id)){q.status="failed";q.error=err.message;updatePendingRow(q.row.id)}}
 }
 function queueMessage(d,form){
   if(!admin||!session)throw Error("Sign in first.");
   if(!d.title?.trim()||!d.parent_id)throw Error("Open a conversation first.");
   if(!d.body.trim()&&!d.url)throw Error("Enter a message or image URL.");
   if(d.url&&!safeUrl(d.url))throw Error("Use an HTTPS URL.");
   if(d.published&&!getParent()?.published)throw Error("Publish the conversation first.");
   const time=new Date().toISOString(),row={...d,id:crypto.randomUUID(),created_at:time,updated_at:time},q={row,status:"queued"};
   pendingSends.set(row.id,q);preview=true;error="";
   show();
   const next=panel.querySelector("#aw-compose");
   if(next){next.elements.direction.value=d.direction;next.elements.body.focus({preventScroll:true})}
   const chat=panel.querySelector(".aw-chat");if(chat)chat.scrollTop=chat.scrollHeight;
   syncPhone();void saveQueued(q);
 }
 window.addEventListener("beforeunload",e=>{if(pendingSends.size||bulkBusy){e.preventDefault();e.returnValue=""}});

 const mark=r=>'<span class="aw-state">'+(r.published?"Published":"Draft")+'</span>';
 const attrs=r=>'data-id="'+E(r.id)+'"';
 const field=(name,label,value="",type="text",required=false)=>'<label>'+E(label)+'<input name="'+name+'" type="'+type+'" value="'+E(value)+'" '+(required?"required":"")+'></label>';
 const textfield=(name,label,value="")=>'<label>'+E(label)+'<textarea name="'+name+'" rows="4">'+E(value)+'</textarea></label>';
 const isSpecial=()=>["messages","instagram"].includes(selected);
 const getParent=()=>allRows.find(r=>r.id===parent);
 function replyField(d){
  const options=allRows.filter(r=>r.app==="messages"&&r.kind==="message"&&r.parent_id===d.parent_id&&r.id!==d.id&&(Number(r.position)<Number(d.position)||r.id===d.reply_to)).sort(ordered).reverse();
  return '<label class="aw-reply-field">Reply to<select name="reply_to"><option value="">No reply</option>'+options.map(r=>'<option value="'+E(r.id)+'" '+(r.id===d.reply_to?"selected":"")+'>'+E((r.direction==="me"?"Ammar: ":getParent()?.title+": ")+replySnippet(r))+'</option>').join("")+'</select></label>';
 }
 const newDraft=(kind="entry")=>({app:selected,kind,parent_id:["message","post"].includes(kind)?parent:null,title:["message","post"].includes(kind)?getParent()?.title||"":"",subtitle:"",body:"",url:"",direction:"me",position:Math.max(-1,...(parent?children():rows()).map(r=>r.position))+1,published:false});
 function syncPhone(){if(state.screen==="app")render()}
 function openBulkPhotos(albumId=null){
  if(selected!=="photos"||!admin||saving||bulkBusy)return;
  const dialog=document.createElement("dialog");dialog.className="ammar-bulk-dialog";dialog.dataset.theme=darkMode?"dark":"light";
  dialog.innerHTML='<div class="aw-bulk-head"><div><h2>Bulk Upload Photos</h2><p>Choose up to 30 images at once. Original proportions are preserved.</p></div><button type="button" class="aw-button" data-bulk="close" aria-label="Close">×</button></div><div class="aw-bulk-options"><label class="aw-button aw-bulk-picker">＋ Select photos<input type="file" accept="image/*" multiple hidden></label><label>Album <select name="album"><option value="">Library only</option>'+galleryAlbums(allRows).filter(r=>r.app==="photos").map(r=>'<option value="'+E(r.id)+'" '+(r.id===albumId?"selected":"")+'>'+E(r.title)+'</option>').join("")+'</select></label><label>Visibility <select name="visibility"><option value="draft">Save as drafts</option><option value="published">Publish all</option></select></label></div><p class="aw-bulk-hint" role="status">No photos selected.</p><div class="aw-bulk-list"></div><div class="aw-bulk-footer"><button type="button" class="aw-button" data-bulk="close">Done</button><button type="button" class="aw-primary" data-bulk="start" disabled>Upload photos</button></div>';
  document.body.append(dialog);
  const picker=dialog.querySelector('input[type="file"]'),visibility=dialog.querySelector('[name="visibility"]'),albumChoice=dialog.querySelector('[name="album"]'),list=dialog.querySelector(".aw-bulk-list"),hint=dialog.querySelector(".aw-bulk-hint"),start=dialog.querySelector('[data-bulk="start"]');
  let items=[],running=false,started=false;
  function refresh(){
   const done=items.filter(x=>x.status==="saved").length,failed=items.filter(x=>x.status==="failed").length;
   list.innerHTML=items.map(x=>'<div class="aw-bulk-row"><img src="'+E(x.preview)+'" alt=""><div><strong>'+E(x.file.name)+'</strong><small>'+E(x.status==="saved"?"Saved":x.status==="failed"?"Failed: "+x.error:x.status==="uploading"?"Uploading…":"Ready")+'</small></div>'+(!started?'<button type="button" class="aw-button" data-bulk="remove" data-id="'+x.id+'" aria-label="Remove photo">×</button>':"")+'</div>').join("");
   hint.textContent=items.length?done+" of "+items.length+" saved"+(failed?" · "+failed+" failed":"")+(running?" · Uploading…":""):"No photos selected.";
   picker.disabled=running||started;visibility.disabled=running||started;albumChoice.disabled=running||started;start.disabled=running||!items.some(x=>x.status==="ready"||x.status==="failed");
   start.textContent=running?"Uploading…":failed?"Retry failed photos":"Upload "+(items.length||"")+" photos";
   for(const b of dialog.querySelectorAll('[data-bulk="close"]'))b.disabled=running;
  }
  function close(){
   if(running)return;
   if(started&&items.some(x=>x.status!=="saved")&&!confirm("Some photos have not been saved. Close anyway?"))return;
   for(const x of items)URL.revokeObjectURL(x.preview);
   dialog.close();dialog.remove();bulkBusy=false;
   if(admin){show();syncPhone()}
  }
  picker.addEventListener("change",()=>{
   const files=Array.from(picker.files||[]);picker.value="";
   const room=30-items.length;
   for(const file of files.slice(0,room))items.push({id:crypto.randomUUID(),file,preview:URL.createObjectURL(file),status:"ready",url:""});
   refresh();if(files.length>room)hint.textContent="Maximum 30 photos per batch. Remaining photos were not selected.";
  });
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  dialog.addEventListener("click",async e=>{
   const b=e.target.closest("[data-bulk]");if(!b||running)return;
   if(b.dataset.bulk==="close"){close();return}
   if(b.dataset.bulk==="remove"&&!started){const x=items.find(x=>x.id===b.dataset.id);if(x)URL.revokeObjectURL(x.preview);items=items.filter(x=>x.id!==b.dataset.id);refresh();return}
   if(b.dataset.bulk!=="start"||!admin||!session)return;
   if(!started){
    if(visibility.value==="published"&&!confirm("Publish all selected photos for visitors?"))return;
    const first=Math.max(-1,...allRows.filter(r=>r.app==="photos").map(r=>Number(r.position)||0))+1;
    for(const [i,x] of items.entries()){x.position=first+i;x.published=visibility.value==="published";x.albumIds=albumChoice.value?[albumChoice.value]:[]}
    started=true;
   }
   running=true;bulkBusy=true;saving=true;refresh();
   const queue=items.filter(x=>x.status==="ready"||x.status==="failed");
   async function worker(){
    while(queue.length){
     const x=queue.shift();x.status="uploading";refresh();
     try{
      if(!admin||!session)throw Error("Sign in again.");
      if(!x.url)x.url=await media.uploadOriginal(x.file);
      const row={id:x.id,app:"photos",kind:"entry",parent_id:null,title:x.file.name.replace(/\.[^.]+$/,"").trim().slice(0,250)||"Photo",subtitle:"",body:"",url:x.url,direction:"me",position:x.position,published:x.published,album_ids:x.albumIds||[],updated_at:new Date().toISOString()};
      const result=await req(base+"?on_conflict=id",{method:"POST",body:row,prefer:"resolution=merge-duplicates,return=representation"});
      const saved=result?.find(r=>r.id===x.id);if(!saved)throw Error("Save denied.");
      if(!admin)throw Error("Session ended.");
      allRows=mergeSaved(allRows,saved);publicRows=mergeSaved(publicRows,saved,!!saved.published);x.status="saved";x.error="";
     }catch(err){x.status="failed";x.error=err.message||"Upload failed."}
     refresh();
    }
   }
   try{await Promise.all([worker(),worker()]);if(admin){preview=true;show();syncPhone();if(items.some(x=>x.status==="saved"&&x.published))void media.hydrate(publicRows).then(()=>syncPhone()).catch(()=>{})}}finally{running=false;bulkBusy=false;saving=false;refresh()}
  });
  dialog.showModal();refresh();
 }
 let gallerySection="library",galleryAlbum=null;
 function galleryWorkspace(){
  const photos=galleryPhotos(rows()),albums=galleryAlbums(rows()),album=albums.find(r=>r.id===galleryAlbum),list=album?photosInAlbum(rows(),album.id):photos;
  const tabs='<div class="aw-gallery-tabs">'+A("gallery-library","Library · "+photos.length,gallerySection==="library"?'aria-pressed="true"':"")+A("gallery-albums","Albums · "+albums.length,gallerySection==="albums"?'aria-pressed="true"':"")+'</div>';
  const heading='<div class="aw-section-head"><h2>'+E(album?album.title:gallerySection==="albums"?"My Albums":"Photos")+'</h2><div class="aw-gallery-actions">'+(album?A("gallery-albums","Back to albums")+A("edit-album","Manage album",'data-id="'+E(album.id)+'"')+A("bulk-photos","＋ Bulk upload"):gallerySection==="albums"?A("new-album","＋ New album"):A("new","＋ Add photo")+A("bulk-photos","＋ Bulk upload")+A("new-album","＋ New album"))+'</div></div>';
  if(gallerySection==="albums"&&!album)return tabs+heading+'<div class="aw-gallery-album-grid">'+albums.map(r=>{const members=photosInAlbum(rows(),r.id),cover=members.find(x=>mediaUrl(x.url));return '<button type="button" class="aw-gallery-album" data-aw="open-album" '+attrs(r)+'><div class="aw-gallery-cover">'+(cover?'<img src="'+E(mediaUrl(cover.url))+'" alt="">':'<span>▧</span>')+'</div><strong>'+E(r.title)+'</strong><small>'+members.length+' photos · '+(r.published?"Published":"Draft")+'</small></button>'}).join("")+'</div>'+(albums.length?"":'<p class="aw-muted">Create your first album and organize photos without duplicating files.</p>');
  return tabs+heading+'<div class="aw-list">'+list.map(r=>'<button type="button" data-aw="edit" '+attrs(r)+' class="aw-list-row">'+img(r)+'<span><strong>'+E(r.title)+'</strong><small>'+E(albums.filter(a=>r.album_ids?.includes(a.id)).map(a=>a.title).join(", ")||r.subtitle||"Library")+'</small></span>'+mark(r)+'</button>').join("")+'</div>'+(list.length?"":'<p class="aw-muted">No photos in this collection yet.</p>');
 }
 function openAlbumEditor(id){
  const existing=galleryAlbums(rows()).find(r=>r.id===id),photos=galleryPhotos(rows()),chosen=new Set(existing?photosInAlbum(rows(),existing.id).map(r=>r.id):[]);
  const dialog=document.createElement("dialog");dialog.className="ammar-bulk-dialog ammar-album-dialog";dialog.dataset.theme=darkMode?"dark":"light";
  dialog.innerHTML='<form class="aw-album-form"><div class="aw-bulk-head"><div><h2>'+E(existing?"Manage album":"New album")+'</h2><p>Choose photos from your Library. A photo can belong to multiple albums.</p></div><button type="button" data-album="close" aria-label="Close">×</button></div><label>Album name<input name="title" maxlength="250" required value="'+E(existing?.title||"")+'" placeholder="Our memories"></label><label class="aw-album-publish"><input type="checkbox" name="published" '+(existing?.published?"checked":"")+'> Publish album for visitors</label><p class="aw-bulk-hint">Only published photos appear to visitors. Adding a draft photo does not publish it.</p><div class="aw-album-select-head"><strong class="aw-album-count"></strong><button type="button" data-album="select-all">Select all</button><button type="button" data-album="clear-all">Clear</button></div><div class="aw-album-select-grid">'+photos.map(r=>'<label class="aw-album-choice">'+(mediaUrl(r.url)?'<img src="'+E(mediaUrl(r.url))+'" alt="" loading="lazy">':'<span class="aw-album-placeholder">▧</span>')+'<input type="checkbox" name="photo" value="'+E(r.id)+'" '+(chosen.has(r.id)?"checked":"")+'><span>'+E(r.title)+'</span><small>'+ (r.published?"Published":"Draft")+'</small></label>').join("")+'</div><p class="aw-album-status" role="status"></p><div class="aw-bulk-footer">'+(existing?'<button type="button" data-album="delete">Delete album</button>':"")+'<button type="button" data-album="close">Cancel</button><button type="submit" class="aw-primary">Save album</button></div></form>';
  document.body.append(dialog);
  const form=dialog.querySelector("form"),status=dialog.querySelector(".aw-album-status");let running=false,albumId=existing?.id||crypto.randomUUID();
  const count=()=>{dialog.querySelector(".aw-album-count").textContent=form.querySelectorAll('[name="photo"]:checked').length+" selected"};
  const close=()=>{if(!running){dialog.close();dialog.remove()}};
  function busy(v){running=v;bulkBusy=v;saving=v;for(const el of form.elements)el.disabled=v}
  function openSavedAlbum(id){gallerySection="albums";galleryAlbum=id;preview=true;openApp("photos");state.view=id?"ammar-album":"ammar-albums";state.ammarAlbum=id;show();syncPhone()}
  dialog.addEventListener("change",count);
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  dialog.addEventListener("click",async e=>{
   const btn=e.target.closest("[data-album]");if(!btn||running)return;const action=btn.dataset.album;
   if(action==="close"){close();return}
   if(action==="select-all"||action==="clear-all"){for(const c of form.querySelectorAll('[name="photo"]'))c.checked=action==="select-all";count();return}
   if(action==="delete"&&existing&&confirm("Delete this album? All photos will remain in Library.")){
    busy(true);status.textContent="Deleting album…";
    try{const result=await req(base+"?id=eq."+encodeURIComponent(existing.id)+"&app=eq.photos&kind=eq.album",{method:"DELETE",prefer:"return=representation"});if(!result?.length)throw Error("Delete denied.");await loadAdmin();await loadPublic();busy(false);close();openSavedAlbum(null)}catch(err){status.textContent=err.message;busy(false)}
   }
  });
  form.addEventListener("submit",async e=>{
   e.preventDefault();if(running||!admin||!session)return;const fd=new FormData(form),title=String(fd.get("title")||"").trim(),published=fd.has("published"),ids=fd.getAll("photo");
   if(!title){status.textContent="Enter an album name.";return}
   if(published&&!existing?.published&&!confirm("Publish this album? Only published photos will be visible."))return;
   busy(true);status.textContent="Saving album…";
   try{
    const row={id:albumId,app:"photos",kind:"album",parent_id:null,title,subtitle:"",body:"",url:"",direction:"me",published,position:existing?.position??Math.max(-1,...galleryAlbums(rows()).map(r=>r.position))+1,updated_at:new Date().toISOString()};
    const result=await req(base+"?on_conflict=id",{method:"POST",body:row,prefer:"resolution=merge-duplicates,return=representation"});
    const saved=result?.find(r=>r.id===albumId);if(!saved)throw Error("Save denied.");
    allRows=mergeSaved(allRows,saved);publicRows=mergeSaved(publicRows,saved,published);
    const changed=await req("/rest/v1/rpc/ammar_set_album_photos",{method:"POST",body:{p_album:albumId,p_photos:ids}});
    if(!Array.isArray(changed))throw Error("Could not save photo selection.");
    for(const photo of changed){allRows=mergeSaved(allRows,photo);publicRows=mergeSaved(publicRows,photo,!!photo.published)}
    busy(false);close();openSavedAlbum(albumId);
   }catch(err){status.textContent=err.message;busy(false)}
  });
  dialog.showModal();count();
 }

 function show(){
  const visible=admin&&mq.matches;
  panel.hidden=!visible;document.body.classList.toggle("ammar-desktop-editor",visible);panel.dataset.theme=darkMode?"dark":"light";
  if(!visible)return;
  const draftCount=savedDrafts().length;
  const canPost=!!draftCount&&!saving&&!bulkBusy&&!pendingSends.size&&!draft;
  const head='<header class="aw-header"><div><span class="aw-eyebrow">OWNER WORKSPACE</span><h1>Make it yours.</h1></div>'+A("logout","Sign out")+'</header><div class="aw-toolbar">'+A("home","Apps")+(selected?'<span> / '+E(titles[selected])+'</span>':"")+'<label class="aw-preview"><input type="checkbox" data-aw-preview '+(preview?"checked":"")+'> Preview drafts</label></div><div class="aw-post-all"><button type="button" class="aw-primary" data-aw="post-all-drafts" '+(canPost?"":"disabled")+'><span>Post All Drafts</span><span class="aw-post-count">'+draftCount+'</span></button><small class="aw-muted">All apps · saved drafts only</small><p class="aw-post-status" role="status">'+E(globalPostStatus)+'</p></div>';
  let html="";
  if(!selected){
   html='<p class="aw-muted">Select an app to edit its contents. Your phone on the left is a live preview.</p>'+groups.map(([name,apps])=>'<section class="aw-category"><h2>'+E(name)+'</h2><div class="aw-grid">'+apps.map(id=>'<button type="button" class="aw-tile" data-aw="app" data-app-id="'+id+'">'+(id==="letterboxd"?'<span class="app-icon icon-letterboxd">'+lbLogo+'</span><span class="app-name">Letterboxd</span>':appIcon({id,label:titles[id]}).replace(/^<button[^>]*>/,"") .replace(/<\/button>$/,"")).replace(/\sid="cal-icon-(?:day|number)"/g,"")+'<small>'+(id==='settings'?'Wallpaper & Appearance':allRows.filter(r=>r.app===id&&!r.parent_id).length+' entries')+'</small></button>').join("")+'</div></section>').join("");
  }else if(selected==="settings"){html=appearanceForm(appearancePreview||appearance)+pinForm()}else if(draft){
   const d=draft,kind=d.kind||"entry",msg=kind==="message",post=kind==="post";
   html='<div class="aw-section-head"><h2>'+E(d.id?"Edit "+kind:"New "+kind)+'</h2>'+A("cancel","Cancel")+'</div><form id="aw-entry" class="ammar-form aw-form">'+(msg||post?'<p class="aw-muted">'+E(getParent()?.title||d.title)+'</p>':field("title",kind==="thread"?"Contact name":kind==="account"?"Instagram username":selected==="music"?"Song title":"Title",d.title,"text",true))+
   (msg?'<label>Sender<select name="direction"><option value="me" '+(d.direction==="me"?"selected":"")+'>Ammar · blue bubble</option><option value="them" '+(d.direction==="them"?"selected":"")+'>'+E(getParent()?.title||"Contact")+' · gray bubble</option></select></label>':"")+
   (msg?replyField(d):"")+field("subtitle",kind==="account"?"Display name":kind==="thread"?"Contact description":selected==="music"?"Artist":"Date / time / subtitle",d.subtitle)+
   textfield("body",kind==="account"?"Bio":msg?"Message":post?"Caption":kind==="thread"?"About contact":selected==="letterboxd"?"Personal note / review":"Content",d.body)+
   field("url",["thread","account"].includes(kind)?"Profile photo URL":msg?"Image attachment URL":selected==="letterboxd"?"Poster image URL":selected==="music"?"Song link (Spotify or Apple Music)":post||selected==="photos"?"Image URL":"Media / link URL",d.url,"url")+(selected==="music"?'<small class="aw-muted">Paste a Spotify track link or Apple Music song link. The official player appears inside AppMus; preview availability depends on the service.</small>':"")+(selected==="letterboxd"?lbFields(d):"")+
   (kind==="thread"?'<label>Chat playback<select name="playback_mode"><option value="manual" '+(d.playback_mode!=="automatic"?"selected":"")+'>Manual chat · show all messages</option><option value="automatic" '+(d.playback_mode==="automatic"?"selected":"")+'>Automatic chat · animated conversation</option></select></label><label>Message type<select name="chat_transport"><option value="imessage" '+(d.chat_transport!=="sms"?"selected":"")+'>iMessage · blue</option><option value="sms" '+(d.chat_transport==="sms"?"selected":"")+'>SMS · green</option></select></label>'+field("chat_wallpaper","Conversation wallpaper URL",d.chat_wallpaper||"","url")+'<small class="aw-muted">Leave empty for the native plain background.</small>':"")+field("position","Display order",d.position,"number",true)+(msg||kind==="thread"?'<small class="aw-muted">Publishing is managed from the conversation. Edits keep the current visibility.</small>':'<label class="ammar-check"><input type="checkbox" name="published" '+(d.published?"checked":"")+'> Publish for visitors</label><small class="aw-muted">Drafts are private. Published content is public.</small>')+'<button class="aw-primary" type="submit" '+(saving?"disabled":"")+'>Save changes</button></form>'+(d.id?A("delete","Delete entry",'class="aw-danger"'):"");
  }else if(selected==="photos"){html=galleryWorkspace()}else if(isSpecial()){
   const p=getParent();
   if(p){
    const list=children();
    html='<div class="aw-section-head"><div class="aw-person">'+img(p)+'<div><h2>'+E(p.title)+'</h2><small>'+E(p.subtitle)+'</small></div></div>'+A("parent-edit","Edit profile")+A("root","Back")+'</div>';
    if(selected==="messages"){
     const pending=list.filter(r=>!r.published).length;
     html+='<div class="aw-chat-publish"><div><strong>Chat playback</strong><small>'+(p.playback_mode==="automatic"?"Animated typing and scripted messages":"All messages visible immediately")+'</small></div><div class="aw-chat-publish-actions">'+A("toggle-playback",p.playback_mode==="automatic"?"Switch to Manual":"Switch to Automatic")+(p.playback_mode==="automatic"?A("preview-playback","Replay preview"):"")+'</div></div>';
     html+='<div class="aw-chat-publish"><div><strong>'+ (autoPublish()?"Auto Publish is on":"Draft mode")+'</strong><small>'+pending+' draft'+(pending===1?"":"s")+' · '+list.filter(r=>r.published).length+' published</small></div><div class="aw-chat-publish-actions">'+(!p.published||pending?'<button type="button" class="aw-primary" data-aw="publish-chat">Publish all'+(pending?' ('+pending+')':'')+'</button>':"")+A(autoPublish()?"pause-chat":"auto-chat",autoPublish()?"Pause auto publish":"Enable auto publish")+(pending?A("delete-drafts","Delete drafts"):"")+'</div></div><div class="aw-chat">'+(list.length?list.map(r=>'<div class="aw-msg-row '+(r.direction==="me"?"me":"them")+(pendingSends.has(r.id)?" aw-msg-pending":"")+(pendingSends.get(r.id)?.status==="failed"?" aw-msg-failed":"")+'" data-message-id="'+E(r.id)+'"><button type="button" data-aw="edit" '+attrs(r)+' class="aw-bubble '+(r.direction==="me"?"me":"them")+'" '+(pendingSends.has(r.id)?"disabled":"")+'>'+(mediaUrl(r.url)?'<img src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':"")+(r.reply_to&&list.some(x=>x.id===r.reply_to)?'<small class="aw-reply-preview">↪ '+E(replySnippet(list.find(x=>x.id===r.reply_to)))+'</small>':"")+'<span>'+E(r.body)+'</span><small class="aw-msg-status">'+E((r.subtitle?r.subtitle+" · ":"")+sendStatus(r))+'</small></button><button class="aw-msg-retry" type="button" data-aw="retry-send" '+attrs(r)+' '+(pendingSends.get(r.id)?.status==="failed"?"":"hidden")+'>Retry</button><button class="aw-msg-delete" type="button" data-aw="delete-message" '+attrs(r)+' '+(pendingSends.has(r.id)&&pendingSends.get(r.id).status!=="failed"?"disabled":"")+' aria-label="Delete message" title="Delete message">×</button></div>').join(""):'<p class="aw-muted">Start your conversation below.</p>')+'</div><p class="aw-send-status aw-muted" role="status"></p><form id="aw-compose" class="aw-compose"><div class="aw-compose-top"><label>Send as <select name="direction"><option value="me">Ammar →</option><option value="them">'+E(p.title)+' ←</option></select></label><input name="subtitle" placeholder="Date / time"><span class="aw-state">'+(autoPublish()?"Auto publish":"Saving as draft")+'</span></div>'+replyField(newDraft("message"))+'<div class="aw-compose-bottom"><textarea name="body" placeholder="iMessage" rows="2"></textarea><button class="aw-primary" type="submit" aria-label="Send message" '+(saving?"disabled":"")+'>↑</button></div><input name="url" type="url" placeholder="Optional image URL"></form>';
    }else{
     html+=A("new-post","＋ New post")+'<div class="aw-post-grid">'+list.map(r=>'<button type="button" data-aw="edit" '+attrs(r)+'>'+ (mediaUrl(r.url)?'<img src="'+E(mediaUrl(r.url))+'" alt="" referrerpolicy="no-referrer">':"")+'<p>'+E(r.body||r.subtitle||"Post")+'</p>'+mark(r)+'</button>').join("")+'</div>'+(list.length?"":'<p class="aw-muted">No posts yet.</p>');
    }
   }else{
    html='<div class="aw-section-head"><h2>'+E(selected==="messages"?"Messages":"Instagram accounts")+'</h2>'+A("new-root",selected==="messages"?"✎ New chat":"＋ Add account")+'</div><div class="aw-list">'+roots().map(r=>'<button type="button" class="aw-list-row" data-aw="parent" '+attrs(r)+'>'+img(r)+'<span><strong>'+E(r.title)+'</strong><small>'+E(r.subtitle||"")+'</small></span>'+mark(r)+'</button>').join("")+'</div>';
    const legacy=rows().filter(r=>r.kind==="entry");
    if(legacy.length)html+='<h3>Existing entries</h3><div class="aw-list">'+legacy.map(r=>'<button type="button" data-aw="edit" '+attrs(r)+' class="aw-list-row"><span>'+E(r.title)+'</span>'+mark(r)+'</button>').join("")+'</div>';
   }
  }else{
   html='<div class="aw-section-head"><h2>'+E(titles[selected])+'</h2>'+A("new",selected==="photos"?"＋ Add photo":selected==="letterboxd"?"＋ Add film":"＋ Add content")+(selected==="photos"?A("bulk-photos","＋ Bulk upload"):"")+'</div><div class="aw-list">'+rows().map(r=>'<button type="button" data-aw="edit" '+attrs(r)+' class="aw-list-row">'+(selected==="photos"||selected==="letterboxd"?img(r):"")+'<span><strong>'+E(r.title)+'</strong><small>'+E(r.subtitle||r.body.slice(0,100))+'</small></span>'+mark(r)+'</button>').join("")+'</div>'+(rows().length?"":'<p class="aw-muted">Nothing here yet. Add your first entry.</p>');
  }
  panel.innerHTML=head+(error?'<p class="aw-error" role="status">'+E(error)+'</p>':"")+'<div class="aw-content">'+html+'</div>';
  pendingNotice();
  const form=panel.querySelector("#aw-appearance,#aw-entry,#aw-compose");
  if(form){if(form.id==="aw-appearance"){media.attach(form,form.elements.lock,"wallpaper");media.attach(form,form.elements.home,"wallpaper")}else if(form.id==="aw-compose"){media.attach(form,form.elements.url,"gallery")}else if(draft){const kind=draft.kind;const cropKind=["thread","account"].includes(kind)||selected==="about"?"avatar":kind==="post"?"post":kind==="message"||selected==="photos"||selected==="messages"||selected==="instagram"||selected==="letterboxd"?"gallery":null;if(cropKind)media.attach(form,form.elements.url,cropKind);if(kind==="thread"&&form.elements.chat_wallpaper)media.attach(form,form.elements.chat_wallpaper,"wallpaper")}}

 }
 async function persist(d,skipConfirm=false){
  if(!admin||!session)throw Error("Sign in first.");
  if(!d.title?.trim())throw Error("Title is required.");
  if(d.url&&!safeUrl(d.url))throw Error("Use an HTTPS URL.");
  if(d.kind==="message"&&!d.body.trim()&&!d.url)throw Error("Enter a message or image URL.");
  if(d.kind==="post"&&!d.url)throw Error("An image URL is required.");
  if(d.published&&d.parent_id&&!allRows.find(r=>r.id===d.parent_id)?.published)throw Error("Publish the parent account or conversation first.");
  if(!d.published&&d.id&&allRows.some(r=>r.parent_id===d.id&&r.published))throw Error("Unpublish its messages or posts first.");
  if(d.published&&!skipConfirm&&!allRows.find(r=>r.id===d.id)?.published&&!confirm("Publish this content publicly?"))return false;
  const {id,created_at,updated_at,...data}=d;
  const res=await req(base+(id?"?id=eq."+encodeURIComponent(id):""),{method:id?"PATCH":"POST",body:{...data,updated_at:new Date().toISOString()},prefer:"return=representation"});
  if(!res?.length)throw Error("Save denied.");
  // PostgREST returns the saved row. Chat saves need not reload the entire archive.
  const saved=res[0];
  if(saved.app==="messages"&&saved.kind==="message"){
   const merge=(rows,row,visible=true)=>{
    const next=rows.filter(r=>r.id!==row.id);
    if(visible)next.push(row);
    return next.sort((a,b)=>Number(a.position)-Number(b.position)||String(a.created_at||"").localeCompare(String(b.created_at||""))||String(a.id).localeCompare(String(b.id)));
   };
   allRows=merge(allRows,saved);
   publicRows=merge(publicRows,saved,!!saved.published);
   // Cropped uploads are already cached for the owner. Only hydrate missing
   // media when an image is involved; no blocking full-archive reload for text.
   if(saved.url){
    await media.hydrate([saved],true);
    if(saved.published)await media.hydrate(publicRows);
   }
   return saved;
  }
  await loadAdmin();await loadPublic();return saved;
 }
 panel.addEventListener("click",async e=>{
  const b=e.target.closest("[data-aw]");if(!b||!admin||saving)return;
  const a=b.dataset.aw;error="";
  if(a==="retry-send"){const q=pendingSends.get(b.dataset.id);if(q?.status==="failed")void saveQueued(q);return}
  if(a==="delete-message"&&pendingSends.has(b.dataset.id)){
   const q=pendingSends.get(b.dataset.id);if(q.status!=="failed"||!confirm("Remove this unsaved message?"))return;
   q.status="removing";updatePendingRow(q.row.id);
   try{await req(base+"?id=eq."+encodeURIComponent(q.row.id)+"&kind=eq.message",{method:"DELETE",prefer:"return=representation"});pendingSends.delete(q.row.id);const values=rememberComposer();refreshChat(values)}catch(err){q.status="failed";q.error=err.message;updatePendingRow(q.row.id)}return;
  }
  if(pendingSends.size){const node=panel.querySelector(".aw-send-status");if(node){node.textContent="Finish saving or retry failed messages before changing chat settings.";node.classList.add("aw-send-error")}return}
  if(a==="post-all-drafts"){
   if(!session||draft||bulkBusy||pendingSends.size)return;
   const values=rememberComposer();saving=true;bulkBusy=true;b.disabled=true;
   let applied=false;
   try{
    const fresh=await fetchAllEntries("&published=eq.false&app=neq.settings");
    if(!fresh.length){globalPostStatus="All caught up. No saved drafts.";await loadAdmin();return}
    const counts=new Map();
    for(const r of fresh)counts.set(r.app,(counts.get(r.app)||0)+1);
    const breakdown=Array.from(counts,([app,n])=>(titles[app]||app)+": "+n).join("\n");
    if(!confirm("Post all "+fresh.length+" saved drafts across every app?\n\n"+breakdown+"\n\nThey will become public to anyone with the site link or API access. Unsaved content is not included. Continue?"))return;
    const result=await req(base+"?published=eq.false&app=neq.settings",{method:"PATCH",body:{published:true,updated_at:new Date().toISOString()},prefer:"return=minimal"});
    applied=true;
    await loadAdmin();await loadPublic();
    const remaining=savedDrafts().length;
    if(loadError)globalPostStatus="Publication saved. Public preview refresh failed; reload the website.";
    else globalPostStatus=remaining?("Posted saved drafts. "+remaining+" draft(s) remain; refresh and check."):"All drafts posted successfully.";
   }catch(err){globalPostStatus=(applied?"Publication saved, but refresh failed. Reload to verify. ":"Could not post drafts. ")+err.message}
   finally{saving=false;bulkBusy=false;refreshChat(values)}
   return;
  }
  if(a==="bulk-photos"){openBulkPhotos(galleryAlbum);return}
  if(a==="new-album"||a==="edit-album"){openAlbumEditor(a==="edit-album"?b.dataset.id:null);return}
  if(["gallery-library","gallery-albums","open-album"].includes(a)){
   gallerySection=a==="gallery-library"?"library":"albums";galleryAlbum=a==="open-album"?b.dataset.id:null;preview=true;openApp("photos");state.ammarAlbum=galleryAlbum;state.view=galleryAlbum?"ammar-album":gallerySection==="albums"?"ammar-albums":null;show();syncPhone();return
  }
  if(a==="toggle-playback"||a==="preview-playback"){
   const p=getParent();if(selected!=="messages"||!p)return;const values=rememberComposer();
   if(a==="toggle-playback"){saving=true;b.disabled=true;try{const result=await req(base+"?id=eq."+encodeURIComponent(p.id)+"&kind=eq.thread",{method:"PATCH",body:{playback_mode:p.playback_mode==="automatic"?"manual":"automatic",updated_at:new Date().toISOString()},prefer:"return=representation"});if(!result?.length)throw Error("Save denied.");await loadAdmin();await loadPublic()}catch(err){error=err.message}finally{saving=false;b.disabled=false}}
   preview=true;playedChats.delete("owner:"+parent);openApp("messages");state.thread=parent;state.view="ammar-thread";refreshChat(values);return;
  }
  if(["publish-chat","auto-chat","pause-chat","delete-message","delete-drafts"].includes(a)){
   if(selected!=="messages"||!parent||!getParent())return;
   const values=rememberComposer(), p=getParent(), pending=children().filter(r=>!r.published);
   if(a==="pause-chat"){setAuto(false);refreshChat(values);return}
   if(a==="auto-chat"&&p.published&&!pending.length){if(!confirm("Enable auto publish? New messages will be visible to visitors immediately."))return;setAuto(true);refreshChat(values);return}
   if(a==="publish-chat"||a==="auto-chat"){if(!confirm("Publish this conversation and all its drafts? New messages will also publish automatically until paused."))return}
   if(a==="delete-drafts"&&(!pending.length||!confirm("Delete all "+pending.length+" draft messages? Published messages will be kept.")))return;
   const target=a==="delete-message"?children().find(r=>r.id===b.dataset.id):null;
   if(a==="delete-message"&&(!target||!confirm("Delete this "+(target.published?"published":"draft")+" message?")))return;
   saving=true;b.disabled=true;
   try{
    if(a==="publish-chat"||a==="auto-chat"){
     const result=await req(base+"?app=eq.messages&or=(id.eq."+encodeURIComponent(parent)+",and(parent_id.eq."+encodeURIComponent(parent)+",kind.eq.message))",{method:"PATCH",body:{published:true,updated_at:new Date().toISOString()},prefer:"return=representation"});
     if(!Array.isArray(result)||!result.some(r=>r.id===parent&&r.published))throw Error("Publish denied.");
     setAuto(true);
    }else{
     const query=base+"?app=eq.messages&kind=eq.message&parent_id=eq."+encodeURIComponent(parent)+(target?"&id=eq."+encodeURIComponent(target.id):"&published=eq.false");
     const result=await req(query,{method:"DELETE",prefer:"return=representation"});
     if(!result?.length)throw Error("No messages deleted.");
    }
    await loadAdmin();await loadPublic();
   }catch(err){error=err.message}finally{saving=false;b.disabled=false}
   refreshChat(values);return;
  }
  if(a==="test-pin"){lock();return}
  if(["preview-lock","preview-home","copy-wallpaper","reset-appearance"].includes(a)){const form=panel.querySelector("#aw-appearance");if(!form)return;try{if(a==="copy-wallpaper")form.elements.home.value=form.elements.lock.value;if(a==="reset-appearance"){form.elements.lock.value="";form.elements.home.value="";form.elements.theme.value="dark"}appearancePreview=readAppearanceForm(form);if(a==="preview-lock")lock();else if(a==="preview-home")goHome();else{applyAppearance();syncPhone()}}catch(err){const p=document.createElement("p");p.className="aw-error";p.textContent=err.message;form.prepend(p)}return}
  if(appearancePreview){appearancePreview=null;applyAppearance()}
  if(a==="logout"){preview=false;selected=null;parent=null;draft=null;await signOut();show();return}
  if(a==="home"){selected=null;parent=null;draft=null}
  if(a==="app"){selected=b.dataset.appId;parent=null;draft=null;gallerySection="library";galleryAlbum=null;openApp(selected);if(selected==="photos")state.ammarAlbum=null}
  if(a==="root"){parent=null;draft=null;openApp(selected)}
  if(a==="parent"){parent=b.dataset.id;draft=null;openApp(selected);if(selected==="messages"){preview=true;state.thread=parent;state.view="ammar-thread";render()}else if(selected==="instagram"){state.note=parent;state.view="ammar-ig-profile";render()}}
  if(a==="new"){draft=newDraft();if(selected==="photos"&&galleryAlbum)draft.album_ids=[galleryAlbum]}
  if(a==="new-root")draft=newDraft(selected==="messages"?"thread":"account");
  if(a==="new-post")draft=newDraft("post");
  if(a==="parent-edit")draft={...getParent()};
  if(a==="edit")draft={...allRows.find(r=>r.id===b.dataset.id)};
  if(a==="cancel")draft=null;
  if(a==="delete"&&draft?.id){
   if(!confirm("Delete this entry permanently?"))return;
   try{if(allRows.some(r=>r.parent_id===draft.id))throw Error("Delete the child messages or posts first.");const res=await req(base+"?id=eq."+encodeURIComponent(draft.id),{method:"DELETE",prefer:"return=representation"});if(!res?.length)throw Error("Delete denied.");if(parent===draft.id)parent=null;draft=null;await loadAdmin();await loadPublic()}catch(err){error=err.message}
  }
  show();syncPhone();
 });
 panel.addEventListener("change",e=>{if(e.target.matches("[data-aw-show-pin]")){for(const field of e.target.closest("form").querySelectorAll('[name="pin"],[name="confirm_pin"]'))field.type=e.target.checked?"text":"password";return;}if(e.target.matches("[data-aw-preview]")){preview=e.target.checked;syncPhone()}else if(e.target.closest("#aw-appearance")){const form=e.target.closest("form");if(e.target.name==="lockDateMode"){form.elements.lockDate.disabled=form.elements.lockDateMode.value!=="custom";if(!form.elements.lockDate.value)form.elements.lockDate.value=jakartaDate()}try{appearancePreview=readAppearanceForm(form);applyAppearance();syncPhone()}catch{}}});
 panel.addEventListener("submit",async e=>{
  if(e.target.id==="aw-pin"){
   e.preventDefault();if(saving||!admin||!session)return;
   const form=e.target,fd=new FormData(form),pin=String(fd.get("pin")||""),confirmPin=String(fd.get("confirm_pin")||""),out=form.querySelector("#aw-pin-status"),sb=form.querySelector('[type="submit"]');
   if(!/^\d{4}$/.test(pin)){out.textContent="Enter exactly four digits.";return}
   if(pin!==confirmPin){out.textContent="PINs do not match.";return}
   saving=true;sb.disabled=true;out.textContent="Saving…";
   try{
    const res=await req(base+"?on_conflict=id",{method:"POST",prefer:"resolution=merge-duplicates,return=representation",body:{id:PIN_ID,app:"settings",kind:"entry",title:"Lock Screen PIN",body:pin,published:true,updated_at:new Date().toISOString()}});
    if(!res?.length)throw Error("Save denied.");
    PHONE_PIN=pin;clearPasscode();await loadAdmin();await loadPublic();form.reset();
    for(const field of form.querySelectorAll('[name="pin"],[name="confirm_pin"]'))field.type="password";
    out.textContent="PIN saved. Use Test Lock Screen to try it.";
   }catch(err){out.textContent=err.message}finally{saving=false;sb.disabled=false}return;
  }

  if(e.target.id==="aw-appearance"){e.preventDefault();if(saving||!admin)return;const form=e.target;const sb=form.querySelector('[type="submit"]');saving=true;sb.disabled=true;try{const a=readAppearanceForm(form);const res=await req(base+"?on_conflict=id",{method:"POST",prefer:"resolution=merge-duplicates,return=representation",body:{id:APPEARANCE_ID,app:"settings",kind:"entry",title:"Wallpaper & Appearance",body:JSON.stringify(a),published:true,updated_at:new Date().toISOString()}});if(!res?.length)throw Error("Save denied.");appearancePreview=null;localTheme=null;await loadAdmin();await loadPublic();show();syncPhone();const p=document.createElement("p");p.className="aw-muted";p.setAttribute("role","status");p.textContent="Appearance saved for all visitors.";panel.querySelector(".aw-content").prepend(p)}catch(err){const p=document.createElement("p");p.className="aw-error";p.textContent=err.message;form.prepend(p)}finally{saving=false;sb.disabled=false}return}
  if(!["aw-entry","aw-compose"].includes(e.target.id))return;
  e.preventDefault();if(saving||!admin)return;
  const form=e.target,fd=new FormData(form),compose=form.id==="aw-compose",d=compose?newDraft("message"):{...draft};
  for(const k of ["title","subtitle","body","url","direction"])if(fd.has(k))d[k]=String(fd.get(k)).trim();
  if(fd.has("position"))d.position=Number(fd.get("position"));
  if(d.kind==="message"&&fd.has("reply_to")){
   d.reply_to=String(fd.get("reply_to")||"")||null;
   if(d.reply_to&&!allRows.some(r=>r.id===d.reply_to&&r.kind==="message"&&r.parent_id===d.parent_id&&r.id!==d.id&&Number(r.position)<Number(d.position))){const p=document.createElement("p");p.className="aw-error";p.textContent="Choose an earlier saved message in this conversation.";form.prepend(p);return}
  }
  if(d.app==="letterboxd")readFilmFields(d,fd);
  if(d.kind==="thread"&&fd.has("playback_mode"))d.playback_mode=fd.get("playback_mode")==="automatic"?"automatic":"manual";
  if(d.kind==="thread"&&fd.has("chat_transport")){d.chat_transport=fd.get("chat_transport")==="sms"?"sms":"imessage";d.chat_wallpaper=String(fd.get("chat_wallpaper")||"").trim();if(d.chat_wallpaper&&!safeUrl(d.chat_wallpaper)){error="Use an HTTPS wallpaper URL.";show();return}}
  d.published=compose?autoPublish():(d.kind==="message"||d.kind==="thread")?!!d.published:fd.has("published");
  if(compose){try{queueMessage(d,form)}catch(err){const old=form.querySelector(".aw-error");if(old)old.remove();const p=document.createElement("p");p.className="aw-error";p.textContent=err.message;form.prepend(p)}return}
  if(pendingSends.size)return;saving=true;error="";
  const sb=form.querySelector('[type="submit"]');if(sb)sb.disabled=true;
  try{const result=await persist(d,compose&&d.published);if(!result)return;if(!compose){if(["account","thread"].includes(d.kind))parent=result.id;draft=null}if(selected==="messages"&&parent){preview=true;if(state.screen==="app"&&state.app==="messages"){state.thread=parent;state.view="ammar-thread"}}show();if(compose){const next=panel.querySelector("#aw-compose");if(next){next.elements.direction.value=d.direction;next.elements.body.focus({preventScroll:true});const chat=panel.querySelector(".aw-chat");if(chat)chat.scrollTop=chat.scrollHeight}}syncPhone()}catch(err){error=err.message;const p=document.createElement("p");p.className="aw-error";p.textContent=error;form.prepend(p);if(!compose)draft=d}finally{saving=false;if(sb)sb.disabled=false;const current=panel.querySelector('[type="submit"]');if(current)current.disabled=false}
 });
 mq.addEventListener("change",()=>{if(!mq.matches){appearancePreview=null;applyAppearance();syncPhone()}show()});
 return {show,active:()=>mq.matches&&admin,preview:()=>preview&&admin&&mq.matches,pendingRows:()=>Array.from(pendingSends.values()).map(q=>q.row),hasPending:()=>pendingSends.size>0||bulkBusy,selectApp(id){if(pendingSends.size)return;selected=id;parent=null;draft=null;show()},quick(app,kind){if(pendingSends.size)return;selected=app;parent=null;draft=newDraft(kind);show()},reset(){pendingSends.clear();selected=null;parent=null;draft=null;preview=false;appearancePreview=null;applyAppearance();show()}};
}
  const work=workspace();
  document.addEventListener("click",e=>{if(e.target.closest('[data-action="dark-mode"]')){e.preventDefault();e.stopImmediatePropagation();localTheme=darkMode?"light":"dark";appearancePreview=null;applyAppearance();render();}},true);
  const amInboxStyles=document.createElement("style");amInboxStyles.id="ammar-inbox-glass-css";amInboxStyles.textContent="\n/* Messages inbox and shared glass material. No WebGL or keyboard changes. */\n#phone{--am-glass-fill:rgba(245,245,248,.75);--am-glass-rim:rgba(65,65,76,.14);--am-glass-shine:rgba(255,255,255,.8);--am-glass-ink:#141418;--am-msg-bg:#fff;--am-msg-muted:#74747b;--am-msg-line:#dedee3}\n#phone.dark-ui{--am-glass-fill:rgba(43,43,46,.78);--am-glass-rim:rgba(255,255,255,.13);--am-glass-shine:rgba(255,255,255,.09);--am-glass-ink:#f8f8fa;--am-msg-bg:#000;--am-msg-muted:#929297;--am-msg-line:#28282b}\n#phone.ammar-light-ui{--am-glass-fill:rgba(245,245,248,.75);--am-glass-rim:rgba(65,65,76,.14);--am-glass-shine:rgba(255,255,255,.8);--am-glass-ink:#141418;--am-msg-bg:#fff;--am-msg-muted:#74747b;--am-msg-line:#dedee3}\n#phone .am-shared-glass,#phone .ammar-gallery-tabs,#phone .page-head .round-action{background:var(--am-glass-fill);border:1px solid var(--am-glass-rim);box-shadow:inset 0 1px 1px var(--am-glass-shine),0 3px 10px #00000013;backdrop-filter:blur(24px) saturate(145%);-webkit-backdrop-filter:blur(24px) saturate(145%);color:var(--am-glass-ink)}\n#phone .page-head .round-action{border-radius:999px;min-width:34px;min-height:34px}\n#phone .dock,#phone .lock-shortcut,#phone .home-date-widget,#phone .home-quick-widget,#phone .mini-widget{backdrop-filter:blur(24px) saturate(150%);-webkit-backdrop-filter:blur(24px) saturate(150%);border:1px solid #ffffff30;box-shadow:inset 0 1px 1px #ffffff36,0 4px 15px #0002}\n#phone.in-app #app-screen:has(.am-msg-shell),#phone.in-app #app-screen:has(.am-msg-shell) #app-content,#phone.in-app #app-screen:has(.am-msg-shell) #app-header{background:var(--am-msg-bg)!important;color:var(--am-glass-ink)!important}\n#phone.in-app #app-screen:has(.am-msg-shell) #app-header{display:flex;justify-content:space-between;align-items:center;min-height:54px;padding:2px 20px 4px;border:0!important}\n#phone.in-app #app-content:has(.am-msg-shell){padding:0!important;overflow:hidden!important;min-height:0;position:relative}\n#phone .am-msg-shell{position:relative;height:100%;min-height:0;display:flex;flex-direction:column}\n#phone .am-msg-list{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 0 94px;scrollbar-width:none}\n#phone .am-msg-title{font-size:32px;font-weight:750;letter-spacing:-.045em;line-height:1.15;margin:2px 20px 15px;color:var(--am-glass-ink)}\n#phone .am-msg-pill,#phone .am-msg-circle{display:flex;align-items:center;justify-content:center;flex:none;height:43px;border-radius:999px;font:500 16px/1 -apple-system,BlinkMacSystemFont,\"SF Pro Text\",sans-serif;cursor:pointer}\n#phone .am-msg-pill{padding:0 17px}\n#phone .am-msg-circle{width:43px;padding:0}\n#phone .am-msg-circle svg,#phone .am-msg-search svg{width:22px;height:22px;flex:none}\n#phone .am-msg-list .threads{margin:0}\n#phone.in-app #app-screen .am-msg-list .thread{display:flex;align-items:center;position:relative;gap:12px;width:100%;padding:12px 15px 12px 27px;min-height:75px;background:transparent!important;color:var(--am-glass-ink)!important;border:0;text-align:left}\n#phone .am-msg-list .thread[hidden],#phone .am-msg-no-results[hidden]{display:none!important}\n#phone .am-msg-list .thread:after{left:85px;right:11px;height:1px;background:var(--am-msg-line)}\n#phone .am-msg-list .avatar{width:45px;height:45px;overflow:hidden;background:linear-gradient(145deg,#676577,#302b45);font-size:16px}\n#phone .am-msg-list .avatar img{width:100%;height:100%;object-fit:cover}\n#phone .am-msg-list .avatar svg{width:100%;height:100%;padding:5px 3px 0}\n#phone .am-msg-unread{position:absolute;left:8px;width:10px;height:10px;border-radius:50%;background:transparent}\n#phone .thread[data-unread=true] .am-msg-unread{background:#0a84ff}\n#phone .am-msg-list .thread-main{display:block;min-width:0;flex:1}\n#phone .am-msg-list .thread-line{gap:8px;align-items:baseline}\n#phone .am-msg-list .thread-name{font-size:15px;color:var(--am-glass-ink)!important;font-weight:650}\n#phone .am-msg-list .thread-date{font-size:12px;color:var(--am-msg-muted);max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n#phone .am-msg-list .thread-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:normal;line-height:1.28;font-size:13px;color:var(--am-msg-muted);margin-top:2px}\n#phone .am-msg-list .thread-arrow{font-size:20px;color:var(--am-msg-muted);align-self:flex-start;margin-top:1px;opacity:.6}\n#phone .am-msg-bottom{position:absolute;left:24px;right:17px;bottom:28px;display:flex;gap:10px;align-items:center;z-index:4}\n#phone .am-msg-search{min-width:0;flex:1;display:flex;gap:9px;align-items:center;height:48px;border-radius:999px;padding:0 14px}\n#phone .am-msg-search input{font:inherit;font-size:16px;background:none;border:0;outline:none;color:var(--am-glass-ink);width:100%;min-width:0;flex:1}\n#phone .am-msg-search input::placeholder{color:var(--am-msg-muted)}\n#phone .am-msg-search button{display:grid;place-items:center;background:none;border:0;padding:0;color:inherit;cursor:pointer}\n#phone .am-msg-search button svg{width:19px;height:19px}\n#phone .am-msg-bottom .am-msg-circle{width:48px;height:48px}\n#phone .am-msg-menu{position:absolute;top:0;left:20px;z-index:6;min-width:172px;border-radius:18px;overflow:hidden;padding:5px}\n#phone .am-msg-filter-menu{left:auto;right:20px}\n#phone .am-msg-menu button{display:block;text-align:left;background:none;border:0;color:inherit;padding:12px 10px;width:100%;font:inherit;cursor:pointer}\n#phone .am-msg-menu button+button{border-top:1px solid var(--am-msg-line)}\n#phone .am-msg-no-results{text-align:center;color:var(--am-msg-muted);font-size:14px;margin:30px 20px}\n#phone .ammar-gallery-tabs{margin:4px 14px 24px;border-radius:26px;padding:9px 12px}\n@media(max-width:360px){#phone .am-msg-list .thread{gap:9px;padding-right:10px}#phone .am-msg-list .avatar{width:41px;height:41px}#phone .am-msg-bottom{left:14px;right:14px}}\n";document.head.appendChild(amInboxStyles);
  let pendingPlayback=null;
  render=function(){
    stopPlayback();pendingPlayback=null;
    if(state.screen!=="app")return;
    if(state.app==="roblox"){renderObby();return}
    stopObby();
    if(state.app==="calculator"){origRender();return}
    const rows=displayRows(state.app);
    const result=state.app==="settings"?settings():state.app==="messages"?messages(rows):state.app==="photos"?photoMarkup(rows):state.app==="instagram"?instagram(rows):state.app==="letterboxd"?letterboxd(rows):entryList(state.app,rows);
    frame(...result);if(state.app==="photos"&&state.view==="ammar-detail")attachPhotoSwipe();if(pendingPlayback)schedulePlayback(pendingPlayback);
  };
  back=function(){
    stopPlayback();
    if(state.app==="photos"){
     if(state.view==="ammar-detail"){state.view=state.ammarAlbum?"ammar-album":null;state.note=null;return render()}
     if(state.view==="ammar-album"){state.ammarAlbum=null;state.view="ammar-albums";return render()}
     if(state.view==="ammar-albums"){state.view=null;state.ammarAlbum=null;return goHome()}
    }
    if(state.view==="ammar-edit"){editing=null;state.view="ammar-admin";notice="";return render()}
    if(["ammar-login","ammar-admin","ammar-thread","ammar-detail","ammar-ig-profile"].includes(state.view)){state.view=null;state.note=null;state.thread=null;notice="";return render()}
    return origBack();
  };
  async function signOut(){
    if(work.hasPending()){notice="Finish saving or retry failed messages before signing out.";return}
    if(refreshTask)try{await refreshTask}catch{};let old=session;if(old)try{old=await ensureFreshSession()}catch{};session=null;admin=false;allRows=[];editing=null;forgetSession();media.clearOwner();
    if(old)try{await req("/auth/v1/logout?scope=local",{method:"POST",token:old.access_token})}catch{}
    state.view=null;notice="Signed out.";work.reset();render();
  }
  document.addEventListener("click",async e=>{
    const el=e.target.closest("[data-ammar]");if(!el)return;
    const a=el.dataset.ammar;notice="";
    if(a==="msg-edit"||a==="msg-filter"){const menu=a==="msg-edit"?"edit":"filter";messageListMenu=messageListMenu===menu?"":menu;render();return}
    if(a==="msg-filter-all"||a==="msg-filter-unread"){messageListFilter=a==="msg-filter-all"?"all":"unread";messageListMenu="";render();return}
    if(a==="msg-read-all"){document.querySelectorAll(".am-msg-list .thread").forEach(row=>markListRead(row.dataset.name,row.dataset.readKey));messageListMenu="";render();return}
    if(a==="msg-mic"){showToast("Voice search is not available in this simulated phone.");return}
    if(a==="thread"){markListRead(el.dataset.name,el.dataset.readKey||"");messageListMenu=""}
    if(a==="reply-jump"){
      if(playbackContext&&!playbackContext.p.paused&&playbackContext.p.count<playbackContext.items.length){playbackContext.p.paused=true;render()}
      const scroll=$("chat-scroll"),row=Array.from(scroll?.querySelectorAll("[data-chat-id]")||[]).find(n=>n.dataset.chatId===el.dataset.id);
      if(row){const y=row.getBoundingClientRect().top-scroll.getBoundingClientRect().top+scroll.scrollTop;const inset=parseFloat(getComputedStyle(scroll).paddingTop)||0;scroll.scrollTo({top:Math.max(0,y-inset-12),behavior:"smooth"});row.classList.add("glass-reply-highlight");setTimeout(()=>row.classList.remove("glass-reply-highlight"),1300)}return;
    }
    if(a==="glass-attachments"){openGlassAttachments();return}
    if(a==="glass-attachment-choice"){if(el.dataset.choice==="photos"){openApp("photos")}else showToast("Preview only · this is a simulated phone");return}
    if(a==="glass-contact-info"){const r=displayRows("messages").find(r=>r.id===state.thread);showToast(r?.subtitle||"Archived conversation");return}
    if(a==="glass-video"){showToast("Video calls are not available in this simulated phone.");return}
    if(a==="chat-sound"){toggleChatAudio(el);return}
    if(["play-toggle","play-restart","play-skip"].includes(a)){const c=playbackContext;if(!c||state.thread!==c.id)return;if(a==="play-toggle")c.p.paused=!c.p.paused;else if(a==="play-restart"){c.p.count=0;c.p.paused=false}else{c.p.count=c.items.length;c.p.paused=false}render();return}
    if(a==="quick-chat"&&work.active()){work.quick("messages","thread");return}
    else if(a==="quick-ig"&&work.active()){work.quick("instagram","account");return}
    else if(a==="ig-profile"){state.note=el.dataset.id;state.view="ammar-ig-profile"}
    else if(a==="ig-home"){state.note=null;state.view=null}
    else if(a==="gallery-library"){state.ammarAlbum=null;state.view=null;state.note=null}
    else if(a==="gallery-albums"){state.ammarAlbum=null;state.view="ammar-albums";state.note=null}
    else if(a==="gallery-open-album"){state.ammarAlbum=el.dataset.id;state.view="ammar-album";state.note=null}
    else if(a==="gallery-step"){navigatePhoto(Number(el.dataset.step)===-1?-1:1);return}
    else if(a==="gallery-detail"){gallerySlide=0;if(state.view!=="ammar-album")state.ammarAlbum=null;state.note=el.dataset.id;state.view="ammar-detail"}
    else if(a==="lb-tab"){if(state.app!=="letterboxd")return;lbTab=["films","favorites","watched","watchlist"].includes(el.dataset.tab)?el.dataset.tab:"films";state.view=null;state.note=null}
    else if(a==="detail"){state.note=el.dataset.id;state.view="ammar-detail"}
    else if(a==="thread"){state.thread=el.dataset.name;state.view="ammar-thread"}
    else if(a==="login"){state.view="ammar-login"}
    else if(a==="admin"&&admin){state.view=work.active()?null:"ammar-admin";try{await loadAdmin();work.show()}catch(err){notice=err.message}}
    else if(a==="new"&&admin){editing=null;state.view="ammar-edit"}
    else if(a==="edit"&&admin){editing=allRows.find(r=>r.id===el.dataset.id);if(editing)state.view="ammar-edit"}
    else if(a==="logout"){return signOut()}
    else if(a==="delete"&&admin&&editing?.id){
      if(!confirm("Delete this entry permanently?"))return;
      try{const deleted=await req(base+"?id=eq."+encodeURIComponent(editing.id),{method:"DELETE",prefer:"return=representation"});if(!deleted?.length)throw Error("Delete denied.");editing=null;await loadAdmin();await loadPublic();state.view="ammar-admin";notice="Entry deleted."}catch(err){notice=err.message}
    }
    render();
  });
  document.addEventListener("input",e=>{if(e.target.id==="am-msg-search")filterMessageList(e.target.value)});
  document.addEventListener("change",e=>{if(e.target.id==="ammar-filter"){adminApp=e.target.value;render()}});
  document.addEventListener("submit",async e=>{
    if(!["ammar-login","ammar-entry"].includes(e.target.id))return;
    e.preventDefault();if(busy)return;const data=new FormData(e.target),form=e.target;busy=true;notice="";const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try{
      if(form.id==="ammar-login"){
        session=normalizeSession(await req("/functions/v1/ammar-phone-login",{method:"POST",token:null,body:{username:String(data.get("username")).trim(),password:String(data.get("password"))}}));
        const allowed=await req("/rest/v1/ammar_phone_admins?select=user_id");
        if(!allowed?.length){await signOut();state.view="ammar-login";throw Error("This account does not have Ammar Phone access.")}
        admin=true;rememberSession();await loadAdmin();state.view=work.active()?null:"ammar-admin";notice="Signed in.";if(work.active())goHome();work.show();
      }else{
        if(!admin||!session)throw Error("Sign in first.");
        const payload={app:String(data.get("app")),title:String(data.get("title")).trim(),subtitle:String(data.get("subtitle")),body:String(data.get("body")),url:String(data.get("url")).trim(),direction:String(data.get("direction")),position:Number(data.get("position")),published:data.has("published"),updated_at:new Date().toISOString()};
        if(!payload.title)throw Error("Title is required.");
        if(payload.url&&!safeUrl(payload.url))throw Error("Use an HTTPS link.");
        if(payload.published&&!editing?.published&&!confirm("Publish this content publicly?"))return;
        const result=await req(base+(editing?.id?"?id=eq."+encodeURIComponent(editing.id):""),{method:editing?.id?"PATCH":"POST",body:payload,prefer:"return=representation"});
        if(!result?.length)throw Error("Save denied.");
        adminApp=payload.app;editing=null;await loadAdmin();await loadPublic();state.view="ammar-admin";notice="Saved to Supabase.";
      }
    }catch(err){notice=err.message;if(form.id==="ammar-login"){session=null;admin=false;forgetSession();allRows=[];media.clearOwner();work.reset();state.view="ammar-login"}const old=form.querySelector(".ammar-status");if(old)old.remove();const p=document.createElement("p");p.className="ammar-status";p.setAttribute("role","status");p.textContent=notice;form.append(p);if(form.isConnected)return;}
    finally{busy=false;if(submit)submit.disabled=false}
    render();
  });
  if(!$("apps-grid").querySelector('[data-app="letterboxd"]'))$("apps-grid").insertAdjacentHTML("beforeend",'<button class="app-button" data-app="letterboxd" aria-label="Open Letterboxd"><span class="app-icon icon-letterboxd">'+lbLogo+'</span><span class="app-name">Letterboxd</span></button>');
  // Local Roblox-inspired game icon, no external asset required.
  if(!$("apps-grid").querySelector('[data-app="roblox"]'))$("apps-grid").insertAdjacentHTML("beforeend",'<button class="app-button" data-app="roblox" aria-label="Open Roblox"><span class="app-icon icon-roblox"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#f5f5f7" fill-rule="evenodd" d="M13 3 61 13 51 61 3 51Zm12 22-3 14 14 3 3-14Z"/></svg></span><span class="app-name">Roblox</span></button>');
  // Keep the original device shell and icons, but isolate old AU content and local browser state.
  notes=[];threads=[];letters=[];photoItems.splice(0);nakulaPlaylist.splice(0);
  const refreshClock=()=>{nakulaStoryMinutes=Math.floor((Date.now()-nakulaStoryEpoch)/60000);now();applyLockDate()};
  applyAppearance();refreshClock();setInterval(refreshClock,15000);
  window.addEventListener("online",()=>refreshPublishedWallpaper());
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&[appearance.lock,appearance.home].some(source=>source&&!wallpaperReady.has(source)))refreshPublishedWallpaper()});
  (async()=>{await loadPublic();const restored=await restoreOwner();if(!restored&&new URLSearchParams(location.search).get("admin")==="1"){unlock();openApp("settings");state.view="ammar-login";render()}})();
  setInterval(()=>{if(admin&&session&&document.visibilityState==="visible")ensureFreshSession().catch(()=>{})},30000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&admin&&session)ensureFreshSession().catch(()=>{})});
})("https://bsmapmixfpiwvoptpbxt.supabase.co","sb_publishable_a51cyBh8tj1kBOiVkgAyKQ_b6ItnHrx");
