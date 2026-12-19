// node src/channel_analysis/build.js [outdir] -> channel_analysis-plus.js  (Network -> Wireless -> Channel Analysis)
//   channel_analysis.orig.js = /www/luci-static/resources/view/status/channel_analysis.js (luci-mod-status 27.285, Kwrt build)
// The page first checks that the router's stock channel_analysis.js is still the exact file this was built from
// (length); otherwise it hands over to the stock view.
// Changes: no scan on open (shows the saved last result), "Scan now" with a confirmation (ath11k 5 GHz warning),
//   all radio access through /usr/libexec/wifi-scan (dev / last read-only, run needs write ACL) instead of raw
//   /usr/sbin/iw and /usr/sbin/ip, and per band its own chart (networks as shapes over their real channel width, your channel
//   and the least crowded group marked, DFS shaded; the stock SVG graph is hidden), a crowding strip per channel
//   group for the router's width, and a toolbar row that keeps Scan now apart from the tabs; suggestion only.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/status');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'ca-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'ca-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
const orig=fs.readFileSync(path.join(d,'channel_analysis.orig.js'),'utf8');
let t=orig;
const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
rep("return view.extend({callFrequencyList:","\n"+part+"\nconst vpPlusView=view.extend({callFrequencyList:");
const cond=FORCE_STOCK?"Promise.resolve(false)":"L.Request.get(L.resource('view/status/channel_analysis.js')).then(function(r){return r.ok&&r.text().length=="+orig.length+";},function(){return false;})";
t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return "+cond+".then(function(same){return same?new vpPlusView():L.require('view.status.channel_analysis');});}});\n";
if(t.indexOf("'require ui';")<0)rep("'require view';","'require view';'require ui';");
rep("L.resolveDefault(fs.exec('/usr/sbin/iw',['dev']),null),network.getWifiDevices()]).then(([svg,iwDevs,devices])=>{this.iwDevMap=parseIwDevMap(iwDevs?.stdout);",
    "L.resolveDefault(fs.exec('/usr/libexec/wifi-scan',['dev']),null),network.getWifiDevices()]).then(([svg,iwDevs,devices])=>{this.iwDevMap=parseIwDevMap(iwDevs?.stdout);this.vpAth11k=/ath11k=1/.test(iwDevs?.stderr||'');");
rep("return radioDev.getScanList();return this.resolveScanDevice(radioDev).then((scanIfname)=>{if(this.isQcaRadio(radioDev)){",
    "return radioDev.getScanList();if(!this.isQcaRadio(radioDev))return this.resolveScanDevice(radioDev).then((scanIfname)=>vpCa.scan(this,radioDev,scanIfname));return this.resolveScanDevice(radioDev).then((scanIfname)=>{if(this.isQcaRadio(radioDev)){");
rep("radio.refreshPromise=this.requestRadioScan(radio.dev).then(L.bind(function(results){",
    "radio.refreshPromise=this.requestRadioScan(radio.dev).then(L.bind(function(results){try{vpCa.summary(this,radio,results);}catch(e){console.warn(e);}");
rep("this.refreshButton=E('button',{'class':'cbi-button cbi-button-edit','click':()=>this.handleScanRefresh()},[_('Refresh Channels')]);",
    "this.refreshButton=E('button',{'class':'cbi-button cbi-button-edit','click':()=>vpCa.ask(this)},[_('Scan now')]);");
rep("return E('div',{},[h2,tabs]);},handleSaveApply:null","return E('div',{'class':'vp-ca'},[vpCa.style(),h2,tabs]);},handleSaveApply:null");
rep("[E('h2',{'class':'cbi-title-field'},[_('Channel Analysis')]),E('div',{'class':'cbi-title-buttons'},[this.refreshButton])]","[E('div',{},[E('h2',{'class':'cbi-title-field'},[_('Channel Analysis')]),E('div',{'class':'vp-muted vp-sm vp-ca-hint'},_('Shows the last scan. Nothing is scanned until you press Scan now.'))]),E('div',{'class':'cbi-title-buttons'},[this.refreshButton])]");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(OUTDIR,'channel_analysis-plus.js'),t); console.log('built channel_analysis-plus.js',t.length);
