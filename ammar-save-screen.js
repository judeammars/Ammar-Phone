/* Save the virtual phone's current viewport locally. No server upload. */
(function(){
"use strict";
const phone=document.getElementById("phone");
if(!phone)return;
const island=phone.querySelector(".dynamic-island");
const trigger=document.createElement("button");
trigger.type="button";trigger.className="ammar-save-screen";trigger.dataset.html2canvasIgnore="true";trigger.setAttribute("aria-label","Save screen as PNG");trigger.title="Save Screen";
trigger.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3.4"/><path d="M8 5l1.5-2h5L16 5"/></svg><span>Save</span>';
island?.after(trigger);
const intro=document.querySelector(".intro");
const desktop=document.createElement("button");desktop.type="button";desktop.className="reset ammar-save-desktop";desktop.textContent="Save screen ↓";intro?.append(desktop);
let loader=null,busy=false,objectUrl="",captureFile=null;
const dialog=document.createElement("dialog");dialog.className="ammar-screen-dialog";
dialog.innerHTML='<div class="as-head"><div><strong>Screenshot</strong><small>Only your virtual phone screen</small></div><button type="button" data-as="close" aria-label="Close screenshot">×</button></div><div class="as-body"><img alt="Screenshot preview"></div><p class="as-status" role="status"></p><div class="as-actions"><button type="button" data-as="share" hidden>Share / Save to Photos</button><a data-as="download" download="Ammar-Phone.png">Save PNG ↓</a></div>';
document.body.append(dialog);
const img=dialog.querySelector("img"),status=dialog.querySelector(".as-status"),download=dialog.querySelector("[data-as=download]"),share=dialog.querySelector("[data-as=share]");
function release(){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl="";captureFile=null;img.removeAttribute("src");download.removeAttribute("href");share.hidden=true}
dialog.addEventListener("close",release);
dialog.querySelector("[data-as=close]").addEventListener("click",()=>dialog.close());
share.addEventListener("click",async()=>{if(!captureFile)return;try{await navigator.share({files:[captureFile],title:"Ammar Phone Screenshot"})}catch(e){if(e.name!=="AbortError")status.textContent="Sharing unavailable. Use Save PNG instead."}});
function loadRenderer(){
 if(typeof window.html2canvas==="function")return Promise.resolve(window.html2canvas);
 if(loader)return loader;
 loader=new Promise((resolve,reject)=>{
  const script=document.createElement("script");
  script.src="https://cdn.jsdelivr.net/npm/html2canvas-pro@2.6.0/dist/html2canvas-pro.min.js";
  script.crossOrigin="anonymous";script.referrerPolicy="no-referrer";
  let done=false;
  const finish=err=>{if(done)return;done=true;clearTimeout(timer);if(err){script.remove();reject(err)}else resolve(window.html2canvas)};
  const timer=setTimeout(()=>finish(Error("Screenshot renderer could not load. Check your connection.")),15000);
  script.onload=()=>finish(typeof window.html2canvas==="function"?null:Error("Screenshot renderer unavailable."));
  script.onerror=()=>finish(Error("Screenshot renderer could not load. Try again."));
  document.head.append(script);
 }).catch(e=>{loader=null;throw e});
 return loader;
}
function setBusy(value){busy=value;for(const b of [trigger,desktop]){b.disabled=value;b.setAttribute("aria-busy",String(value))}trigger.querySelector("span").textContent=value?"Saving…":"Save";desktop.textContent=value?"Capturing…":"Save screen ↓"}
function filename(){const stamp=new Date().toISOString().replace(/[:.]/g,"-");return "Ammar-Phone-"+stamp+".png"}
async function capture(){
 if(busy)return;setBusy(true);
 try{
  const render=await loadRenderer();
  // Keep the current scroll viewport, not the entire chat history.
  const rect=phone.getBoundingClientRect(),width=rect.width,height=rect.height;
  if(width<1||height<1)throw Error("Phone screen is not visible.");
  const scale=Math.min(3,Math.max(2,window.devicePixelRatio||1),4096/Math.max(width,height),Math.sqrt(8000000/(width*height)));
  const canvas=await render(phone,{backgroundColor:"#000",scale,useCORS:true,allowTaint:false,logging:false,imageTimeout:10000,removeContainer:true,
   ignoreElements:el=>el.hasAttribute("data-html2canvas-ignore"),
   onclone:doc=>{
    const root=doc.getElementById("phone");if(!root)return;
    for(const input of root.querySelectorAll('input[type="password"]'))input.value="•".repeat(input.value.length);
    // External music players cannot be captured across origins.
    for(const frame of root.querySelectorAll("iframe")){const placeholder=doc.createElement("div");placeholder.textContent="External music player";placeholder.style.cssText="display:grid;place-items:center;width:100%;height:"+Math.max(80,frame.offsetHeight)+"px;background:#222;color:#fff;font:14px system-ui;border-radius:12px";frame.replaceWith(placeholder)}
    root.querySelectorAll(".ammar-save-screen").forEach(el=>el.remove());
   }});
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Could not create PNG.")),"image/png"));
  release();
  objectUrl=URL.createObjectURL(blob);const name=filename();
  if(typeof File==="function")captureFile=new File([blob],name,{type:"image/png"});
  img.src=objectUrl;download.href=objectUrl;download.download=name;
  share.hidden=!(captureFile&&navigator.share&&navigator.canShare?.({files:[captureFile]}));
  status.textContent=canvas.width+" × "+canvas.height+" px · PNG";
  if(!dialog.open)dialog.showModal();
  const flash=document.createElement("div");flash.className="ammar-screen-flash";document.body.append(flash);setTimeout(()=>flash.remove(),230);
 }catch(err){
  release();status.textContent=err?.message||"Could not capture screen. Try again.";
  if(!dialog.open)dialog.showModal();
 }finally{setBusy(false)}
}
trigger.addEventListener("click",capture);desktop.addEventListener("click",capture);
document.addEventListener("keydown",e=>{if(e.repeat||e.target instanceof Element&&e.target.closest("input,textarea,select,[contenteditable],#ammar-workspace"))return;if(e.altKey&&e.shiftKey&&e.key.toLowerCase()==="s"){e.preventDefault();capture()}});
})();