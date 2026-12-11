import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const API="https://bsmapmixfpiwvoptpbxt.supabase.co";
const KEY=process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_a51cyBh8tj1kBOiVkgAyKQ_b6ItnHrx";
const headers={apikey:KEY};
const ID="5b50df62-66d1-4a6d-94f4-07e94dc8ae21";
const PREFIX=API+"/storage/v1/object/authenticated/ammar-phone-media/";
const marker="<!-- AMMAR_WALLPAPER_BOOT -->";
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}};
const isStorage=v=>v.startsWith(PREFIX)&&/^images\/[a-f0-9-]+\.jpg$/.test(v.slice(PREFIX.length));
const version=v=>createHash("sha256").update(v).digest("hex").slice(0,20);
const route=(slot,v)=>"/api/phone?slot="+slot+"&v="+version(v);
async function config(){
 const r=await fetch(API+"/rest/v1/ammar_phone_entries?select=body&id=eq."+ID+"&app=eq.settings&published=eq.true",{headers,signal:AbortSignal.timeout(4500)});
 if(!r.ok)throw Error("Appearance "+r.status);
 const rows=await r.json(),a=rows.length?JSON.parse(rows[0].body):{};
 return {theme:a.theme==="light"?"light":"dark",lock:safeUrl(a.lock),home:safeUrl(a.home),lockDateMode:a.lockDateMode==="custom"?"custom":"auto",lockDate:/^\d{4}-\d{2}-\d{2}$/.test(a.lockDate||"")?a.lockDate:""};
}
async function image(source){
 if(!isStorage(source))throw Error("Not a wallpaper");
 const r=await fetch(source,{headers,redirect:"error",signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error("Wallpaper "+r.status);
 const mime=(r.headers.get("content-type")||"").split(";")[0].toLowerCase();
 if(!["image/jpeg","image/png","image/webp","image/avif"].includes(mime))throw Error("Invalid image");
 if(Number(r.headers.get("content-length")||0)>3300000)throw Error("Image too large");
 const bytes=Buffer.from(await r.arrayBuffer());if(!bytes.length||bytes.length>3300000)throw Error("Image too large");
 return {mime,bytes};
}
function send(res,status,body,type,seconds=0){
 res.statusCode=status;res.setHeader("Content-Type",type);res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("Cache-Control",seconds?"public, max-age=0, must-revalidate":"no-store");
 res.setHeader("Vercel-CDN-Cache-Control",seconds?"public, s-maxage="+seconds:"no-store");res.end(body);
}
let template;
export default async function handler(req,res){
 if(!["GET","HEAD"].includes(req.method))return send(res,405,"Method not allowed","text/plain");
 const slot=new URL(req.url,"https://ammar-phone.vercel.app").searchParams.get("slot");
 if(slot!==null){
  try{
   if(!["lock","home"].includes(slot))return send(res,404,"Not found","text/plain");
   const a=await config(),source=a[slot],v=new URL(req.url,"https://ammar-phone.vercel.app").searchParams.get("v");
   if(!isStorage(source)||version(source)!==v)return send(res,404,"Not found","text/plain");
   const {mime,bytes}=await image(source);return send(res,200,req.method==="HEAD"?undefined:bytes,mime,30);
  }catch(e){console.warn("Wallpaper image:",e.message);return send(res,503,"Wallpaper unavailable","text/plain")}
 }
 try{template=template||await readFile(new URL("../index.html",import.meta.url),"utf8")}catch(e){console.error("Missing phone template");return send(res,503,"Phone unavailable","text/plain")}
 try{
  const a=await config(),assets={};let healthy=true;
  await Promise.all([...new Set([a.lock,a.home].filter(Boolean))].map(async source=>{
   if(!isStorage(source)){assets[source]=source;return}
   const slot=a.lock===source?"lock":"home";
   try{const {mime,bytes}=await image(source);assets[source]=bytes.length<=850000?"data:"+mime+";base64,"+bytes.toString("base64"):route(slot,source)}
   catch(e){healthy=false;console.warn("Wallpaper preload:",e.message);assets[source]=route(slot,source)}
  }));
  const boot=JSON.stringify({config:a,assets}).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
  if(!template.includes(marker))throw Error("Missing boot marker");
  const html=template.replace(marker,()=>"<script>window.__ammarWallpaper="+boot+";</script>");
  res.setHeader("X-Ammar-Wallpaper",healthy?"server-ready":"server-fallback");
  return send(res,200,req.method==="HEAD"?undefined:html,"text/html; charset=utf-8",healthy?30:0);
 }catch(e){console.warn("Wallpaper initialization:",e.message);res.setHeader("X-Ammar-Wallpaper","client-fallback");return send(res,200,req.method==="HEAD"?undefined:template,"text/html; charset=utf-8")}
}