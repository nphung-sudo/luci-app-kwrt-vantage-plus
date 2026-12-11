// node build.js -> mounts-plus.js  (exact-match patches on mounts.orig.js; fails loudly)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'mounts.orig.js'),'utf8');
const rep=(a,b)=>{ const n=t.split(a).length-1; if(n!=1) throw new Error(n+'x: '+a.slice(0,80)); t=t.replace(a,()=>b); };
const css=fs.readFileSync(path.join(d,'mounts-plus.css'),'utf8').trim();
rep("const callBlockDevices=", "const MP_CSS="+JSON.stringify(css)+";const callBlockDevices=");
// confirm before Generate Config / Unmount: the stock handlers run at once
rep("return view.extend({handleDetect(m,ev){return callBlockDetect()",
    "return view.extend({"+fs.readFileSync(path.join(d,'overview.js'),'utf8').trim()+"mpDoDetect(m){return callBlockDetect()");
rep("handleUmount(m,path,ev){return fs.exec('/bin/umount',[path])", "mpDoUmount(m,path){return fs.exec('/bin/umount',[path])");
rep("render([devices,procfs,etcfs]){let m,s,o",
    "render([devices,procfs,etcfs]){let m,s,o;const mpView=this;if(!document.getElementById('mounts-plus-style'))document.head.appendChild(E('style',{'id':'mounts-plus-style'},MP_CSS))");
// new top section: what is mounted / swapping now (replaces the table inside Global Settings)
rep("s=m.section(form.TypedSection,'global',_('Global Settings'))",
    "s=m.section(form.TypedSection,'global',_('In use now'));s.anonymous=true;s.addremove=false;"+
    "o=s.option(form.DummyValue,'_mpnow');o.load=function(){return mpView.mpLoadNow().then(function(n){mpView.mpNow=n;});};"+
    "o.render=function(){return mpView.mpRenderNow(mpView,m,devices);};"+
    "s=m.section(form.TypedSection,'global',_('Global settings'))");
rep("s=m.section(form.GridSection,'mount',", "o.render=function(){return E([]);};s=m.section(form.GridSection,'mount',");
rep("return m.render();}});", "m.children.push(m.children.splice(1,1)[0]);return m.render();}});");
t="/* mounts-plus: stock system/mounts.js + 'In use now' (mounts, swap and who set it up), confirm before Generate Config / Unmount, global settings moved last. Built by build.js. Classic: admin/system/mounts/classic */\n"+t;
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/mounts-plus.js'),t); console.log('built', t.length);
