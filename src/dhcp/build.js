// node src/dhcp/build.js -> htdocs/luci-static/resources/view/network/dhcp-plus.js  (DHCP page with a clearer Leases tab: stock dhcp.orig.js + dhcp-plus-part.js + dhcp-plus.css)
//   dhcp.orig.js = /www/luci-static/resources/view/network/dhcp.js (luci-mod-network 27.285.42925~8247b3b)
// Overview tab: one panel per DHCP network (interface, DHCP settings, address use, who is online by kind,
//   Wi-Fi on it, firewall zone, problems -> jumps to Static Leases filtered).
// Static Leases tab: search + network/tag filter + Problems,
// a Status column (online dot; warns when a device gets another IP, same IP/MAC twice, IP outside every network),
// rarely used columns (DUID, IPv6 token, Match tag) only in the Edit dialog,
// dnsmasq / odhcpd tabs: a summary box (service state, what it hands out, DNS port, upstream, warnings; IPv6 per network),
//   Relay/Tags/PXE tabs, extra instances and odhcpd file paths behind "Show advanced" (shown anyway when configured),
//   a confirm dialog before DHCPv4 moves to odhcpd.
// Active Leases tab: the devices that have no static lease with a "Make static" button. Saving still goes through the stock form.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUT=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/network/dhcp-plus.js');
let t=fs.readFileSync(path.join(d,'dhcp.orig.js'),'utf8');
let part=fs.readFileSync(path.join(d,'dhcp-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'dhcp-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
function rep(a,b){if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);}
rep("const listServices=rpc.declare({object:'service',method:'list',expect:{'':{}}});",
    "const listServices=rpc.declare({object:'service',method:'list',expect:{'':{}}});\n"+part);
rep("'require validation';","'require validation';'require fs';");
rep("listServices(),]);","listServices(),callDHCPLeases().catch(function(){return{};}),L.resolveDefault(fs.read('/proc/net/arp'),''),L.resolveDefault(uci.load(['wireless','firewall']),null),]);");
rep("render([hosts,duids,pools,networks,macdata,devices,services]){","render([hosts,duids,pools,networks,macdata,devices,services,leaseinfo,arp]){");
rep("this.add_leases_cfg(m,hosts,duids,pools,macdata);","vpDhcp.nets=networks;let vo=m.section(form.TypedSection,'__overview__',_('Overview'));vo.hidetitle=true;vo.anonymous=true;vo.cfgsections=function(){return['__overview__']};vo.option(VPDhcpOv,'__vp_ov__');this.add_leases_cfg(m,hosts,duids,pools,macdata,leaseinfo,arp);");
rep("add_leases_cfg(m,hosts,duids,pools,macdata){","add_leases_cfg(m,hosts,duids,pools,macdata,leaseinfo,arp){");
rep("o=s.option(form.SectionValue,'__static_leases__'","s.option(VPDhcpTop,'__vp_top__');o=s.option(form.SectionValue,'__static_leases__'");
rep("ss=o.subsection;ss.anonymous=true;ss.addremove=true;ss.sortable=true;ss.nodescriptions=true;ss.max_cols=8;",
    "ss=o.subsection;ss.anonymous=true;ss.addremove=true;ss.sortable=true;ss.nodescriptions=true;ss.max_cols=8;vpDhcp.init(ss,pools,leaseinfo,arp);");
rep("so=ss.option(form.Value,'leasetime'","so=ss.option(form.DummyValue,'__vp_state__',_('Status'));so.modalonly=false;so.textvalue=function(sid){return vpDhcp.cell(sid);};so=ss.option(form.Value,'leasetime'");
rep("so.validate=validateDUIDIAID;","so.validate=validateDUIDIAID;so.modalonly=true;");
rep("so.datatype='and(rangelength(0,16),hexstring)';","so.datatype='and(rangelength(0,16),hexstring)';so.modalonly=true;");
rep("so.optional=true;so=ss.option(form.Value,'instance',_('Instance'),_('Dnsmasq instance to which this DHCP host","so.optional=true;so.modalonly=true;so=ss.option(form.Value,'instance',_('Instance'),_('Dnsmasq instance to which this DHCP host");
rep("so=ss.option(form.Flag,'broadcast',_('Broadcast'),_('Force broadcast DHCP response.'));","so.modalonly=true;/* instance */so=ss.option(form.Flag,'broadcast',_('Broadcast'),_('Force broadcast DHCP response.'));so.modalonly=true;");
rep("so=ss.option(form.Flag,'dns',_('Forward/reverse DNS'),_('Add static forward and reverse DNS entries for this host.'));","so=ss.option(form.Flag,'dns',_('Forward/reverse DNS'),_('Add static forward and reverse DNS entries for this host.'));so.modalonly=true;");
// static and active leases on separate tabs
rep("s=m.section(form.TypedSection,'__leases__',_('Leases'));","s=m.section(form.TypedSection,'__leases__',_('Static Leases'));");
rep("s.option(CBILeaseStatus,'__status__');","s=m.section(form.TypedSection,'__active__',_('Active Leases'));s.hidetitle=true;s.anonymous=true;s.cfgsections=function(){return['__active__']};s.option(VPDhcpDyn,'__vp_dyn__');s.option(CBILeaseStatus,'__status__');");
rep("const leases6=Array.isArray(leaseinfo.dhcp6_leases)?leaseinfo.dhcp6_leases:[];","const leases6=Array.isArray(leaseinfo.dhcp6_leases)?leaseinfo.dhcp6_leases:[];vpDhcp.update(leases);");
rep("return mapEl;","vpDhcp.attach(mapEl);return mapEl;");
// dnsmasq default is 1000 when Max. DHCP leases is empty (the stock form showed 150)
rep("o.datatype='uinteger';o.placeholder=150;","o.datatype='uinteger';o.placeholder=1000;");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(OUT,t); console.log('built',path.basename(OUT),t.length);
