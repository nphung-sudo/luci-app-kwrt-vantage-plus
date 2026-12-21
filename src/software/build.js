// node src/software/build.js [outdir] -> package-manager-plus.js  (Software)
//   package-manager.orig.js = /www/luci-static/resources/view/package-manager.js (luci-app-package-manager, Kwrt build)
// The page first checks that the router's stock package-manager.js is still the exact file this was built from (length);
// otherwise it hands over to the stock view, so an upgrade never runs a stale copy.
// Adds: summary (package lists age, updates per risk group, advice to update the system by firmware image),
//   a risk badge on each package (Customized here / System / Special), Updates sorted by risk group,
//   a warning dialog before "Upgrade all" and before Upgrade on risky packages, a quiet Remove button and a
//   strong warning (plus the packages that depend on it) when removing core packages, and an Installed filter
//   (all / installed by you / pulled in as dependency).
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'sw-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'sw-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
const orig=fs.readFileSync(path.join(d,'package-manager.orig.js'),'utf8');
let t=orig;
const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
rep("'require rpc';const css=","'require rpc';\n"+part+"\nconst css=");
rep("return view.extend({load(){return downloadLists();},","const vpPlusView=view.extend({load(){return Promise.all([downloadLists(),vpSw.load()]).then(function(r){return r[0];});},");
const cond=FORCE_STOCK?"Promise.resolve(false)":"L.Request.get(L.resource('view/package-manager.js')).then(function(r){return r.ok&&r.text().length=="+orig.length+";},function(){return false;})";
t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return "+cond+".then(function(same){return same?new vpPlusView():L.require('view.package-manager');});}});\n";
rep("name='%h'.format(name);","const vpRaw=name;if(vpSw.skipInstalled(pkg))continue;name='%h'.format(name);");
rep("currentDisplayRows.push([name,ver,","(function(r){r.vpRaw=vpRaw;currentDisplayRows.push(r);})([vpSw.label(name,vpRaw),ver,");
rep("currentDisplayRows.sort(function(a,b){","currentDisplayRows.sort(function(a,b){if(currentDisplayMode==='updates'){const vd=vpSw.ORDER[vpSw.group(a.vpRaw)]-vpSw.ORDER[vpSw.group(b.vpRaw)];if(vd)return vd;}");
rep("handlePage({target:pagers[0].querySelector('.prev')});}","handlePage({target:pagers[0].querySelector('.prev')});vpSw.summary();}");
rep("btn=E('div',{'class':'btn cbi-button-negative','data-package':name,'click':handleRemove},_('Remove…'));",
    "btn=vpSw.removeBtn(E('div',{'class':'btn cbi-button-negative','data-package':name,'click':handleRemove},_('Remove…')),name);");
rep("btn=E('div',{'class':'btn cbi-button-positive','data-package':name,'data-action':'upgrade','click':handleInstall},_('Upgrade…'));}",
    "btn=E('div',{'class':'btn cbi-button-positive','data-package':name,'data-action':'upgrade','click':function(ev){return vpSw.guardUpgrade(ev);}},_('Upgrade…'));}");
rep("btn=E('div',{'class':'btn cbi-button-positive','data-package':name,'data-action':'upgrade','click':handleInstall},_('Upgrade…'));else",
    "btn=E('div',{'class':'btn cbi-button-positive','data-package':name,'data-action':'upgrade','click':function(ev){return vpSw.guardUpgrade(ev);}},_('Upgrade…'));else");
rep("desc||'',E('div',{'style':'display:flex; justify-content:space-between; flex-wrap:wrap'},[E('label',{'class':'cbi-checkbox','style':'float:left'},[E('input',{'id':'autoremove-cb'",
    "desc||'',vpSw.removeWarn(name),E('div',{'style':'display:flex; justify-content:space-between; flex-wrap:wrap'},[E('label',{'class':'cbi-checkbox','style':'float:left'},[E('input',{'id':'autoremove-cb'");
rep("E('button',{'class':'btn cbi-button-negative','data-command':'upgradeall','click':handlePkg",
    "E('button',{'class':'btn cbi-button-neutral vp-quiet','data-command':'upgradeall','title':_('Upgrades every package at once: risky on this router'),'click':function(ev){return vpSw.upgradeAll(ev);}");
rep("E('style',{'type':'text/css'},[css])","E('style',{'type':'text/css'},[css+vpSw.css])");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(OUTDIR,'package-manager-plus.js'),t); console.log('built package-manager-plus.js',t.length);
