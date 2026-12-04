(function ammarPhone(API,KEY) {
  "use strict";
  const titles={notes:"Notes",messages:"Messages",photos:"Photos",music:"Music",calendar:"Calendar",clock:"Clock",phone:"Phone",about:"Contacts",safari:"Safari",instagram:"Instagram",mail:"Mail",settings:"Settings"};
  let publicRows=[],allRows=[],session=null,admin=false,editing=null,adminApp="notes",busy=false,notice="",loaded=false,loadError="";
  const origRender=render, origBack=back;
  const safeUrl=v=>{try{const u=new URL(v);return u.protocol==="https:"?u.href:""}catch{return ""}};
  const E=esc;
  const status=()=>notice?'<p role="status" class="ammar-status">'+E(notice)+'</p>':"";
  const button=(action,label,extra="")=>'<button type="button" class="ammar-btn" data-ammar="'+E(action)+'" '+extra+'>'+E(label)+'</button>';
  const row=(title,sub,attr="")=>'<button type="button" class="ios-row" '+attr+'><span class="row-main"><strong>'+E(title)+'</strong><span class="row-sub">'+E(sub)+'</span></span><span class="end">›</span></button>';
  async function req(path,{method="GET",body,token=session?.access_token,prefer}={}){
    const headers={apikey:KEY,"Content-Type":"application/json"};
    if(token)headers.Authorization="Bearer "+token;
    if(prefer)headers.Prefer=prefer;
    const res=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
    const raw=await res.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=null}
    if(!res.ok)throw Error(data?.message||data?.msg||data?.error_description||data?.error||("Request failed ("+res.status+")"));
    return data;
  }
  const base="/rest/v1/ammar_phone_entries";
  async function loadPublic(){
    try{publicRows=await req(base+"?select=*&published=eq.true&order=position.asc,created_at.asc",{token:null});loaded=true;loadError=""}
    catch(e){loadError=e.message;loaded=true}
    if(state.screen==="app"&&state.view!=="ammar-admin"&&state.view!=="ammar-edit"&&state.view!=="ammar-login")render();
  }
  async function loadAdmin(){allRows=await req(base+"?select=*&order=position.asc,created_at.asc");}
  const displayRows=app=>publicRows.filter(x=>x.app===app);
  function empty(){return '<p class="fine-title ammar-empty">'+E(!loaded?"Loading…":loadError?"Could not load content. Please refresh.":"Nothing here yet.")+'</p>'}
  function frame(header,html,convo=false){
    $("app-header").innerHTML=header;$("app-content").innerHTML=html;
    $("app-screen").classList.toggle("in-conversation",convo);
    $("app-screen").classList.remove("np-photo-page");
    $("phone").classList.remove("nakula-photos-mode");
    $("app-content").style.padding=convo?"0":"16px 21px 37px";
    $("app-content").style.overflow=convo?"hidden":"auto";
    if(convo){const el=$("chat-scroll");if(el)el.scrollTop=el.scrollHeight}
    else $("app-content").scrollTop=0;
  }
  function photoMarkup(items){
    if(state.view==="ammar-detail"){
      const r=items.find(x=>x.id===state.note);if(!r){state.view=null;return photoMarkup(items)}
      const url=safeUrl(r.url);
      return [pageHeader("Photos",r.title), (url?'<img class="ammar-photo-full" src="'+E(url)+'" alt="'+E(r.title)+'" referrerpolicy="no-referrer">':"")+'<h2>'+E(r.title)+'</h2><p class="fine-title">'+E(r.subtitle)+'</p><div class="note-text">'+E(r.body)+'</div>'];
    }
    return [pageHeader("Home","Photos"),'<div class="large-title">Photos</div><p class="smallcaps">Library · '+items.length+'</p><div class="ammar-photo-grid">'+items.map(r=>'<button type="button" data-ammar="detail" data-id="'+E(r.id)+'" aria-label="'+E(r.title)+'">'+(safeUrl(r.url)?'<img src="'+E(safeUrl(r.url))+'" loading="lazy" alt="'+E(r.title)+'" referrerpolicy="no-referrer">':E(r.title))+'</button>').join("")+'</div>'+(items.length?"":empty())];
  }
  function messages(items){
    const groups=new Map();
    for(const r of items){if(!groups.has(r.title))groups.set(r.title,[]);groups.get(r.title).push(r)}
    if(state.view==="ammar-thread"){
      const name=state.thread, arr=groups.get(name)||[];
      return ['<button class="plain-btn" data-action="back">‹ Messages</button><div class="convo-head"><div class="mini-avatar">'+E(name.slice(0,2).toUpperCase())+'</div><div class="contact-name">'+E(name)+'</div></div><span style="width:75px"></span>',
        '<div class="conversation"><div class="convo-scroll" id="chat-scroll">'+arr.map(r=>(r.subtitle?'<div class="date-divider">'+E(r.subtitle)+'</div>':"")+'<div class="bubble-row '+(r.direction==="me"?"me":"them")+'"><div class="bubble">'+E(r.body)+'</div></div>').join("")+'</div><div class="convo-local">Read-only conversation</div></div>',true];
    }
    return [pageHeader("Home","Messages"),'<div class="large-title">Messages</div><div class="smallcaps">All Messages</div><div class="threads">'+Array.from(groups,([name,arr])=>{const r=arr[arr.length-1];return '<button class="thread" data-ammar="thread" data-name="'+E(name)+'"><span class="avatar">'+E(name.slice(0,2).toUpperCase())+'</span><span class="thread-main"><span class="thread-line"><span class="thread-name">'+E(name)+'</span><span class="thread-date">'+E(r.subtitle)+'</span></span><span class="thread-preview">'+E(r.body)+'</span></span><span class="thread-arrow">›</span></button>'}).join("")+'</div>'+(items.length?"":empty())];
  }
  function entryList(app,items){
    const title=titles[app];
    if(state.view==="ammar-detail"){
      const r=items.find(x=>x.id===state.note);
      if(!r){state.view=null;return entryList(app,items)}
      const url=safeUrl(r.url);
      return [pageHeader(title,r.title),'<p class="fine-title">'+E(r.subtitle)+'</p><h2 class="large-title" style="font-size:26px">'+E(r.title)+'</h2><div class="note-text">'+E(r.body)+'</div>'+(url?'<p><a class="ammar-link" href="'+E(url)+'" target="_blank" rel="noopener noreferrer">Open link ↗</a></p>':"")];
    }
    let body='<div class="large-title">'+E(title)+'</div>';
    if(app==="clock"||app==="calendar"){body+='<div class="profile-banner"><div><strong style="font-size:30px">'+E(app==="clock"?new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"}).format(new Date()):new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date()))+'</strong><p>Jakarta</p></div></div>'}
    if(app==="notes")body+='<p class="smallcaps yellow">All Notes · '+items.length+'</p>';
    if(app==="music")body+='<p class="smallcaps red">Library · '+items.length+' songs</p>';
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
      const items=allRows.filter(r=>r.app===adminApp);
      return [pageHeader("Settings","Content Editor"),'<div class="large-title">Content Editor</div><p class="fine-title">Manage your phone. Changes save to Supabase.</p><label class="ammar-filter">Application<select id="ammar-filter">'+Object.entries(titles).filter(([a])=>a!=="settings").map(([a,t])=>'<option value="'+a+'" '+(adminApp===a?"selected":"")+'>'+E(t)+'</option>').join("")+'</select></label>'+button("new","＋ Add content")+status()+'<div class="ios-list">'+items.map(r=>row(r.title,(r.published?"Published":"Draft")+' · '+(r.subtitle||r.body.slice(0,75)),'data-ammar="edit" data-id="'+E(r.id)+'"')).join("")+'</div>'+(items.length?"":'<p class="fine-title">No entries yet.</p>')+button("logout","Sign out")];
    }
    return [pageHeader("Home","Settings"),'<div class="large-title">Settings</div><div class="profile-banner"><span class="profile-silhouette">'+svg("about")+'</span><div><h2>Ammar’s Phone</h2><p>Personal archive</p></div></div><div class="list-group"><div class="ios-row"><span class="row-main"><strong>Appearance</strong><span class="row-sub">Dark mode</span></span><button class="switch '+(darkMode?"on":"")+'" data-action="dark-mode" role="switch" aria-checked="'+darkMode+'"></button></div>'+row("Lock Screen","Return to lock screen",'data-action="lock"')+row(admin?"Content Editor":"Admin Login",admin?"Manage published content and drafts":"Owner access only",'data-ammar="'+(admin?"admin":"login")+'"')+'</div>'+status()];
  }
  render=function(){
    if(state.screen!=="app")return;
    if(state.app==="calculator"){origRender();return}
    const rows=displayRows(state.app);
    const result=state.app==="settings"?settings():state.app==="messages"?messages(rows):state.app==="photos"?photoMarkup(rows):entryList(state.app,rows);
    frame(...result);
  };
  back=function(){
    if(state.view==="ammar-edit"){editing=null;state.view="ammar-admin";notice="";return render()}
    if(["ammar-login","ammar-admin","ammar-thread","ammar-detail"].includes(state.view)){state.view=null;state.note=null;state.thread=null;notice="";return render()}
    return origBack();
  };
  async function signOut(){
    const old=session;session=null;admin=false;allRows=[];editing=null;
    if(old)try{await req("/auth/v1/logout",{method:"POST",token:old.access_token})}catch{}
    state.view=null;notice="Signed out.";render();
  }
  document.addEventListener("click",async e=>{
    const el=e.target.closest("[data-ammar]");if(!el)return;
    const a=el.dataset.ammar;notice="";
    if(a==="detail"){state.note=el.dataset.id;state.view="ammar-detail"}
    else if(a==="thread"){state.thread=el.dataset.name;state.view="ammar-thread"}
    else if(a==="login"){state.view="ammar-login"}
    else if(a==="admin"&&admin){state.view="ammar-admin";try{await loadAdmin()}catch(err){notice=err.message}}
    else if(a==="new"&&admin){editing=null;state.view="ammar-edit"}
    else if(a==="edit"&&admin){editing=allRows.find(r=>r.id===el.dataset.id);if(editing)state.view="ammar-edit"}
    else if(a==="logout"){return signOut()}
    else if(a==="delete"&&admin&&editing?.id){
      if(!confirm("Delete this entry permanently?"))return;
      try{const deleted=await req(base+"?id=eq."+encodeURIComponent(editing.id),{method:"DELETE",prefer:"return=representation"});if(!deleted?.length)throw Error("Delete denied.");editing=null;await loadAdmin();await loadPublic();state.view="ammar-admin";notice="Entry deleted."}catch(err){notice=err.message}
    }
    render();
  });
  document.addEventListener("change",e=>{if(e.target.id==="ammar-filter"){adminApp=e.target.value;render()}});
  document.addEventListener("submit",async e=>{
    if(!["ammar-login","ammar-entry"].includes(e.target.id))return;
    e.preventDefault();if(busy)return;const data=new FormData(e.target),form=e.target;busy=true;notice="";const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try{
      if(form.id==="ammar-login"){
        session=await req("/functions/v1/ammar-phone-login",{method:"POST",token:null,body:{username:String(data.get("username")).trim(),password:String(data.get("password"))}});
        const allowed=await req("/rest/v1/ammar_phone_admins?select=user_id");
        if(!allowed?.length){await signOut();state.view="ammar-login";throw Error("This account does not have Ammar Phone access.")}
        admin=true;await loadAdmin();state.view="ammar-admin";notice="Signed in.";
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
    }catch(err){notice=err.message;if(form.id==="ammar-login"){session=null;admin=false;state.view="ammar-login"}const old=form.querySelector(".ammar-status");if(old)old.remove();const p=document.createElement("p");p.className="ammar-status";p.setAttribute("role","status");p.textContent=notice;form.append(p);if(form.isConnected)return;}
    finally{busy=false;if(submit)submit.disabled=false}
    render();
  });
  // Keep the original device shell and icons, but isolate old AU content and local browser state.
  notes=[];threads=[];letters=[];photoItems.splice(0);nakulaPlaylist.splice(0);
  const refreshClock=()=>{nakulaStoryMinutes=Math.floor((Date.now()-nakulaStoryEpoch)/60000);now()};
  refreshClock();setInterval(refreshClock,15000);
  loadPublic();
  if(new URLSearchParams(location.search).get("admin")==="1"){unlock();openApp("settings");state.view="ammar-login";render()}
})("https://bsmapmixfpiwvoptpbxt.supabase.co","sb_publishable_a51cyBh8tj1kBOiVkgAyKQ_b6ItnHrx");
