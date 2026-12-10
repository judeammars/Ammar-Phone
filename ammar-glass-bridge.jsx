import React from 'react';
import { createRoot } from 'react-dom/client';
import { GlassLayer } from './vendor/liquid-glass/glass-layer';

const phone=document.getElementById('phone');
const screen=document.getElementById('app-screen');
const header=document.getElementById('app-header');
const content=document.getElementById('app-content');
const roots=new Map();
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const transparency=matchMedia('(prefers-reduced-transparency: reduce)');
const selector='.glass-back,.glass-video,.glass-contact .contact-name,.glass-composer .ammar-auto-plus,.glass-composer .glass-input';
// The keyboard is intentionally CSS-only: it must not be a glass host or
// contribute its rapidly changing key feedback to the glass backdrop.
const keyboardSelector='.au-visual-keyboard,#au-visual-keyboard';
const isGlassControl=host=>host.matches(selector)&&!host.closest(keyboardSelector);
let scheduled=0;
function remove(host,entry){
 roots.delete(host);
 entry.root.unmount();
 entry.slot.remove();
 host.classList.remove('ammar-lg-target');
}
function sync(){
 scheduled=0;
 const active=phone?.classList.contains('ammar-glass-chat')&&screen?.classList.contains('in-conversation')&&!reduce.matches&&!transparency.matches;
 for(const [host,entry] of roots)if(!active||!host.isConnected||!screen.contains(host)||!isGlassControl(host)||!host.contains(entry.slot))remove(host,entry);
 if(!active)return;
 const dark=phone.classList.contains('dark-ui')||screen.classList.contains('ammar-chat-wallpaper');
 for(const keyboard of screen.querySelectorAll(keyboardSelector))keyboard.setAttribute('data-glass-skip','');
 for(const host of screen.querySelectorAll(selector)){
  if(!isGlassControl(host))continue;
  let entry=roots.get(host);
  if(!entry){
   const slot=document.createElement('span');
   slot.className='ammar-lg-layer';slot.dataset.glassHost='';slot.setAttribute('aria-hidden','true');
   host.classList.add('ammar-lg-target');host.prepend(slot);
   entry={slot,root:createRoot(slot),dark:null};roots.set(host,entry);
  }
  if(entry.dark===dark)continue;
  entry.dark=dark;
  entry.root.render(<GlassLayer material="clear" backdrop="#app-screen" except=".ammar-lg-target,.au-visual-keyboard,#au-visual-keyboard" trigger=".ammar-lg-target" tint={dark?.34:.5} blur={8} pull={false} swell={host.matches('button')} optics={{tintColor:dark?'#202024':'#f4f5f9',refraction:1.15,saturation:1.3,cursorLight:false,borderColor:dark?'#ffffff':'#8b8e99',borderAlpha:dark?.26:.14,shadow:.25}}/>);
 }
}
function schedule(){if(!scheduled)scheduled=requestAnimationFrame(sync)}
if(phone&&screen&&header&&content){
 const observer=new MutationObserver(schedule);
 observer.observe(phone,{attributes:true,attributeFilter:['class']});
 observer.observe(screen,{attributes:true,attributeFilter:['class']});
 observer.observe(header,{childList:true});
 observer.observe(content,{childList:true});
 reduce.addEventListener('change',schedule);transparency.addEventListener('change',schedule);
 schedule();
}
