// node build.js -> partexp-plus.js  (exact-match patches on partexp.orig.js = luci-app-partexp 2.0.5 view; fails loudly)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'partexp.orig.js'),'utf8');
const rep=(a,b)=>{ const n=t.split(a).length-1; if(n!=1) throw new Error(n+'x: '+a.slice(0,80)); t=t.replace(a,()=>b); };
const css=fs.readFileSync(path.join(d,'partexp-plus.css'),'utf8').trim();
rep("'require view';", "'require view';'require dom';");
rep("return view.extend({", "var callPPMounts=rpc.declare({object:'luci',method:'getMountPoints',expect:{result:[]}});var PP_CSS="+JSON.stringify(css)+";return view.extend({");
rep("var container=E('div',{class:'cbi-map'});", "var container=E('div',{class:'cbi-map pp-root'});");
rep('<div class="cbi-section-descr">', '<div class="pp-descr">');
rep("self.loadExistingLog();", "self.loadExistingLog();self.ppInit();");
// stock: native confirm() that hides what will be formatted, and autopart started before the config save finished
rep("if(!confirm(confirmMessage)){return;}", "");
rep("executeOperation:function(){var self=this;this.saveCurrentConfig();",
    fs.readFileSync(path.join(d,'plan.js'),'utf8').trim()+"ppOrigExecute:function(){var self=this;");
// stock shows rows with display:block, which breaks the theme grid (label above the field); '' restores the theme layout
{ const a=t.indexOf("updateFormVisibility:function(){"), e=t.indexOf("},checkOperationStatus:function(){",a); if(a<0||e<0) throw new Error("updateFormVisibility not found");
  const body=t.slice(a,e), n=body.split(".style.display='block'").length-1; if(n!=5) throw new Error(n+"x display block");
  t=t.slice(0,a)+body.split(".style.display='block'").join(".style.display=''")+t.slice(e); }
t="/* partexp-plus: luci-app-partexp 2.0.5 view + disk table, live preview of what Execute will do (mirrors /usr/bin/partexp), type-to-confirm before formatting a partition in use, config saved before autopart starts. Built by build.js. Classic: admin/system/partexp/classic */\n"+t;
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/partexp-plus.js'),t); console.log('built', t.length);
