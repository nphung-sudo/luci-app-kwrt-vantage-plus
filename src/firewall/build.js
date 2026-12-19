// node src/firewall/build.js [outdir] -> zones-plus.js rules-plus.js forwards-plus.js  (Firewall pages)
//   *.orig.js = /www/luci-static/resources/view/firewall/{zones,rules,forwards}.js (luci-app-firewall 27.285.42925~8247b3b)
// Without fw4 each page hands over to the stock view (the patches assume luci-app-firewall 27.285 on fw4).
// zones: an Overview box (warnings, everything open to the Internet with target device and online dot, zone x zone
//   matrix), TCP CCA shown read-only from the running kernel (the stock selector wrote an unused uci option),
//   short help on Input/Output/Forward, a note under Enable FullCone NAT (what it does, which firewall applies it, running state, warnings). rules: search, direction filter, direction/default badges, IPv6-only and
//   IPsec/ISAKMP defaults hidden behind a button, disabled rows dimmed (row order untouched). forwards: target
//   device name, online state, missing static lease warning and the outside address under each row.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/firewall');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'fw-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'fw-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
function build(name,patches){
	let t=fs.readFileSync(path.join(d,name+'.orig.js'),'utf8');
	const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error(name+' match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
	/* Without fw4 (older OpenWrt, fw3/iptables) the page hands over to the stock view of the same name, which then
	   renders itself. The check waits for the system features, which are not loaded yet when this file runs. */
	const cond=FORCE_STOCK?"false":"L.hasSystemFeature('firewall4')";
	rep("return view.extend({","\n"+part+"\nconst vpPlusView=view.extend({");
	t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return Promise.resolve(L.probeSystemFeatures()).then(function(){return "+cond+"?new vpPlusView():L.require('view.firewall."+name+"');});}});\n";
	if(t.indexOf("'require dom';")<0)rep("'require view';","'require view';'require dom';");
	patches(rep);
	new Function(t.replace(/'(use strict|require [^']+)';/g,''));
	fs.writeFileSync(path.join(OUTDIR,name+'-plus.js'),t); console.log('built',name+'-plus.js',t.length);
}
build('zones',rep=>{
	rep("load(){return Promise.all([this.callConntrackHelpers(),firewall.getDefaults(),this.getRuntimeStatus()]);","load(){return Promise.all([this.callConntrackHelpers(),firewall.getDefaults(),this.getRuntimeStatus(),vpFw.load()]);");
	rep("const addTCPCCAOption=()=>{const tcpcca=s.option(form.ListValue,'tcpcca',_('TCP CCA'),_('TCP congestion control algorithm.'));tcpcca.value('bbr','bbr');tcpcca.value('cubic','cubic');tcpcca.value('reno','reno');tcpcca.default='cubic';tcpcca.rmempty=false;};",
	    "const addTCPCCAOption=()=>{const tcpcca=s.option(form.DummyValue,'_vp_tcpcca',_('TCP CCA'),_('Running value, set in /etc/sysctl.d. Read-only: the old selector changed nothing.'));tcpcca.cfgvalue=()=>(runtimeStatus&&runtimeStatus.tcp_cca)||'-';};");
	rep("let p=[s.option(form.ListValue,'input',_('Input')),s.option(form.ListValue,'output',_('Output')),s.option(form.ListValue,'forward',_('Forward'))];",
	    "let p=[s.option(form.ListValue,'input',_('Input'),_('Default for traffic to the router itself when a zone sets nothing.')),s.option(form.ListValue,'output',_('Output'),_('Default for traffic sent by the router.')),s.option(form.ListValue,'forward',_('Forward'),_('Default for traffic passing between zones without a forwarding or rule.'))];");
	rep("return mapEl;},this));}});","vpFw.attachZones(mapEl,runtimeStatus);return mapEl;},this));}});");
});
build('rules',rep=>{
	rep("load(){return Promise.all([this.callHostHints(),this.callConntrackHelpers(),uci.load('firewall')]);","load(){return Promise.all([this.callHostHints(),this.callConntrackHelpers(),uci.load('firewall'),vpFw.load()]);");
	rep("return m.render();}});","return m.render().then(function(n){vpFw.attachRules(n);return n;});}});");
});
build('forwards',rep=>{
	rep("load(){return Promise.all([this.callHostHints(),this.callConntrackHelpers(),this.callNetworkDevices(),uci.load('firewall')]);","load(){return Promise.all([this.callHostHints(),this.callConntrackHelpers(),this.callNetworkDevices(),uci.load('firewall'),vpFw.load()]);");
	rep("return m.render();}});","return m.render().then(function(n){vpFw.attachForwards(n);return n;});}});");
});
