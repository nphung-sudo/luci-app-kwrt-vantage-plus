// node build.js -> htdocs/.../view/system/wizard-plus.js  (exact-match patches on initsetup.orig.js = luci-app-wizard view; fails loudly)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'initsetup.orig.js'),'utf8');
const rep=(a,b)=>{ const n=t.split(a).length-1; if(n!=1) throw new Error(n+'x: '+a.slice(0,80)); t=t.replace(a,()=>b); };
const css=fs.readFileSync(path.join(d,'wizard-plus.css'),'utf8').trim();
const extras=fs.readFileSync(path.join(d,'extras.js'),'utf8').replace(/^\/\/.*\n/,'').trim();
rep("'require ui';", "'require ui';'require rpc';var callWzIfaces=rpc.declare({object:'network.interface',method:'dump',expect:{interface:[]}});var WZ_CSS="+JSON.stringify(css)+";");
// live interfaces: which one really carries the Internet
rep("tasks.push(fs.stat", "tasks.push(L.resolveDefault(callWzIfaces(),[]));tasks.push(fs.stat");
rep("hasNginx:!!res[7]}", "hasNginx:!!res[8],ifaces:res[7]||[]}");
rep("this.hasNginx=!!data.hasNginx;", "this.hasNginx=!!data.hasNginx;this.wzIfaces=data.ifaces||[];this.wzInfo=this.wzAnalyze();this.wzApList=this.wzAps();");
// WAN fields only edit interface "wan": hidden when another interface is the uplink
rep("var optMap={};", "fields=this.wzFields(fields);var optMap={};");
rep("return m.render();", "var wzSelf=this;return m.render().then(function(n){return wzSelf.wzPage(n);});");
// list every staged change with warnings before applying
rep("return this.handleSave(ev).then(function(hasChanges){", "return this.wzConfirm(ev).then(function(hasChanges){");
rep("handleReset:null", extras.replace(/,$/,'')+",handleReset:null");
rep("_('比如设置google.com的快捷方式为字母g,则在此路由器网络的任何浏览器中输入g/即可访问google.com')", "_('Example: shortcut g to https://google.com, then typing g/ in a browser on this network opens it.')");
{ const a=t.indexOf("_('提示："); const e=t.indexOf("')",a); if(a<0||e<0) throw new Error('IP hint'); t=t.slice(0,a)+"_('If the new page does not load, replug the cable or reconnect Wi-Fi to get an address in the new range.')"+t.slice(e+2); }
t="/* wizard-plus: luci-app-wizard view + current setup card, WAN fields hidden when the uplink is not interface wan, change list with warnings before Save & Apply. Built by build.js. Classic: admin/system/wizard/classic */\n"+t;
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/wizard-plus.js'),t); console.log('built', t.length);
