// node build.js  -> sysctl-plus.js  (exact-match patches on sysctl.orig.js; fails loudly)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'sysctl.orig.js'),'utf8');
const rep=(a,b,all)=>{ const n=t.split(a).length-1; if(!n||(!all&&n!=1)) throw new Error(n+'x: '+a.slice(0,80)); t=all?t.split(a).join(b):t.replace(a,()=>b); };
const css=fs.readFileSync(path.join(d,'dark.css'),'utf8').trim().split('\n');
rep("'.lsc-root .cbi-page-actions > br { display: none; }'].join('\\n');", "'.lsc-root .cbi-page-actions > br { display: none; }',"+css.map(l=>JSON.stringify(l)).join(',')+"].join('\\n');");
rep("document.getElementById('luci-app-sysctl-style')!=null", "document.getElementById('luci-app-sysctl-plus-style')!=null");
rep("E('style',{'id':'luci-app-sysctl-style'}", "E('style',{'id':'luci-app-sysctl-plus-style'}");
rep("'class':'cbi-section-descr'", "'class':'lsc-descr'", true);
rep("this.renderCustomSection(),this.renderPresetSection(),this.renderBrowseSection()]", "this.renderOverview(),this.renderCustomSection(),E('details',{'class':'lsc-preset-fold'},[E('summary',{},_('Online presets – import a sysctl file from a URL')),this.renderPresetSection()]),this.renderBrowseSection()]");
rep("renderCustomSection:function(){", fs.readFileSync(path.join(d,'overview.js'),'utf8').trim()+"renderCustomSection:function(){");
t="/* sysctl-plus: luci-app-sysctl sysctl.js + 'In effect' overview, Vantage dark styling, presets folded. Built by build.js. Classic: admin/system/sysctl/classic */\n"+t;
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/sysctl-plus.js'),t); console.log('built', t.length);
