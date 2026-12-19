// node src/dns/build.js -> dns-plus.js  (DNS page: stock dns.orig.js + dns-plus-part.js + dns-plus.css)
//   dns.orig.js = /www/luci-static/resources/view/network/dns.js (luci-mod-network 27.285.42925~8247b3b)
// Overview of the DNS server in use, detected from the DNS software installed (AdGuard Home, SmartDNS, MosDNS, ...):
// path, warnings, health checks, statistics and recent queries (dns-plus-log), installed software, a switch between
// servers (dns-plus-mode: preview first, undone after 90 s unless kept); stock dnsmasq tabs below (General, Local names,
// Forwards first; rare ones behind "Show advanced tabs"), names served from static leases.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUT=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/network/dns-plus.js');
let t=fs.readFileSync(path.join(d,'dns.orig.js'),'utf8');
let part=fs.readFileSync(path.join(d,'dns-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'dns-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
function rep(a,b){if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);}
rep("'require validation';","'require validation';'require fs';'require ui';");
rep("const callHostHints=","\n"+part+"\nconst callHostHints=");
rep("load(){return Promise.all([callHostHints(),uci.load('firewall')]);","load(){return Promise.all([callHostHints(),uci.load('firewall'),L.resolveDefault(fs.exec('/usr/libexec/dns-plus-info'),null).then(function(r){try{return JSON.parse(r.stdout);}catch(e){return {};}})]);");
rep("render([hosts]){","render([hosts,vpFw,vpInfo]){");
rep("s.tab('general',_('General'));s.tab('cache',_('Cache'));s.tab('devices',_('Devices &amp; Ports'));s.tab('dnsrecords',_('DNS Records'));s.tab('dnssecopt',_('DNSSEC'));s.tab('filteropts',_('Filter'));s.tab('forward',_('Forwards'));",
    "s.tab('general',_('General'));s.tab('dnsrecords',_('Local names'));s.tab('forward',_('Forwards'));s.tab('cache',_('Cache'));s.tab('devices',_('Devices &amp; Ports'));s.tab('dnssecopt',_('DNSSEC'));s.tab('filteropts',_('Filter'));");
rep("return m.render();}});","return m.render().then(function(n){vpDns.attach(n,vpInfo,hosts);return n;});}});");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(OUT,t); console.log('built',path.basename(OUT),t.length);
