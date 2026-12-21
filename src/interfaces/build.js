// node src/interfaces/build.js [outdir] -> interfaces-plus.js  (Network -> Interfaces)
//   interfaces.orig.js = /www/luci-static/resources/view/network/interfaces.js (luci-mod-network 27.285)
// The page first checks that the router's stock interfaces.js is still the exact file this was built from (length);
// otherwise it hands over to the stock view, so a LuCI upgrade never runs a stale copy.
// Adds: Internet overview (address public/private, gateway, DNS, MTU, WAN port speed, IPv6, how you are connected),
//   rows grouped Internet / Local / VPN / Not in use, under each row: role, zone, DHCP range, devices online, bridge
//   ports with link speed (or why it is not in use), shorter RX/TX, Carrier only when absent, confirmations before
//   Restart/Stop/Delete on the Internet interface, the one you are connected through, or a local network,
//   a quieter Delete button, one-line notes on the Devices and Global tabs.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/network');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'if-plus-part.js'),'utf8')+'\n'+fs.readFileSync(path.join(d,'if-vlan-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'if-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
const orig=fs.readFileSync(path.join(d,'interfaces.orig.js'),'utf8');
let t=orig;
const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
rep("return view.extend({poll_status(","\n"+part+"\nconst vpPlusView=view.extend({poll_status(");
const cond=FORCE_STOCK?"Promise.resolve(false)":"L.Request.get(L.resource('view/network/interfaces.js')).then(function(r){return r.ok&&r.text().length=="+orig.length+";},function(){return false;})";
t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return "+cond+".then(function(same){return same?new vpPlusView():L.require('view.network.interfaces');});}});\n";
rep("load(){return Promise.all([network.getDSLModemType(),network.getDevices(),fs.lines('/etc/iproute2/rt_tables'),uci.changes()]);",
    "load(){return Promise.all([network.getDSLModemType(),network.getDevices(),fs.lines('/etc/iproute2/rt_tables'),uci.changes(),vpIf.load()]);");
rep("s.cfgsections=function(){return this.networks.map(function(n){return n.getName()}).filter(function(n){return n!='loopback'});};",
    "s.cfgsections=function(){return vpIf.sortNets(this.networks).map(function(n){return n.getName()}).filter(function(n){return n!='loopback'});};");
rep("'click':iface_updown.bind(this,true,section_id),","'click':vpIf.guard(iface_updown,this,true,section_id),");
rep("'click':iface_updown.bind(this,false,section_id),","'click':vpIf.guard(iface_updown,this,false,section_id),");
rep("s.handleRemove=function(section_id,ev){return network.deleteNetwork(section_id).then(L.bind(function(section_id,ev){return form.GridSection.prototype.handleRemove.apply(this,[section_id,ev]);},this,section_id,ev));};",
    "s.handleRemove=function(section_id,ev){return vpIf.confirmDelete(section_id).then(L.bind(function(ok){if(!ok)return;return network.deleteNetwork(section_id).then(L.bind(function(section_id,ev){return form.GridSection.prototype.handleRemove.apply(this,[section_id,ev]);},this,section_id,ev));},this));};");
rep("_('RX'),(cond02)?'%.2mB (%d %s)'.format(maindev.getRXBytes(),maindev.getRXPackets(),_('Pkts.')):null,",
    "_('RX'),(cond02)?(with_device?'%.2mB (%d %s)'.format(maindev.getRXBytes(),maindev.getRXPackets(),_('Pkts.')):'%.1mB'.format(maindev.getRXBytes())):null,");
rep("_('TX'),(cond02)?'%.2mB (%d %s)'.format(maindev.getTXBytes(),maindev.getTXPackets(),_('Pkts.')):null,",
    "_('TX'),(cond02)?(with_device?'%.2mB (%d %s)'.format(maindev.getTXBytes(),maindev.getTXPackets(),_('Pkts.')):'%.1mB'.format(maindev.getTXBytes())):null,");
rep("_('Carrier'),(cond03)?_('Present'):_('Absent'),","_('Carrier'),(cond03)?(with_device?_('Present'):null):_('Absent'),");
rep("then(L.bind(this.poll_status,this,nodes));},this),5);return nodes;},this,m));}});",
    "then(L.bind(function(nets){this.poll_status(nodes,nets);vpIf.paint(nodes,nets);},this));},this),5);return vpIf.attach(nodes);},this,m));}});");
rep("s=m.section(form.GridSection,'device',_('Devices'));s.addremove=true;s.anonymous=true;s.addbtntitle=_('Add device configuration…');s.cfgsections=function(){const sections=uci.sections('network','device');const section_ids=sections.sort(function(a,b){return L.naturalCompare(a.name,b.name)}).map(function(s){return s['.name']});",
    "s=m.section(form.GridSection,'device',_('Devices'));s.addremove=true;s.anonymous=true;s.addbtntitle=_('Add device configuration…');s.cfgsections=function(){return vpIf.sortDevs(this.vpStockSections());};s.vpStockSections=function(){const sections=uci.sections('network','device');const section_ids=sections.sort(function(a,b){return L.naturalCompare(a.name,b.name)}).map(function(s){return s['.name']});");
rep("s.handleRemove=function(section_id){const name=uci.get('network',section_id,'name');",
    "s.handleRemove=function(section_id,ev){if(!(ev&&ev.vpOk)){const self=this,args=arguments;return vpIf.confirmUnconf(section_id).then(function(ok){if(ok)return self.handleRemove(section_id,{vpOk:true});});}const name=uci.get('network',section_id,'name');");
rep("s.addModalOptions=function(s){const isNew=",
    "s.addModalOptions=function(s){return Promise.resolve(this.vpStockModal(s)).then(function(){vpVl.addPortTab(s,getDevice(s.section));});};s.vpStockModal=function(s){const isNew=");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(OUTDIR,'interfaces-plus.js'),t); console.log('built interfaces-plus.js',t.length);
