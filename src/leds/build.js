// node build.js -> leds-plus.js  (exact-match patches on leds.orig.js; fails loudly)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'leds.orig.js'),'utf8');
const rep=(a,b)=>{ const n=t.split(a).length-1; if(n!=1) throw new Error(n+'x: '+a.slice(0,80)); t=t.replace(a,()=>b); };
const css=fs.readFileSync(path.join(d,'leds-plus.css'),'utf8').trim();
rep("'require fs';","'require fs';'require dom';");
rep("const callLeds=", "const LP_CSS="+JSON.stringify(css)+";const callLeds=");
rep("_('Customizes the behaviour of the device <abbr title=\"Light Emitting Diode\">LED</abbr>s if possible.')",
    "null");
rep("render([leds,plugins]){let m,s,o;", fs.readFileSync(path.join(d,'overview.js'),'utf8').trim()+"render([leds,plugins]){let m,s,o;const lpView=this;");
rep("Object.keys(leds).sort().forEach(function(name){o.value(name)});",
    "Object.keys(leds).sort().forEach(function(name){o.value(name)});"+
    "o.load=function(sid){var v=uci.get('system',sid,'sysfs');if(v&&!leds[v]&&(this.keylist||[]).indexOf(v)<0)this.value(v,_('%s (not on this router)').format(v));return v;};"+
    "o.textvalue=function(sid){var v=this.cfgvalue(sid);if(!v)return E('span',{'class':'lp-none'},'\\u2014');return leds[v]?E('code',{},v):E('span',{'class':'lp-bad'},['\\u26a0 ',E('code',{},v),' ',_('not on this router')]);};");
rep("return trigger;};",
    "return trigger;};"+
    "o.textvalue=function(sid){var t=this.cfgvalue(sid);if(!t)return E('span',{'class':'lp-none'},'\\u2014');var n=lpView.lpTriggerName(plugins,t);"+
    "if(t==='netdev'){var dv=uci.get('system',sid,'dev');return E('span',{},[n+' \\u00b7 ',dv?E('code',{},dv):'?']);}"+
    "if(t==='timer')return n+' \\u00b7 '+_('%s ms on / %s ms off').format(uci.get('system',sid,'delayon')||'?',uci.get('system',sid,'delayoff')||'?');"+
    "if(t==='none')return n+' \\u00b7 '+(uci.get('system',sid,'default')=='1'?_('On'):_('Off'));return n;};");
rep("o.placeholder='50';return m.render();",
    "o.placeholder='50';o=s.option(form.Flag,'load_heartbeat',_('Faster blink under high load'),_('Heartbeat while CPU load is high (led-load service).'));o.modalonly=true;o.rmempty=true;return m.render();");
rep("o.placeholder='50';",
    "o.placeholder='50';o.textvalue=function(sid){return uci.get('system',sid,'trigger')==='netdev'?(this.cfgvalue(sid)||'50')+' ms':E('span',{'class':'lp-none'},'\\u2014');};");
rep("return m.render();}});",
    "const lpOrig=m.renderContents;m.renderContents=function(){return lpOrig.apply(this,arguments).then(function(el){lpView.lpRefresh();return el;});};return Promise.all([m.render(),this.loadExtras()]).then(L.bind(function(r){return this.renderPage(r[0],r[1],leds,plugins);},this));}});");
t="/* leds-plus: stock system/leds.js + light overview, dead-rule warnings, no silent LED swap on edit. Built by build.js. Classic: admin/system/leds/classic */\n"+t;
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/leds-plus.js'),t); console.log('built', t.length);
