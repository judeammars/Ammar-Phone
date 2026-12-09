/* Ammar Phone cross-device emoji rendering.
 * Artwork: Microsoft Fluent Emoji, https://github.com/microsoft/fluentui-emoji
 * Unicode-organized assets: https://github.com/shuding/fluentui-emoji-unicode
 * MIT License
 * Copyright (c) Microsoft Corporation.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function(){
 "use strict";
 const root=document.getElementById("phone");
 if(!root||!window.MutationObserver||!window.Intl?.Segmenter)return;
 const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
 const emojiPattern=/\p{Emoji_Presentation}|\uFE0F|\u20E3|\p{Regional_Indicator}/u;
 const pictographic=/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
 const isEmoji=g=>emojiPattern.test(g)&&pictographic.test(g)&&!g.includes("\uFE0E");
 const assetRoot="https://cdn.jsdelivr.net/gh/shuding/fluentui-emoji-unicode@main/assets/";
 const codepoints=g=>Array.from(g,c=>c.codePointAt(0).toString(16)).join("-");
 const cache=new Map();
 function makeEmoji(g){
  const span=document.createElement("span");span.className="ammar-emoji";span.textContent=g;
  const exact=codepoints(g),normalized=codepoints(g.replace(/\uFE0F/g,""));
  const ids=[...new Set([exact,normalized])];
  let i=0;
  function attempt(){
   if(i>=ids.length)return;
   const id=ids[i++];if(cache.get(id)===false){attempt();return}
   const img=new Image();img.className="ammar-emoji-image";img.alt=g;img.draggable=false;img.decoding="async";img.referrerPolicy="no-referrer";
   img.onload=()=>{cache.set(id,true);span.replaceChildren(img)};
   img.onerror=()=>{cache.set(id,false);attempt()};
   img.src=assetRoot+id+"_3d.png";
  }
  attempt();return span;
 }
 const excluded="script,style,textarea,input,select,option,svg,canvas,code,pre,[contenteditable],.ammar-emoji";
 function transform(node){
  const parent=node.parentElement;
  if(!parent||!root.contains(node)||parent.closest(excluded)||!emojiPattern.test(node.data))return;
  const segments=Array.from(segmenter.segment(node.data),x=>x.segment);
  if(!segments.some(isEmoji))return;
  const frag=document.createDocumentFragment();let text="";
  for(const g of segments){if(isEmoji(g)){if(text){frag.append(document.createTextNode(text));text=""}frag.append(makeEmoji(g))}else text+=g}
  if(text)frag.append(document.createTextNode(text));
  node.replaceWith(frag);
 }
 function scan(node){
  if(node.nodeType===3){transform(node);return}
  if(node.nodeType!==1||node.closest(excluded))return;
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);nodes.forEach(transform);
 }
 const observer=new MutationObserver(records=>{
  const nodes=new Set();
  for(const r of records){if(r.type==="characterData")nodes.add(r.target);else for(const n of r.addedNodes)nodes.add(n)}
  for(const n of nodes){if(root.contains(n))scan(n)}
 });
 scan(root);observer.observe(root,{childList:true,subtree:true,characterData:true});
})();