// node src/wireless/build.js [outdir] -> wireless-plus.js  (Network -> Wireless -> Overview)
//   wireless.orig.js = /www/luci-static/resources/view/network/wireless.js (luci-mod-network 27.285, Kwrt build)
// The page first checks that the router's stock wireless.js is still the exact file this was built from (length);
// otherwise it hands over to the stock view, so a LuCI upgrade never runs a stale copy.
// Adds: "Wi-Fi at a glance" (one card per band: SSIDs, hidden, security, network, channel/width, power, country,
//   clients, channel busy now from /usr/libexec/wifi-plus-info survey deltas, ath11k 5 GHz hang signs, autoreboot
//   watchdog state), confirmations before radio Restart (5 GHz on ath11k may reboot the router), Disable and Remove
//   (how many devices lose Wi-Fi, "you are connected through it"), a quieter Remove button, and a compact station
//   list (band badge, Good/Fair/Weak signal, connected time, "this is you", rates as "tx / rx Mb/s", no overflow).
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/network');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'wl-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'wl-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
const orig=fs.readFileSync(path.join(d,'wireless.orig.js'),'utf8');
let t=orig;
const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
rep("return view.extend({poll_status:function(map,data){","\n"+part+"\nconst vpPlusView=view.extend({poll_status:function(map,data){");
const cond=FORCE_STOCK?"Promise.resolve(false)":"L.Request.get(L.resource('view/network/wireless.js')).then(function(r){return r.ok&&r.text().length=="+orig.length+";},function(){return false;})";
t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return "+cond+".then(function(same){return same?new vpPlusView():L.require('view.network.wireless');});}});\n";
rep("load:function(){return Promise.all([uci.changes(),uci.load('wireless'),uci.load('system'),firewall.getZones(),callSystemBoard()])",
    "load:function(){return Promise.all([uci.changes(),uci.load('wireless'),uci.load('system'),firewall.getZones(),callSystemBoard(),vpWl.load()])");
rep("hint=name||ipv4||ipv6||'?';let row=[","hint=name||ipv4||ipv6||'?';hint=vpWl.host(bss,hint);let row=[");
rep("render_signal_badge(Math.min((bss.signal+110)/70*100,100),bss.signal,bss.noise),E('span',{},[E('span',format_wifirate(bss.rx)),E('br'),E('span',format_wifirate(bss.tx))])];",
    "vpWl.signal(bss),vpWl.rate(bss)];vpWl.tweakRow(bss,row);");
rep("'click':ui.createHandlerFn(this,radio_restart,section_id)},_('Restart'))","'click':ui.createHandlerFn(this,vpWl.guard(this,radio_restart,'restart',section_id))},_('Restart'))");
rep("'click':ui.createHandlerFn(this,network_updown,section_id,this.map)},isDisabled?","'click':ui.createHandlerFn(this,vpWl.guard(this,network_updown,'toggle',section_id,this.map))},isDisabled?");
rep("s.handleRemove=function(section_id,ev){const radioNet=this.lookupRadioOrNetwork(section_id);","s.handleRemove=function(section_id,ev){if(!(ev&&ev.vpOk))return vpWl.confirmRemove(this,section_id,ev);const radioNet=this.lookupRadioOrNetwork(section_id);");
rep(".then(L.bind(this.poll_status,this,nodes));},this),5);const table=",".then(L.bind(function(d){const r=this.poll_status(nodes,d);vpWl.paint(vpWl.root,d);return r;},this));},this),5);const table=");
rep("_('RX Rate / TX Rate'))","_('Rate (to / from device)'))");
rep("return E([nodes,E('h3',_('Associated Stations')),table]);","return vpWl.wrap(nodes,E('h3',_('Associated Stations')),table);");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(OUTDIR,'wireless-plus.js'),t); console.log('built wireless-plus.js',t.length);
