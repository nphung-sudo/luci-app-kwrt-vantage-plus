'use strict';'require view';'require dom';'require poll';'require fs';'require ui';'require uci';'require rpc';'require form';'require network';'require firewall';'require tools.widgets as widgets';'require tools.network as nettools';const callNetworkDeviceStatus=rpc.declare({object:'network.device',method:'status',params:['name'],expect:{'':{}}});var isReadonlyView=!L.hasViewPermission()||null;function count_changes(section_id){var changes=ui.changes.changes,n=0;if(!L.isObject(changes))
return n;if(Array.isArray(changes.network))
for(let c of changes.network)
n+=(c[1]==section_id);if(Array.isArray(changes.dhcp))
for(let c of changes.dhcp)
n+=(c[1]==section_id);return n;}
function render_iface(dev,alias){var type=dev?dev.getType():'ethernet',up=dev?dev.isUp():false;return E('span',{class:'cbi-tooltip-container'},[E('img',{'class':'middle','src':L.resource('icons/%s%s.svg').format(alias?'alias':type,up?'':'_disabled')}),E('span',{'class':'cbi-tooltip ifacebadge large'},[E('img',{'src':L.resource('icons/%s%s.svg').format(type,up?'':'_disabled')}),L.itemlist(E('span',{'class':'left'}),[_('Type'),dev?dev.getTypeI18n():null,_('Device'),dev?dev.getName():_('Not present'),_('Connected'),up?_('yes'):_('no'),_('MAC'),dev?dev.getMAC():null,_('RX'),dev?'%.2mB (%d %s)'.format(dev.getRXBytes(),dev.getRXPackets(),_('Pkts.')):null,_('TX'),dev?'%.2mB (%d %s)'.format(dev.getTXBytes(),dev.getTXPackets(),_('Pkts.')):null])])]);}
function render_status(node,ifc,with_device){let desc=null;if(ifc.isDynamic())
desc=_('Virtual dynamic interface');else if(ifc.isAlias())
desc=_('Alias Interface');else if(!uci.get('network',ifc.getName()))
return L.itemlist(node,[null,E('em',_('Interface is marked for deletion'))]);desc=desc?'%s (%s)'.format(desc,ifc.getI18n()):ifc.getI18n();const changecount=with_device?0:count_changes(ifc.getName());const maindev=ifc.getL3Device()??ifc.getDevice();const macaddr=maindev?maindev.getMAC():null;const carrier=maindev?maindev.getCarrier():null;const cond00=!changecount&&!ifc.isDynamic()&&!ifc.isAlias();const cond01=cond00&&macaddr;const cond02=cond00&&maindev;const cond03=cond00&&carrier;function addEntries(label,array){return Array.isArray(array)?array.flatMap((item)=>[label,item]):[label,null];}
return L.itemlist(node,[_('Protocol'),with_device?null:(desc||'?'),_('Device'),with_device?(maindev?maindev.getShortName():E('em',_('Not present'))):null,_('Carrier'),(cond03)?(with_device?_('Present'):null):_('Absent'),_('Uptime'),(!changecount&&ifc.isUp())?'%t'.format(ifc.getUptime()):null,_('MAC'),(cond01)?macaddr:null,_('RX'),(cond02)?(with_device?'%.2mB (%d %s)'.format(maindev.getRXBytes(),maindev.getRXPackets(),_('Pkts.')):'%.1mB'.format(maindev.getRXBytes())):null,_('TX'),(cond02)?(with_device?'%.2mB (%d %s)'.format(maindev.getTXBytes(),maindev.getTXPackets(),_('Pkts.')):'%.1mB'.format(maindev.getTXBytes())):null,...addEntries(_('IPv4'),changecount?[]:ifc.getIPAddrs()),...addEntries(_('IPv6'),changecount?[]:ifc.getIP6Addrs()),...addEntries(_('IPv6-PD'),changecount?null:ifc.getIP6Prefixes?.()),_('Information'),with_device?null:(ifc.get('disabled')!='1'?null:_('Interface disabled')),_('Information'),with_device?null:(ifc.get('auto')!='0'?null:_('Not started on boot')),...addEntries(_('Error'),ifc.getErrors()),null,changecount?E('a',{href:'#',click:L.bind(ui.changes.displayChanges,ui.changes)},_('Interface has %d pending changes').format(changecount)):null]);}
function render_modal_status(node,ifc){const dev=ifc?(ifc.getL3Device()??ifc.getDevice()):null;dom.content(node,[E('img',{'src':L.resource('icons/%s%s.svg').format(dev?dev.getType():'ethernet',ifc.isUp()?'':'_disabled'),'title':dev?dev.getTypeI18n():_('Not present')}),ifc?render_status(E('span'),ifc,true):E('em',_('Interface not present or not connected yet.'))]);return node;}
function render_ifacebox_status(node,ifc){const dev=ifc.getL3Device()||ifc.getDevice();const subdevs=dev?dev.getPorts():null;const c=[render_iface(dev,ifc.isAlias())];if(subdevs&&subdevs.length){var sifs=[' ('];for(var j=0;j<subdevs.length;j++)
sifs.push(render_iface(subdevs[j]));sifs.push(')');c.push(E('span',{},sifs));}
c.push(E('br'));c.push(E('small',{},ifc.isAlias()?_('Alias of "%s"').format(ifc.isAlias()):(dev?dev.getName():E('em',_('Not present')))));dom.content(node,c);return firewall.getZoneByNetwork(ifc.getName()).then(L.bind(function(zone){this.style.backgroundColor=zone?zone.getColor():'#EEEEEE';this.title=zone?_('Part of zone %q').format(zone.getName()):_('No zone assigned');},node.previousElementSibling));}
function iface_updown(up,id,ev,force){const row=document.querySelector('.cbi-section-table-row[data-sid="%s"]'.format(id));const dsc=row.querySelector('[data-name="_ifacestat"] > div');const btns=row.querySelectorAll('.cbi-section-actions .reconnect, .cbi-section-actions .down');btns[+!up].blur();btns[+!up].classList.add('spinning');btns[0].disabled=true;btns[1].disabled=true;if(!up){L.resolveDefault(fs.exec_direct('/usr/libexec/luci-peeraddr')).then(function(res){var info=null;try{info=JSON.parse(res);}catch(e){}
if(L.isObject(info)&&Array.isArray(info.inbound_interfaces)&&info.inbound_interfaces.filter(function(i){return i==id})[0]){ui.showModal(_('Confirm disconnect'),[E('p',_('You appear to be currently connected to the device via the "%h" interface. Do you really want to shut down the interface?').format(id)),E('div',{'class':'button-row'},[E('button',{'class':'btn cbi-button cbi-button-neutral','click':function(ev){btns[1].classList.remove('spinning');btns[1].disabled=false;btns[0].disabled=false;ui.hideModal();}},_('Cancel')),' ',E('button',{'class':'btn cbi-button cbi-button-negative important','click':function(ev){dsc.setAttribute('disconnect','');dom.content(dsc,E('em',_('Interface is shutting down...')));ui.hideModal();}},_('Disconnect'))])]);}
else{dsc.setAttribute('disconnect','');dom.content(dsc,E('em',_('Interface is shutting down...')));}});}
else{dsc.setAttribute(up?'reconnect':'disconnect',force?'force':'');dom.content(dsc,E('em',up?_('Interface is reconnecting...'):_('Interface is shutting down...')));}}
function get_netmask(s,use_cfgvalue){const readfn=use_cfgvalue?'cfgvalue':'formvalue';const addrs=L.toArray(s[readfn](s.section,'ipaddr'));const mask=s[readfn](s.section,'netmask');const firstsubnet=mask?addrs[0]+'/'+mask:addrs.filter(function(a){return a.indexOf('/')>0})[0];if(firstsubnet==null)
return null;let subnetmask=firstsubnet.split('/')[1];if(!isNaN(subnetmask))
subnetmask=network.prefixToMask(+subnetmask);return subnetmask;}
function has_peerdns(proto){switch(proto){case'dhcp':case'dhcpv6':case'qmi':case'ppp':case'pppoe':case'pppoa':case'pptp':case'openvpn':case'sstp':return true;}
return false;}
function has_sourcefilter(proto){switch(proto){case'3g':case'dhcpv6':case'directip':case'mbim':case'modemmanager':case'ncm':case'ppp':case'pppoa':case'pppoe':case'pptp':case'qmi':case'quectel':return true;}
return false;}

/* kwrt-vantage-plus: helpers for the Interfaces page (interfaces-plus).
   Adds an Internet overview, groups the rows by role, shows zone, DHCP range, devices online and port speeds under
   each row, and asks before Restart/Stop/Delete on an interface whose loss would cut the Internet or this page.
   Read-only: every change still goes through the stock form and buttons. */
const vpIf={
	css:".vp-if h3 { margin: 0 0 8px; }\n.vp-ov { padding: 14px 18px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 8px; }\n.vp-ovl { font-size: 1.05em; }\n.vp-kv { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px 18px; }\n.vp-kv > div { display: flex; flex-direction: column; gap: 1px; }\n.vp-muted { color: var(--text-3, #888); }\n.vp-sm { font-size: .85em; }\n.vp-mono { font-family: var(--v-mono, monospace); font-size: .9em; }\n.vp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; vertical-align: middle; }\n.vp-on { background: var(--ok, #3fb950); }\n.vp-off { background: var(--text-3, #888); opacity: .5; }\n.vp-warns { display: flex; flex-direction: column; gap: 4px; }\n.vp-iss { font-size: .88em; line-height: 1.35; }\n.vp-iss.vp-warn { color: var(--warn, #d29922); }\n.vp-iss.vp-err { color: var(--err, #e5534b); }\n.vp-ifx { margin-top: 8px; display: flex; flex-direction: column; gap: 3px; }\n.vp-bdg { display: flex; flex-wrap: wrap; gap: 6px; }\n.vp-badge { padding: 1px 8px; border-radius: 999px; font-size: .78em; font-weight: 600; border: 1px solid transparent; }\n.vp-r-wan { color: var(--accent, #c6e02a); background: color-mix(in srgb, var(--accent, #c6e02a) 14%, transparent); }\n.vp-r-lan { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.vp-r-vpn { color: #6cb6ff; background: color-mix(in srgb, #6cb6ff 14%, transparent); }\n.vp-r-off { color: var(--text-3, #888); background: color-mix(in srgb, var(--text-3, #888) 14%, transparent); }\n.vp-zone { color: var(--text-2, #aaa); border-color: var(--line, rgba(127,127,127,.3)); }\n.vp-here { color: var(--warn, #d29922); border-color: color-mix(in srgb, var(--warn, #d29922) 50%, transparent); }\n.vp-ports { display: flex; flex-wrap: wrap; gap: 4px 14px; }\n.vp-port { white-space: nowrap; }\ntr.vp-grp td { padding: 14px 4px 4px !important; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); font-weight: 600; border: 0 !important; background: transparent !important; }\ntr.vp-grp[data-r=\"off\"] td { text-transform: none; letter-spacing: 0; font-size: .82em; font-weight: 500; }\ntr.vp-dim > td:not(.cbi-section-actions) { opacity: .55; }\n#cbi-network-interface .cbi-section-actions .cbi-button-remove { background: transparent !important; color: var(--text-3, #888) !important; border-color: var(--line, rgba(127,127,127,.35)) !important; }\n#cbi-network-interface .cbi-section-actions .cbi-button-remove:hover { color: var(--err, #e5534b) !important; border-color: var(--err, #e5534b) !important; }\n.vp-note { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; font-size: .88em; border: 1px solid var(--line, rgba(127,127,127,.3)); color: var(--text-2, #aaa); }\n\n.vp-dx { margin-top: 4px; }\n#cbi-network-device td[data-name=\"name\"] { min-width: 300px; }\ntr.vp-systg td a { color: var(--text-3, #888); text-decoration: underline dotted; }\n#cbi-network-device td[data-name=\"type\"] { white-space: nowrap; }\ntr.vp-systg td { text-transform: none !important; letter-spacing: 0 !important; font-size: .82em !important; font-weight: 500 !important; }\n.vp-vlan { margin: 18px 0 6px; padding: 14px 16px; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 10px; display: flex; flex-direction: column; gap: 10px; }\n.vp-vlan h4 { margin: 0; }\n.vp-vtw { overflow-x: auto; }\n.vp-vt { border-collapse: collapse; }\n.vp-vt th, .vp-vt td { padding: 6px 10px; text-align: left; vertical-align: middle; border-bottom: 1px solid var(--line, rgba(127,127,127,.2)); white-space: nowrap; }\n.vp-vt th { font-size: .8em; color: var(--text-3, #888); font-weight: 600; }\n.vp-vid { font-family: var(--v-mono, monospace); font-weight: 700; }\n.vp-cell { min-width: 96px; }\n.vp-c-up { color: var(--ok, #3fb950); font-weight: 600; }\n.vp-c-u { color: var(--ok, #3fb950); }\n.vp-c-t { color: #6cb6ff; font-weight: 600; }\n.vp-c-no { color: var(--text-3, #888); }\n.vp-vadd { display: flex; align-items: center; gap: 8px; }\n.vp-vin { width: 90px !important; }\n.vp-quiet { background: transparent !important; color: var(--text-3, #888) !important; border-color: var(--line, rgba(127,127,127,.35)) !important; }\n.vp-pv { display: flex; flex-direction: column; gap: 10px; max-width: 640px; }\n.vp-mrow { display: block; cursor: pointer; }\n.vp-mrow .vp-sm { margin-left: 22px; }\n.vp-pbody { display: flex; flex-direction: column; gap: 8px; margin-left: 22px; }\n.vp-kvrow { display: grid; grid-template-columns: 180px 1fr; align-items: center; gap: 10px; }\n.vp-tags { display: flex; flex-wrap: wrap; gap: 6px 16px; }\n.vp-vlan > button { align-self: flex-start; width: auto !important; }\n.vp-panel { margin: 0 0 16px; padding: 14px 16px; border-radius: 12px; background: color-mix(in srgb, var(--text-3, #888) 8%, transparent); border: 1px solid var(--line, rgba(127,127,127,.3)); display: flex; flex-direction: column; gap: 10px; }\n.vp-pnl-row { display: flex; flex-wrap: wrap; gap: 18px; align-items: stretch; }\n.vp-pnl-ports, .vp-pnl-wifi { display: flex; gap: 10px; flex-wrap: wrap; }\n.vp-pnl-wifi { padding-left: 18px; border-left: 1px dashed var(--line, rgba(127,127,127,.35)); }\n.vp-pt { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 104px; padding: 10px 6px 8px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.35)); background: var(--bg-2, rgba(0,0,0,.25)); color: inherit; font: inherit; cursor: pointer; }\nbutton.vp-pt:hover { border-color: var(--accent, #c6e02a); }\n.vp-pt-wifi { cursor: default; width: 120px; }\n.vp-pt-led { position: absolute; top: 8px; right: 8px; width: 8px; height: 8px; border-radius: 50%; background: var(--text-3, #888); opacity: .4; }\n.vp-pt-up .vp-pt-led { background: var(--ok, #3fb950); opacity: 1; box-shadow: 0 0 6px var(--ok, #3fb950); }\n.vp-pt-jack { width: 34px; height: 26px; border: 2px solid var(--text-3, #888); border-radius: 3px; position: relative; margin-top: 4px; }\n.vp-pt-up .vp-pt-jack { border-color: var(--text-1, #ddd); }\n.vp-pt-tab { position: absolute; bottom: -2px; left: 50%; transform: translateX(-50%); width: 14px; height: 7px; border: 2px solid inherit; border-color: inherit; border-bottom: 0; background: var(--bg-2, #111); }\n.vp-pt-wan .vp-pt-jack { border-color: var(--accent, #c6e02a); }\n.vp-pt-name { font-weight: 700; font-size: .85em; letter-spacing: .04em; }\n.vp-pt-sp { font-family: var(--v-mono, monospace); font-size: .8em; color: var(--text-2, #aaa); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.vp-pt-vl { font-size: .72em; color: #6cb6ff; text-align: center; }\n.vp-pt-ip { font-family: var(--v-mono, monospace); font-size: .72em; color: var(--text-2, #aaa); }\n.vp-iplink { white-space: nowrap; }\n.vp-ipbox { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line, rgba(127,127,127,.3)); }\n.vp-glsum { display: flex; flex-wrap: wrap; gap: 8px 28px; padding: 10px 14px; margin: 0 0 12px; border-radius: 8px; border: 1px solid var(--line, rgba(127,127,127,.3)); }\n.vp-glhead { margin: 6px 0 2px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); font-weight: 600; }\ndetails.vp-glunused { margin-top: 14px; padding: 8px 0 0; border-top: 1px dashed var(--line, rgba(127,127,127,.35)); }\ndetails.vp-glunused > summary { cursor: pointer; color: var(--text-3, #888); font-size: .88em; padding: 4px 0 8px; }\ndetails.vp-glunused .cbi-value { opacity: .8; }\n.vp-glwhy { margin-top: 4px; font-style: italic; }\n.vp-glwarn { margin-top: 6px; }",
	callRead:rpc.declare({object:'file',method:'read',params:['path'],expect:{data:''}}),
	peer:{},arp:{},arpAt:0,roles:{},nets:[],wifi:{},
	ORDER:{wan:0,lan:1,vpn:2,off:3},
	load(){
		const self=this;
		return Promise.all([
			L.resolveDefault(fs.exec_direct('/usr/libexec/luci-peeraddr'),''),
			self.loadArp(),
			L.resolveDefault(uci.load('dhcp'),null),
			L.resolveDefault(network.getWifiNetworks(),[]),
			L.resolveDefault(network.getDevices(),[]),
			L.resolveDefault(network.getNetworks(),[]),
			L.resolveDefault(fs.stat('/sys/module/qca_nss_drv'),null)
		]).then(function(r){
			self.nss=!!r[6];
			self.devs=r[4]||[];if(r[5]&&r[5].length&&!self.nets.length)self.nets=r[5];
			self.wifi={};
			(r[3]||[]).forEach(function(wn){try{const f=wn.getFrequency(),b=wn.getBand?wn.getBand():null;self.wifi[wn.getIfname()]={ssid:wn.getActiveSSID()||wn.getSSID(),band:b?b.replace('g',' GHz'):(f?(f<3?'2.4 GHz':(f<5.9?'5 GHz':'6 GHz')):'')};}catch(e){}});
			try{self.peer=JSON.parse(r[0])||{};}catch(e){self.peer={};}
		});
	},
	loadArp(){
		const self=this;
		return L.resolveDefault(self.callRead('/proc/net/arp'),'').then(function(txt){
			const a={};
			String(txt||'').split('\n').slice(1).forEach(function(l){const c=l.trim().split(/\s+/);if(c.length>=6&&c[2]!='0x0')(a[c[5]]=a[c[5]]||[]).push(c[0]);});
			self.arp=a;self.arpAt=Date.now();
		});
	},
	ip2n(ip){const p=String(ip).split('.');return p.length==4?((+p[0]<<24)>>>0)+(+p[1]<<16)+(+p[2]<<8)+(+p[3]):null;},
	n2ip(n){return [n>>>24,(n>>>16)&255,(n>>>8)&255,n&255].join('.');},
	inNet(ip,cidr){const c=String(cidr).split('/'),a=this.ip2n(ip),b=this.ip2n(c[0]),m=+c[1];if(a==null||b==null||!(m>=0))return false;const mask=m?(~0<<(32-m))>>>0:0;return ((a&mask)>>>0)==((b&mask)>>>0);},
	isPrivate(ip){return ['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','100.64.0.0/10'].some(L.bind(function(c){return this.inNet(ip,c);},this));},
	zoneOf(name){return uci.sections('firewall','zone').filter(function(z){return L.toArray(z.network).indexOf(name)>=0;})[0]||null;},
	dev(ifc){return ifc.getL3Device()||ifc.getDevice();},
	role(ifc){
		const z=this.zoneOf(ifc.getName()),proto=ifc.getProtocol(),d=this.dev(ifc),dn=d?d.getName():'';
		if(ifc.get('disabled')=='1'||(ifc.get('auto')=='0'&&!ifc.isUp()))return 'off';
		if((z&&z.masq=='1')||ifc.getGatewayAddr())return 'wan';
		if(/^(wireguard|openvpn|zerotier|vpnc|openconnect|pptp|l2tp)$/.test(proto)||/^(tailscale|wg|tun|tap|zt|ts)/.test(dn)||(z&&/tailscale|vpn|wg/.test(z.name)))return 'vpn';
		return 'lan';
	},
	sortNets(nets){
		const self=this;
		self.nets=nets;self.roles={};
		nets.forEach(function(n){self.roles[n.getName()]=self.role(n);});
		return nets.slice().sort(function(a,b){
			const ra=self.ORDER[self.roles[a.getName()]],rb=self.ORDER[self.roles[b.getName()]];
			if(ra!=rb)return ra-rb;
			const ua=a.getGatewayAddr()?0:1,ub=b.getGatewayAddr()?0:1;if(ua!=ub)return ua-ub;
			if(a.getName()=='lan')return -1;if(b.getName()=='lan')return 1;
			return a.getName()<b.getName()?-1:1;
		});
	},
	/* the interface this browser reaches the router through (luci-peeraddr misses VPN devices) */
	via(){
		const p=this.peer||{},ra=p.remote_addr||'',l=L.toArray(p.inbound_interfaces).filter(function(x){return x;});
		if(l.length)return {name:l[0],addr:ra};
		for(const n of this.nets){for(const a of n.getIPAddrs()){if(this.inNet(ra,a))return {name:n.getName(),addr:ra};}}
		if(this.inNet(ra,'100.64.0.0/10')){const t=this.nets.filter(L.bind(function(n){return this.roles[n.getName()]=='vpn';},this))[0];return {name:t?t.getName():'tailscale',addr:ra,vpn:true};}
		return ra?{name:null,addr:ra}:null;
	},
	viaNeedsWan(){const v=this.via();return !!(v&&v.name&&(this.roles[v.name]=='vpn'||this.roles[v.name]=='wan'));},
	speed(d){try{const s=d.getSpeed(),c=d.getCarrier();if(!c||s==null||s<0)return c===false?_('no link'):'';return s>=1000?(s/1000)+' Gb/s':s+' Mb/s';}catch(e){return '';}},
	dhcp(name,ifc){
		const s=uci.sections('dhcp','dhcp').filter(function(x){return x.interface==name;})[0];
		if(!s)return null;
		if(s.ignore=='1')return _('DHCP server off');
		const a=(ifc.getIPAddrs()[0]||'').split('/');const base=this.ip2n(a[0]),m=+a[1];
		const st=+(s.start||100),lim=+(s.limit||150);
		if(base==null||!(m>0))return _('DHCP on');
		const net=(base&((~0<<(32-m))>>>0))>>>0;
		return _('DHCP %s – %s').format(this.n2ip(net+st),this.n2ip(net+st+lim-1));
	},
	ago(sec){return '%t'.format(sec||0);},
	ROLE_I18N(){return {wan:_('Internet'),lan:_('Local network'),vpn:_('VPN'),off:_('Not in use')};},
	GROUP_I18N(){return {wan:_('Internet'),lan:_('Local networks'),vpn:_('VPN'),off:_('Not in use: not started on boot or disabled. Kept for later; safe to ignore.')};},

	/* ---- Internet overview ---- */
	overview(){
		const self=this,nets=this.nets,wan=nets.filter(function(n){return self.roles[n.getName()]=='wan';});
		const act=wan.filter(function(n){return n.isUp()&&n.getGatewayAddr();})[0]||wan.filter(function(n){return n.isUp();})[0];
		const rows=[],w=[];
		if(act){
			const ip=act.getIPAddrs()[0]||'',ip0=ip.split('/')[0],d=act.getDevice(),l3=this.dev(act);
			const dns=act.getDNSAddrs(),cfgDns=L.toArray(act.get('dns'));
			rows.push(E('div',{'class':'vp-ovl'},[E('span',{'class':'vp-dot vp-on'}),' ',E('strong',{},act.getName()),' ',E('span',{'class':'vp-muted'},'%s · %s %s'.format(act.getI18n(),_('up'),this.ago(act.getUptime())))]));
			const kv=[
				[_('Address'),ip0?ip0+' '+(this.isPrivate(ip0)?_('(private: carrier NAT, port forwards will not reach you from outside)'):_('(public)')):'-'],
				[_('Gateway'),act.getGatewayAddr()||'-'],
				[_('DNS servers'),(dns.length?dns:cfgDns).join(', ')||'-'],
				[_('MTU'),l3&&l3.getMTU()?String(l3.getMTU()):'-'],
				[_('WAN port'),d?(d.getName()+(this.speed(d)?' · '+this.speed(d):'')):'-']
			];
			rows.push(E('div',{'class':'vp-kv'},kv.map(function(x){return E('div',{},[E('span',{'class':'vp-muted'},x[0]),E('span',{'class':'vp-mono'},x[1])]);})));
			if(this.isPrivate(ip0))w.push(['warn',_('The Internet address is private (carrier NAT): nobody outside can reach port forwards; use Tailscale instead.')]);
		}
		else w.push(['err',_('No Internet interface is up.')]);
		const v6=nets.filter(function(n){return self.roles[n.getName()]=='wan'&&n.getIP6Addrs().length;});
		rows.push(E('div',{'class':'vp-muted vp-sm'},v6.length?_('IPv6: on (%s).').format(v6.map(function(n){return n.getName();}).join(', ')):_('IPv6: off on the Internet side.')));
		const v=this.via();
		if(v)rows.push(E('div',{'class':'vp-muted vp-sm'},v.name?_('You are connected through %s (%s).').format(v.name,v.addr):_('You are connected from %s.').format(v.addr)));
		const cnt={};nets.filter(function(n){return n.getName()!='loopback';}).forEach(function(n){cnt[self.roles[n.getName()]]=(cnt[self.roles[n.getName()]]||0)+1;});
		return E('div',{'class':'cbi-section vp-if vp-ov'},[
			E('h3',{},_('Internet')),
			E('div',{},rows),
			w.length?E('div',{'class':'vp-warns'},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})):'',
			E('div',{'class':'vp-muted vp-sm vp-cnt'},_('%d Internet, %d local, %d VPN, %d not in use.').format(cnt.wan||0,cnt.lan||0,cnt.vpn||0,cnt.off||0))
		]);
	},

	/* ---- extra line under each row ---- */
	rowInfo(ifc){
		const self=this,name=ifc.getName(),r=this.roles[name]||this.role(ifc),z=this.zoneOf(name),v=this.via(),I=this.ROLE_I18N();
		const badges=[E('span',{'class':'vp-badge vp-r-'+r},I[r])];
		if(z)badges.push(E('span',{'class':'vp-badge vp-zone','title':_('Firewall zone')},_('zone %s').format(z.name)+(z.masq=='1'?' · NAT':'')));
		if(v&&v.name==name)badges.push(E('span',{'class':'vp-badge vp-here'},_('You are connected here')));
		const lines=[];
		const d=this.dev(ifc);
		if(r=='lan'){
			const parts=[],dh=this.dhcp(name,ifc),on=d?(this.arp[d.getName()]||[]).length:0;
			if(dh)parts.push(dh);
			parts.push(_('%d devices online').format(on));
			lines.push(parts.join(' · '));
			const ports=d?d.getPorts():null;
			if(ports&&ports.length)lines.push(E('span',{'class':'vp-ports'},ports.map(function(p){
				let label=p.getName();
				const wf=self.wifi[p.getName()];if(wf)label=_('Wi-Fi “%s”').format(wf.ssid||p.getName())+(wf.band?' '+wf.band:'');
				const sp=(wf||p.getType()=='wifi')?'':self.speed(p),up=p.getCarrier?p.getCarrier():p.isUp();
				return E('span',{'class':'vp-port'},[self.dotEl(up),' ',label,sp?E('span',{'class':'vp-muted'},' '+sp):'']);
			})));
		}
		else if(r=='wan'){
			if(ifc.isUp()){const g=ifc.getGatewayAddr(),dev=ifc.getDevice(),sp=dev?this.speed(dev):'';
				lines.push([g?_('gateway %s').format(g):_('no default route'),dev?_('port %s').format(dev.getName())+(sp?' '+sp:''):''].filter(function(x){return x;}).join(' · '));}
		}
		else if(r=='vpn'){
			if(ifc.getProtocol()=='none')lines.push(_('Unmanaged: the VPN program sets this device up itself. Traffic counters here may stay near zero.'));
		}
		else{
			const why=ifc.get('disabled')=='1'?_('Disabled.'):_('Not started on boot (auto off).');
			const dn=ifc.getDevice()?ifc.getDevice().getName():'';
			const share=this.nets.filter(function(n){return n!==ifc&&n.isUp()&&n.getDevice()&&n.getDevice().getName()==dn;}).map(function(n){return n.getName();});
			lines.push(why+(share.length?' '+_('Uses the same port as %s.').format(share.join(', ')):''));
		}
		return E('div',{'class':'vp-ifx'},[E('div',{'class':'vp-bdg'},badges)].concat(lines.map(function(l){return E('div',{'class':'vp-muted vp-sm'},l);})));
	},
	dotEl(on){return E('span',{'class':'vp-dot '+(on?'vp-on':'vp-off')});},

	/* ---- confirmations ---- */
	risk(up,id){
		const r=this.roles[id],ifc=this.nets.filter(function(n){return n.getName()==id;})[0],v=this.via(),here=v&&v.name==id;
		const main=r=='wan'&&ifc&&ifc.getGatewayAddr();
		if(!up&&here&&L.toArray((this.peer||{}).inbound_interfaces).indexOf(id)>=0)return null; /* stock asks */
		if(main){
			if(!up)return _('Every device loses the Internet until %s is started again.').format(id)+(this.viaNeedsWan()?' '+_('You are connected through %s, which needs the Internet: this page stops working and you can only start it again from inside the home network.').format(v.name):'');
			return _('The Internet drops for a moment while %s reconnects; the public address may change.').format(id)+(this.viaNeedsWan()?' '+_('Your connection through %s drops too and should come back by itself.').format(v.name):'');
		}
		if(here)return up?_('Your connection to this page drops for a moment.'):_('You are connected through %s: this page stops working.').format(id);
		if(up&&r=='off'&&ifc){const dn=ifc.getDevice()?ifc.getDevice().getName():'',sh=this.nets.filter(function(n){return n!==ifc&&n.isUp()&&n.getDevice()&&n.getDevice().getName()==dn;}).map(function(n){return n.getName();});if(sh.length)return _('This starts %s on the same port as %s, which can disturb that connection.').format(id,sh.join(', '));}
		if(!up&&r=='lan')return _('Devices on %s lose their network (its wired ports and Wi-Fi).').format(id);
		return null;
	},
	guard(fn,ctx,up,id){
		const self=this;
		return function(ev){
			const msg=self.risk(up,id);
			if(!msg)return fn.call(ctx,up,id,ev);
			ui.showModal(up?_('Restart %s?').format(id):_('Stop %s?').format(id),[
				E('p',{},msg),
				E('div',{'class':'right'},[
					E('button',{'class':'btn cbi-button','click':ui.hideModal},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-negative important','click':function(){ui.hideModal();fn.call(ctx,up,id,ev);}},up?_('Restart'):_('Stop'))
				])
			]);
		};
	},
	confirmDelete(id){
		const self=this,r=this.roles[id],v=this.via();
		const extra=[];
		if(r=='wan'&&this.nets.some(function(n){return n.getName()==id&&n.getGatewayAddr();}))extra.push(_('This is the interface that carries the Internet.'));
		if(v&&v.name==id)extra.push(_('You are connected through it.'));
		if(r=='lan')extra.push(_('Its DHCP server and firewall zone entry stay behind and need cleaning up by hand.'));
		return new Promise(function(resolve){
			ui.showModal(_('Delete interface %s?').format(id),[
				E('p',{},_('It is removed when you press Save & Apply. LuCI then waits for this page to reach the router again and undoes the change if it cannot.')),
				extra.length?E('p',{'class':'vp-iss vp-warn'},extra.join(' ')):'',
				E('div',{'class':'right'},[
					E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-negative important','click':function(){ui.hideModal();resolve(true);}},_('Delete'))
				])
			]);
		});
	},

	/* ---- Devices tab ---- */
	devs:[],showSys:false,
	SYSRE:/^(erspan|gre|gretap|ip6gre|ip6tnl|ip6_vti|ip_vti|sit|teql|miireg|ifb|dummy|bonding_masters|lo$)/,
	AUTORE:/^(pppoe|pppoa|pptp|l2tp|3g|wwan|tailscale|zt|tun|tap|wg)/,
	devName(sid){const m=String(sid).match(/^dev:(.+)$/);return m?m[1]:uci.get('network',sid,'name');},
	devObj(name){return this.devs.filter(function(d){return d.getName()==name;})[0]||null;},
	/* interfaces that use a device: as their configured device (L2) or as the device they create (L3) */
	usersOf(name){
		const l2=[],l3=[];
		this.nets.forEach(function(n){
			if(n.getName()=='loopback')return;
			const d=n.getDevice?n.getDevice():null,d3=n.getL3Device?n.getL3Device():null,cfg=n.get('device');
			if((d&&d.getName()==name)||cfg==name)l2.push(n);
			else if(d3&&d3.getName()==name)l3.push(n);
		});
		return {l2:l2,l3:l3};
	},
	bridgeOf(name){
		let br=null;
		this.devs.forEach(function(d){try{if(d.isBridge()&&(d.getPorts()||[]).some(function(p){return p.getName()==name;}))br=d;}catch(e){}});
		if(!br)uci.sections('network','device').forEach(function(s){if(s.type=='bridge'&&L.toArray(s.ports).indexOf(name)>=0)br={getName:function(){return s.name;}};});
		return br;
	},
	devGroup(sid){
		const name=this.devName(sid),d=this.devObj(name),cfg=!/^dev:/.test(sid),u=this.usersOf(name);
		if(cfg&&uci.get('network',sid,'type')=='bridge'||(d&&d.isBridge&&d.isBridge()))return 'br';
		const vm=String(name).match(/^(.+)\.(\d+)$/);if(vm&&!cfg&&this.devs.some(function(x){return x.getName()==vm[1]&&x.isBridge();}))return 'vlan';
		if(!cfg&&(u.l3.length||this.AUTORE.test(name)))return 'auto';
		if(!cfg&&!u.l2.length&&!this.bridgeOf(name)&&(this.SYSRE.test(name)||(d&&!d.isUp()&&!(d.getMAC()||'').replace(/[0:]/g,''))))return 'sys';
		return 'port';
	},
	DEVG:{port:0,br:1,vlan:2,auto:3,sys:4},
	sortDevs(ids){
		const self=this;
		return ids.map(function(id,i){return [id,self.devGroup(id),self.devName(id)||'',i];}).sort(function(a,b){
			return (self.DEVG[a[1]]-self.DEVG[b[1]])||L.naturalCompare(a[2],b[2])||(a[3]-b[3]);
		}).map(function(x){return x[0];});
	},
	dupOf(name){return uci.sections('network','device').filter(function(s){return s.name==name;});},
	devInfo(sid){
		const self=this,name=this.devName(sid),d=this.devObj(name),g=this.devGroup(sid),u=this.usersOf(name),lines=[],warn=[];
		const nets=function(a){return a.map(function(n){return n.getName();}).join(', ');};
		const label=function(p){const wf=self.wifi[p.getName()];return wf?_('Wi-Fi “%s”').format(wf.ssid||p.getName())+(wf.band?' '+wf.band:''):p.getName();};
		if(g=='port'){
			const wf=this.wifi[name],parts=[];
			if(wf)parts.push(label(d||{getName:function(){return name;}}));
			else if(!d)parts.push(_('Not present on this router'));
			else{const c=d.getCarrier?d.getCarrier():null,sp=this.speed(d);parts.push(c?(_('Cable connected')+(sp&&sp!=_('no link')?' · '+sp:'')):_('No cable'));}
			const br=this.bridgeOf(name);
			if(u.l2.length)parts.push(_('used by %s').format(nets(u.l2)));
			if(br)parts.push(_('in bridge %s').format(br.getName())+(this.usersOf(br.getName()).l2.length?' ('+nets(this.usersOf(br.getName()).l2)+')':''));
			if(!u.l2.length&&!br)parts.push(_('not used by any interface'));
			lines.push(parts.join(' · '));
		}
		else if(g=='br'){
			let ports=[];try{ports=d?(d.getPorts()||[]):[];}catch(e){}
			const names=ports.length?ports.map(label):L.toArray(uci.get('network',sid,'ports'));
			lines.push(_('Members: %s').format(names.length?names.join(', '):_('none')));
			lines.push(u.l2.length?_('used by %s').format(nets(u.l2)):_('not used by any interface'));
		}
		else if(g=='vlan'){
			const vm=name.match(/^(.+)\.(\d+)$/);
			lines.push(_('VLAN %s of %s').format(vm[2],vm[1])+' · '+(u.l2.length?_('used by %s').format(nets(u.l2)):_('not used by any interface')));
		}
		else if(g=='auto'){
			const by=u.l3.concat(u.l2);
			if(by.length){const n=by[0],p=n.getProtocol(),pn={pppoe:'PPPoE',pptp:'PPTP',l2tp:'L2TP',wireguard:'WireGuard',none:''}[p];
				lines.push(/^tailscale/.test(name)?_('Created by the Tailscale program (interface %s). Nothing to set here.').format(n.getName())
					:_('Created by interface %s%s when it connects. Its settings (MTU and so on) are set on that interface.').format(n.getName(),pn?' ('+pn+')':''));}
			else lines.push(_('Created automatically by a program or VPN. Nothing to set here.'));
		}
		else lines.push(_('Built-in kernel device, not used. Nothing to configure.'));
		if(g=='port'||g=='br'||g=='vlan'){const ns=this.netSummary(name);if(ns)lines.push([_('Network %s').format(ns.name)+(ns.via&&g=='port'?' ('+_('via %s').format(ns.via)+')':'')+': '+ns.text+' · ',this.ipLink(ns)]);}
		const dups=this.dupOf(name);
		if(dups.length>1&&!/^dev:/.test(sid)){
			const cur=d?String(d.getMTU()):null,mine=uci.get('network',sid,'mtu')||'1500';
			const others=dups.filter(function(s){return s['.name']!=sid;}).map(function(s){return 'MTU '+(s.mtu||'1500');}).join(', ');
			const live=dups.filter(function(s){return (s.mtu||'1500')==cur;});
			if(live.length==1&&live[0]['.name']==sid)lines.push(_('In effect (the port runs at MTU %s). %s has a second configuration (%s) that is ignored.').format(cur,name,others));
			else if(live.length==1)warn.push(_('Not in effect: %s also has another configuration (%s) and the port runs at MTU %s. Unconfigure this one at a time when a short Internet drop is fine.').format(name,others,cur));
			else warn.push(_('%s has %d device configurations (this one MTU %s, other %s); the port runs at MTU %s. Keep one and unconfigure the other.').format(name,dups.length,mine,others,cur||'?'));
		}
		return E('div',{'class':'vp-ifx vp-dx'},lines.map(function(l){return E('div',{'class':'vp-muted vp-sm'},l);})
			.concat(warn.map(function(w){return E('div',{'class':'vp-iss vp-warn'},w);})));
	},
	confirmUnconf(sid){
		const name=this.devName(sid),u=this.usersOf(name),others=this.dupOf(name).filter(function(s){return s['.name']!=sid;});
		const set=uci.get('network',sid)||{},keys=Object.keys(set).filter(function(k){return k.charAt(0)!='.'&&k!='name';});
		const msg=[_('Removes the saved settings for %s (%s). The device itself stays.').format(name,keys.length?keys.map(function(k){return k+'='+L.toArray(set[k]).join(' ');}).join(', '):_('no settings'))];
		if(others.length)msg.push(_('Another configuration for %s stays, so nothing else changes.').format(name));
		else if(u.l2.length)msg.push(_('Interfaces using it: %s. They fall back to the default values.').format(u.l2.map(function(n){return n.getName();}).join(', ')));
		if(set.type=='bridge')msg.push(_('This is a bridge: the interfaces on it (%s) lose their ports.').format(u.l2.map(function(n){return n.getName();}).join(', ')||'-'));
		msg.push(_('Nothing happens until Save & Apply.'));
		return new Promise(function(resolve){
			ui.showModal(_('Unconfigure %s?').format(name),[
				E('p',{},msg.slice(0,-1).join(' ')),E('p',{'class':'vp-muted vp-sm'},msg[msg.length-1]),
				E('div',{'class':'right'},[
					E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-negative important','click':function(){ui.hideModal();resolve(true);}},_('Unconfigure'))
				])
			]);
		});
	},
	DEVG_I18N(){return {port:_('Ports'),br:_('Bridges'),vlan:_('VLAN devices'),auto:_('Created automatically'),sys:''};},
	paintDevs(sec){
		const self=this,rows=sec.querySelectorAll('.cbi-section-table-row[data-sid]');
		let last=null,nsys=0,first=null;
		rows.forEach(function(row){
			const sid=row.getAttribute('data-sid'),g=self.devGroup(sid);
			row.classList.toggle('vp-dim',g=='auto'||g=='sys');
			row.classList.toggle('vp-sys',g=='sys');
			row.style.display=(g=='sys'&&!self.showSys)?'none':'';
			if(g=='sys'){nsys++;if(!first)first=row;}
			const prev=row.previousElementSibling;
			if(g!=last&&g!='sys'){
				if(!(prev&&prev.classList.contains('vp-grp')&&prev.getAttribute('data-r')==g)){
					if(prev&&prev.classList.contains('vp-grp'))prev.remove();
					row.parentNode.insertBefore(E('tr',{'class':'vp-grp','data-r':g},E('td',{'colspan':row.children.length||4},self.DEVG_I18N()[g])),row);
				}
			}
			else if(g!='sys'&&prev&&prev.classList.contains('vp-grp'))prev.remove();
			last=g;
			const td=row.querySelector('[data-name="name"]');
			if(td){const n=self.devInfo(sid),o=td.querySelector('.vp-dx');if(o)td.replaceChild(n,o);else td.appendChild(n);}
			if(g=='auto'||g=='sys')row.querySelectorAll('.cbi-section-actions button').forEach(function(b){b.title=g=='auto'?_('Managed automatically: change the interface that creates it instead.'):_('Built-in kernel device, not used.');});
		});
		const tg=sec.querySelector('tr.vp-systg');
		if(nsys&&first){
			const txt=(self.showSys?_('Hide system devices (%d)'):_('Show system devices (%d): built-in kernel devices that are not used')).format(nsys);
			const tr=E('tr',{'class':'vp-grp vp-systg','data-r':'sys'},E('td',{'colspan':first.children.length||4},
				E('a',{'href':'#','click':function(ev){ev.preventDefault();self.showSys=!self.showSys;self.paintDevs(sec);}},txt)));
			if(tg){if(tg.nextElementSibling!==first||tg.textContent!=txt){tg.remove();first.parentNode.insertBefore(tr,first);}}
			else first.parentNode.insertBefore(tr,first);
		}
		else if(tg)tg.remove();
	},

	/* ---- front panel: one tile per physical port (+ Wi-Fi), like a switch's port view ---- */
	panelPorts(){
		const re=/^(wan|lan\d+|eth\d+)$/;
		return this.devs.filter(function(d){return re.test(d.getName())&&d.getType()=='ethernet';}).map(function(d){return d.getName();})
			.sort(function(a,b){return (a=='wan'?-1:b=='wan'?1:L.naturalCompare(a,b));});
	},
	portNet(name){
		const self=this,u=this.usersOf(name).l2,br=this.bridgeOf(name);
		let list=u.length?u:(br?this.usersOf(br.getName()).l2:[]);
		const up=list.filter(function(n){return n.isUp();});
		const n=(up.filter(function(n){return self.roles[n.getName()]=='wan';})[0])||up[0]||list[0]||null;
		return n?{name:n.getName(),role:this.roles[n.getName()]||this.role(n),via:br&&!u.length?br.getName():null}:null;
	},
	/* IP side of a port: the interface (network) that sits on it, its address, DHCP range and zone */
	netSummary(port){
		const pn=this.portNet(port);if(!pn)return null;
		const ifc=this.nets.filter(function(n){return n.getName()==pn.name;})[0];if(!ifc)return null;
		const ips=(ifc.getIPAddrs?ifc.getIPAddrs():[])||[],z=this.zoneOf(pn.name),dh=this.dhcp(pn.name,ifc);
		const proto={static:_('static'),dhcp:_('DHCP client'),pppoe:'PPPoE',none:_('unmanaged')}[ifc.getProtocol()]||ifc.getProtocol();
		return {name:pn.name,role:pn.role,via:pn.via,ip:ips[0]||'',text:[ips.length?ips.join(', '):proto+(ifc.isUp()?'':' · '+_('down')),dh,z?_('zone %s').format(z.name):''].filter(function(x){return x;}).join(' · ')};
	},
	ipLink(ns){
		const self=this;
		return E('a',{'href':'#','class':'vp-iplink','click':function(ev){ev.preventDefault();self.openIface(ns.name);}},_('Edit IP settings of %s').format(ns.name));
	},
	openIface(name){
		if(document.querySelector('#modal_overlay .modal'))ui.hideModal();
		const tab=[].slice.call(document.querySelectorAll('.cbi-tabmenu li')).filter(function(l){return l.getAttribute('data-tab')=='interface'||/^\s*Interfaces\s*$/.test(l.textContent);})[0];
		if(tab)(tab.querySelector('a')||tab).click();
		window.setTimeout(function(){
			const row=document.querySelector('#cbi-network-interface .cbi-section-table-row[data-sid="'+name+'"]');
			const b=row?(row.querySelector('.cbi-section-actions .cbi-button-edit')||row.querySelector('.cbi-section-actions button[title*="Edit"]')):null;
			if(b)b.click();else if(row)row.scrollIntoView({block:'center'});
		},300);
	},
	panel(){
		const self=this,ports=this.panelPorts();
		if(!ports.length)return null;
		const br=(typeof vpVl!='undefined')?vpVl.bridge():null,vlOn=br&&vpVl.on(br);
		const tile=function(name){
			const d=self.devObj(name),c=d&&d.getCarrier?d.getCarrier():false,sp=d&&c?d.getSpeed():null,net=self.portNet(name);
			let vl='';
			if(vlOn&&vpVl.brPorts(br).indexOf(name)>=0){const m=vpVl.mode(br,name);vl=m.mode=='trunk'?_('Trunk · native %s · T %s').format(m.nat||'–',m.tag.join(',')||'–'):(m.nat?_('VLAN %s').format(m.nat):_('no VLAN'));}
			const tip=[name,c?_('cable connected')+(sp>0?', '+(sp>=1000?(sp/1000)+' Gb/s':sp+' Mb/s'):''):_('no cable'),net?_('network %s').format(net.name)+(net.via?' ('+net.via+')':''):_('not used')].join(' · ');
			return E('button',{'type':'button','class':'vp-pt'+(c?' vp-pt-up':'')+(name=='wan'?' vp-pt-wan':''),'title':tip+' — '+_('click to configure'),
				'click':function(){self.openDev(name);}},[
				E('span',{'class':'vp-pt-led'}),
				E('span',{'class':'vp-pt-jack'},E('span',{'class':'vp-pt-tab'})),
				E('span',{'class':'vp-pt-name'},name.toUpperCase()),
				E('span',{'class':'vp-pt-sp'},c?(sp>=1000?(sp/1000)+'G':(sp>0?sp+'M':_('up'))):_('—')),
				net?E('span',{'class':'vp-badge vp-r-'+net.role},net.name):E('span',{'class':'vp-badge vp-r-off'},_('unused')),
				(function(){const ns=self.netSummary(name);return ns&&ns.ip?E('span',{'class':'vp-pt-ip'},ns.ip):'';})(),
				vl?E('span',{'class':'vp-pt-vl'},vl):''
			]);
		};
		const wifi=Object.keys(this.wifi).sort().map(function(ifn){
			const w=self.wifi[ifn],net=self.portNet(ifn),d=self.devObj(ifn),on=d?d.isUp():false;
			return E('div',{'class':'vp-pt vp-pt-wifi'+(on?' vp-pt-up':''),'title':ifn},[
				E('span',{'class':'vp-pt-led'}),
				E('span',{'class':'vp-pt-name'},w.band||ifn),
				E('span',{'class':'vp-pt-sp'},w.ssid||ifn),
				net?E('span',{'class':'vp-badge vp-r-'+net.role},net.name):''
			]);
		});
		return E('div',{'class':'vp-panel'},[
			E('div',{'class':'vp-pnl-row'},[E('div',{'class':'vp-pnl-ports'},ports.map(tile)),wifi.length?E('div',{'class':'vp-pnl-wifi'},wifi):'']),
			E('div',{'class':'vp-muted vp-sm'},_('Ports as on the back of the router (green light = cable connected). The colour tag is the network the port belongs to. Click a port to configure it.'))
		]);
	},
	openDev(name){
		const self=this,sec=document.querySelector('#cbi-network-device');if(!sec)return;
		const rows=[].slice.call(sec.querySelectorAll('.cbi-section-table-row[data-sid]')).filter(function(r){return self.devName(r.getAttribute('data-sid'))==name;});
		const pick=rows.filter(function(r){const sid=r.getAttribute('data-sid');return !/^dev:/.test(sid)&&!(self.dupOf(name).length>1&&(uci.get('network',sid,'mtu')||'1500')!=String((self.devObj(name)||{getMTU:function(){}}).getMTU()));})[0]||rows[0];
		const b=pick?pick.querySelector('.cbi-section-actions button'):null;if(b)b.click();
	},
	paintPanel(sec){
		const old=sec.querySelector(':scope > .vp-panel'),n=this.panel();
		if(!n){if(old)old.remove();return;}
		if(old){if(old.innerHTML!==n.innerHTML)old.parentNode.replaceChild(n,old);return;}
		const note=sec.querySelector(':scope > .vp-tabnote');
		if(note)note.parentNode.insertBefore(n,note.nextSibling);else sec.insertBefore(n,sec.firstChild);
	},

	/* ---- Global network options tab ---- */
	GL:{
		ula_prefix:function(c){return c.v6off?_('IPv6 is off on every interface, so this prefix is not handed out.'):null;},
		dhcp_default_duid:function(c){return c.v6off?_('Only used for DHCPv6, and IPv6 is off on every interface.'):null;},
		multipath:function(c){return c.val('multipath')=='1'?null:_('Only for connections the router itself makes (VPN, downloads). Off is normal.');},
		tcp_l3mdev:function(c){return c.vrf||c.val('tcp_l3mdev')=='1'?null:_('Only matters with VRF devices; this router has none.');},
		udp_l3mdev:function(c){return c.vrf||c.val('udp_l3mdev')=='1'?null:_('Only matters with VRF devices; this router has none.');}
	},
	GLDESC(){return {
		ula_prefix:_('Private IPv6 range (fdxx:…/48) the router gives to its local networks, like 10.x/192.168.x for IPv4. Generated at first install.'),
		dhcp_default_duid:_('The router\'s identity for DHCPv6, as client towards the ISP and as server towards your devices. Leave as is.'),
		multipath:_('Multi-Path TCP for connections started by the router.'),
		tcp_l3mdev:_('Lets TCP services on the router answer in every VRF. Only for VRF setups.'),
		udp_l3mdev:_('Lets UDP services on the router answer in every VRF. Only for VRF setups.'),
		packet_steering:_('Spreads the processing of received packets over the CPU cores in software.'),
		steering_flows:_('Sends each connection to the core where the local program listening for it runs. Only for services on the router.')
	};},
	paintGlobals(sec){
		const self=this,c={};
		const ifs=uci.sections('network','interface').filter(function(s){return s['.name']!='loopback';});
		c.v6off=ifs.length>0&&ifs.every(function(s){return s.ipv6=='0'||s.disabled=='1'||s.auto=='0'||/^(none)$/.test(s.proto||'');});
		c.vrf=uci.sections('network','device').some(function(s){return s.type=='vrf';});
		c.val=function(o){return uci.get('network','globals',o);};
		const row=function(o){return sec.querySelector('[id="cbi-network-globals-'+o+'"]');};
		const D=this.GLDESC();
		/* summary */
		const ps=c.val('packet_steering')||'1';
		const psTxt={'0':_('off'),'1':_('on'),'2':_('on (all CPUs)')}[ps]||ps;
		const sum=E('div',{'class':'vp-glsum'},[
			E('div',{},[E('span',{'class':'vp-muted'},_('IPv6')+' '),E('strong',{},c.v6off?_('off on all interfaces'):_('on for some interfaces'))]),
			E('div',{},[E('span',{'class':'vp-muted'},_('Packet steering')+' '),E('strong',{},psTxt),self.nss?E('span',{'class':'vp-muted'},' · '+(ps=='0'?_('recommended: NSS hardware offload already spreads the traffic'):_('NSS hardware offload already spreads the traffic; off is recommended'))):'']),
			E('div',{},[E('span',{'class':'vp-muted'},_('VRF')+' '),E('strong',{},c.vrf?_('in use'):_('none'))])
		]);
		const old=sec.querySelector(':scope > .vp-glsum');
		if(old){if(old.textContent!=sum.textContent)old.parentNode.replaceChild(sum,old);}
		else{const note=sec.querySelector(':scope > .vp-tabnote');if(note)note.parentNode.insertBefore(sum,note.nextSibling);else sec.insertBefore(sum,sec.firstChild);}
		/* descriptions */
		Object.keys(D).forEach(function(o){const r=row(o);if(!r||r.getAttribute('data-vp'))return;const d=r.querySelector('.cbi-value-description');if(d){d.textContent=D[o];}r.setAttribute('data-vp','1');});
		/* not-in-use group */
		let box=sec.querySelector('details.vp-glunused');
		const unused=Object.keys(this.GL).map(function(o){return [o,self.GL[o](c),row(o)];}).filter(function(x){return x[1]&&x[2];});
		if(unused.length){
			if(!box){
				box=E('details',{'class':'vp-glunused'},E('summary',{},''));
				const anchor=row('packet_steering');
				const parent=(anchor||unused[0][2]).parentNode;
				parent.appendChild(box);
			}
			box.querySelector('summary').textContent=_('Not in use on this router (%d)').format(unused.length);
			unused.forEach(function(x){
				const r=x[2];
				if(r.parentNode!==box)box.appendChild(r);
				let why=r.querySelector('.vp-glwhy');
				if(!why){why=E('div',{'class':'vp-glwhy vp-muted vp-sm'});const f=r.querySelector('.cbi-value-field');(f||r).appendChild(why);}
				why.textContent=x[1];
			});
		}
		/* in-use heading + packet steering warning */
		const pr=row('packet_steering');
		if(pr){
			if(!sec.querySelector('.vp-glhead')){pr.parentNode.insertBefore(E('div',{'class':'vp-glhead'},_('In use')),pr);}
			const sel=pr.querySelector('select');
			const upd=function(){
				const v=sel?sel.value:ps;let w=pr.querySelector('.vp-glwarn');
				const msg=(v!='0'&&self.nss)?_('This router has NSS hardware offload, which already spreads traffic over the cores. Software steering on top adds CPU load and can lower throughput. Applying it reloads the network (short drop).'):(v!=ps?_('Applying this reloads the network (short drop).'):'');
				if(!msg){if(w)w.remove();return;}
				if(!w){w=E('div',{'class':'vp-iss vp-warn vp-glwarn'});const f=pr.querySelector('.cbi-value-field');(f||pr).appendChild(w);}
				w.textContent=msg;
			};
			if(sel&&!sel.getAttribute('data-vp')){sel.setAttribute('data-vp','1');sel.addEventListener('change',upd);}
			upd();
		}
	},

	/* ---- paint (after render and on every status poll) ---- */
	paint(root,nets){
		const self=this;
		if(nets&&nets.length)this.nets=nets;
		if(!root.querySelector('style.vp-if-css'))root.insertBefore(E('style',{'class':'vp-if-css'},[this.css]),root.firstChild);
		const sec=root.querySelector('#cbi-network-interface');
		if(sec){
			const ov=this.overview(),old=sec.querySelector('.vp-ov');
			if(old)old.parentNode.replaceChild(ov,old);else sec.insertBefore(ov,sec.firstChild);
			const rows=sec.querySelectorAll('.cbi-section-table-row[data-sid]');
			let last=null;
			rows.forEach(function(row){
				const sid=row.getAttribute('data-sid'),r=self.roles[sid],ifc=self.nets.filter(function(n){return n.getName()==sid;})[0];
				row.classList.toggle('vp-dim',r=='off');
				const prev=row.previousElementSibling;
				if(r!=last){
					if(!(prev&&prev.classList.contains('vp-grp')&&prev.getAttribute('data-r')==r)){
						if(prev&&prev.classList.contains('vp-grp'))prev.remove();
						row.parentNode.insertBefore(E('tr',{'class':'vp-grp','data-r':r},E('td',{'colspan':row.children.length||3},self.GROUP_I18N()[r])),row);
					}
				}
				else if(prev&&prev.classList.contains('vp-grp'))prev.remove();
				last=r;
				const td=row.querySelector('[data-name="_ifacestat"]');
				if(td&&ifc){const n=self.rowInfo(ifc),o=td.querySelector('.vp-ifx');if(o)td.replaceChild(n,o);else td.appendChild(n);}
			});
		}
		const dsec=root.querySelector('#cbi-network-device');
		if(dsec){this.paintDevs(dsec);if(typeof vpVl!='undefined')vpVl.render(dsec);}
		if(nets&&nets.length)L.resolveDefault(network.getDevices(),null).then(function(d){if(d&&d.length){self.devs=d;const s2=root.querySelector('#cbi-network-device');if(s2)self.paintPanel(s2);}});
		[['#cbi-network-device',_('Devices are the physical ports, bridges and VLANs. Interfaces (the first tab) sit on top of them and carry the addresses. Most settings here are optional; a device works without a configuration.')],
		 ['#cbi-network-globals',_('Settings for the whole router. The defaults are fine; change them only for a specific reason. Options that do nothing with the current setup are folded away below.')]].forEach(function(x){
			const s=root.querySelector(x[0]);if(s&&!s.querySelector(':scope > .vp-tabnote'))s.insertBefore(E('div',{'class':'vp-note vp-tabnote'},x[1]),s.firstChild);
		});
		if(dsec)this.paintPanel(dsec);
		const gsec=root.querySelector('#cbi-network-globals');if(gsec)this.paintGlobals(gsec);
		if(Date.now()-this.arpAt>30000)this.loadArp();
	},
	attach(root){
		const self=this;
		this.paint(root);
		let t=null;
		new MutationObserver(function(){
			if(root.querySelector('#cbi-network-interface .vp-ov')&&root.querySelector('#cbi-network-interface .vp-grp')&&(!root.querySelector('#cbi-network-device .cbi-section-table-row[data-sid]')||root.querySelector('#cbi-network-device .vp-dx')))return;
			clearTimeout(t);t=setTimeout(function(){self.paint(root);},50);
		}).observe(root,{childList:true,subtree:true});
		return root;
	}
};

/* kwrt-vantage-plus: switch-style VLANs for the Interfaces page (Devices tab + per-port Configure dialog).
   Works on the router's bridge (br-lan) with bridge VLAN filtering, the same config the stock
   "Bridge VLAN filtering" tab writes (network.bridge-vlan sections, ports 'name:u*' / 'name:u' / 'name:t').
   Every edit only stages UCI changes in the page; nothing reaches the router until Save & Apply,
   which uses LuCI's apply-with-rollback. */
const vpVl={
	ver:0,shown:-1,edit:{},
	bridge(){
		const b=uci.sections('network','device').filter(function(s){return s.type=='bridge'&&s.name;});
		return b.filter(function(s){return s.name=='br-lan';})[0]||b[0]||null;
	},
	vlans(br){
		return uci.sections('network','bridge-vlan').filter(function(s){return s.device==br.name&&s.vlan;})
			.sort(function(a,b){return (+a.vlan)-(+b.vlan);});
	},
	on(br){return !!br&&this.vlans(br).length>0;},
	parse(spec){const m=String(spec).match(/^([^:]+)(?::([ut*]+))?$/);if(!m)return null;const f=m[2]||'';return {port:m[1],t:/t/.test(f),pvid:/\*/.test(f)};},
	/* '' (not member) | 'u*' | 'u' | 't' */
	state(v,port){
		const self=this;let st='';
		L.toArray(v.ports).forEach(function(s){const p=self.parse(s);if(p&&p.port==port)st=p.t?'t':(p.pvid?'u*':'u');});
		return st;
	},
	setState(v,port,st){
		const self=this,keep=L.toArray(v.ports).filter(function(s){const p=self.parse(s);return !p||p.port!=port;});
		if(st)keep.push(port+':'+st);
		uci.set('network',v['.name'],'ports',keep.length?keep:null);
		v.ports=keep;
	},
	brPorts(br){return L.toArray(uci.get('network',br['.name'],'ports'));},
	addToBridge(br,port){const p=this.brPorts(br);if(p.indexOf(port)<0){p.push(port);uci.set('network',br['.name'],'ports',p);}},
	dropFromBridge(br,port){const p=this.brPorts(br).filter(function(x){return x!=port;});uci.set('network',br['.name'],'ports',p.length?p:null);},
	ifaces(){return uci.sections('network','interface').filter(function(s){return s['.name']!='loopback';});},
	isWanPort(port){
		return this.ifaces().some(function(s){return s.device==port&&/^(pppoe|dhcp|dhcpv6|pppoa|l2tp|pptp)$/.test(s.proto||'')&&(vpIf.roles[s['.name']]=='wan'||/^wan/.test(s['.name']));});
	},
	directUsers(port){return this.ifaces().filter(function(s){return s.device==port;}).map(function(s){return s['.name'];});},
	vlanUsers(br,vid){return this.ifaces().filter(function(s){return s.device==br.name+'.'+vid;}).map(function(s){return s['.name'];});},
	/* ports that can take part: bridge members + free ethernet ports (not WAN, not Wi-Fi) */
	ports(br){
		const self=this,set={};
		this.brPorts(br).forEach(function(p){set[p]=1;});
		this.vlans(br).forEach(function(v){L.toArray(v.ports).forEach(function(s){const p=self.parse(s);if(p)set[p.port]=1;});});
		(vpIf.devs||[]).forEach(function(d){
			const n=d.getName(),t=d.getType();
			if(t=='ethernet'&&!d.isBridge()&&!/[.@]/.test(n)&&!vpIf.SYSRE.test(n)&&!vpIf.AUTORE.test(n)&&!vpIf.wifi[n]&&!self.isWanPort(n)&&/^(lan|eth|port)/.test(n))set[n]=1;
		});
		return Object.keys(set).filter(function(n){return !vpIf.wifi[n];}).sort(L.naturalCompare);
	},
	bump(){this.ver++;const sec=document.querySelector('#cbi-network-device');if(sec)this.render(sec);},
	staged(){ui.addNotification(null,E('p',_('Staged. Nothing changes on the router until you press Save & Apply. Expect LAN and Wi-Fi to drop for a few seconds then; LuCI undoes the change if this page cannot reach the router afterwards.')),'info');},

	/* ---- turn on: keep today's layout as VLAN 1 ---- */
	enable(br){
		const self=this,ports=this.brPorts(br),users=this.ifaces().filter(function(s){return s.device==br.name;}).map(function(s){return s['.name'];});
		return this.ask(_('Turn on VLANs for %s?').format(br.name),[
			E('p',{},_('Today %s is one flat network (%s). This keeps it exactly as it is, as VLAN 1:').format(br.name,ports.join(', ')||'-')),
			E('ul',{},[
				E('li',{},_('VLAN 1 gets every current port untagged (%s), so plugged-in devices see no difference.').format(ports.map(function(p){return p+' U';}).join(', ')||'-')),
				E('li',{},_('Interface %s moves from %s to %s.%d. Wi-Fi on that interface follows it.').format(users.join(', ')||'-',br.name,br.name,1)),
				E('li',{},_('VLAN filtering is switched on for %s.').format(br.name))
			]),
			E('p',{'class':'vp-iss vp-warn'},_('This router offloads bridging to its NSS engine. VLAN filtering with NSS has not been tried here yet: apply it when you are at home, so you can restore the backup if LAN or Wi-Fi misbehaves.'))
		],_('Turn on')).then(function(ok){
			if(!ok)return;
			uci.set('network',br['.name'],'vlan_filtering','1');
			const sid=uci.add('network','bridge-vlan');
			uci.set('network',sid,'device',br.name);uci.set('network',sid,'vlan','1');
			if(ports.length)uci.set('network',sid,'ports',ports.map(function(p){return p+':u*';}));
			users.forEach(function(n){uci.set('network',n,'device',br.name+'.1');});
			self.bump();self.staged();
		});
	},
	addVlan(br,vid){
		vid=+vid;
		if(!(vid>=1&&vid<=4094))return ui.addNotification(null,E('p',_('VLAN ID must be 1–4094.')),'warning');
		if(this.vlans(br).some(function(v){return +v.vlan==vid;}))return ui.addNotification(null,E('p',_('VLAN %d already exists.').format(vid)),'warning');
		const sid=uci.add('network','bridge-vlan');
		uci.set('network',sid,'device',br.name);uci.set('network',sid,'vlan',String(vid));
		this.bump();
	},
	removeVlan(br,v){
		const self=this,users=this.vlanUsers(br,v.vlan);
		return this.ask(_('Remove VLAN %s?').format(v.vlan),[
			E('p',{},_('Ports lose this VLAN: %s.').format(L.toArray(v.ports).join(', ')||_('none'))),
			users.length?E('p',{'class':'vp-iss vp-warn'},_('Interface %s uses it (%s.%s) and loses its network until you give it another device.').format(users.join(', '),br.name,v.vlan)):''
		],_('Remove')).then(function(ok){if(!ok)return;uci.remove('network',v['.name']);self.bump();});
	},
	setCell(br,v,port,st){
		const self=this,direct=this.directUsers(port),inBr=this.brPorts(br).indexOf(port)>=0;
		const go=function(move){
			if(st=='u*')self.vlans(br).forEach(function(o){if(o!==v&&self.state(o,port)=='u*')self.setState(o,port,'u');});
			self.setState(v,port,st);
			if(st&&!inBr)self.addToBridge(br,port);
			if(move)move.forEach(function(n){uci.set('network',n,'device',br.name+'.'+v.vlan);});
			self.bump();
		};
		if(st&&!inBr&&direct.length){
			const cb=E('input',{'type':'checkbox','checked':''});
			return this.ask(_('Add %s to %s?').format(port,br.name),[
				E('p',{},_('%s is used directly by interface %s. To be a VLAN port it joins %s, so %s needs to move onto a VLAN too.').format(port,direct.join(', '),br.name,direct.join(', '))),
				E('label',{},[cb,' ',_('Move %s onto VLAN %s (device %s.%s)').format(direct.join(', '),v.vlan,br.name,v.vlan)])
			],_('Add port')).then(function(ok){if(ok)go(cb.checked?direct:null);else self.bump();});
		}
		go(null);
	},
	setNet(br,v,name){
		const self=this;
		this.vlanUsers(br,v.vlan).forEach(function(n){if(n!=name)uci.set('network',n,'device',null);});
		if(name){
			const old=uci.get('network',name,'device');
			uci.set('network',name,'device',br.name+'.'+v.vlan);
			if(old&&old!=br.name+'.'+v.vlan&&!/\./.test(old)&&self.brPorts(br).indexOf(old)<0)
				ui.addNotification(null,E('p',_('%s used port %s before. That port is now free; put it in a VLAN if you still want it.').format(name,old)),'info');
		}
		this.bump();
	},
	issues(br){
		const self=this,out=[],vl=this.vlans(br);
		this.ports(br).forEach(function(p){
			const inBr=self.brPorts(br).indexOf(p)>=0,sts=vl.map(function(v){return self.state(v,p);});
			if(!inBr)return;
			const du=self.directUsers(p);if(du.length)out.push(['err',_('%s is in the bridge but interface %s still uses it directly. Give %s a VLAN in the Network column.').format(p,du.join(', '),du.join(', '))]);
			if(!sts.some(function(s){return s;}))out.push(['warn',_('%s is in the bridge but in no VLAN: anything plugged in gets no network.').format(p)]);
			else if(!sts.some(function(s){return s=='u*';})&&sts.some(function(s){return s=='t';}))out.push(['info',_('%s is tagged only (no native VLAN): only VLAN-aware devices (switch, AP, server) work there.').format(p)]);
		});
		vl.forEach(function(v){
			const u=self.vlanUsers(br,v.vlan),has=L.toArray(v.ports).length;
			if(!u.length)out.push(['info',_('VLAN %s has no interface: the router has no address in it (pure layer-2 VLAN between ports).').format(v.vlan)]);
			if(!has&&!u.length)out.push(['warn',_('VLAN %s has no ports and no interface.').format(v.vlan)]);
		});
		this.ifaces().forEach(function(s){if(s.device==br.name)out.push(['err',_('Interface %s still uses %s directly. With VLANs on, give it %s.<VLAN> (pick it in the Network column).').format(s['.name'],br.name,br.name)]);});
		if(uci.get('network',br['.name'],'vlan_filtering')!='1')out.push(['warn',_('VLAN filtering is not switched on for %s (option vlan_filtering).').format(br.name)]);
		return out;
	},
	ask(title,body,okLabel){
		return new Promise(function(resolve){
			ui.showModal(title,[].concat(body,[E('div',{'class':'right'},[
				E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
				E('button',{'class':'btn cbi-button cbi-button-action important','click':function(){ui.hideModal();resolve(true);}},okLabel)
			])]));
		});
	},
	CELL(){return [['',_('—','VLAN port')],['u*',_('U · native')],['u',_('U')],['t',_('T')]];},
	cellSel(br,v,port){
		const self=this,cur=this.state(v,port);
		const sel=E('select',{'class':'cbi-input-select vp-cell vp-c-'+(cur.replace('*','p')||'no'),'title':port+' / VLAN '+v.vlan},this.CELL().map(function(c){return E('option',{'value':c[0],'selected':c[0]==cur?'':null},c[1]);}));
		sel.addEventListener('change',function(){self.setCell(br,v,port,sel.value);});
		return sel;
	},
	netSel(br,v){
		const self=this,cur=this.vlanUsers(br,v.vlan)[0]||'';
		const opts=[E('option',{'value':''},_('— none —'))].concat(this.ifaces().filter(function(s){return !(vpIf.roles[s['.name']]=='wan'||vpIf.roles[s['.name']]=='vpn');}).map(function(s){
			const d=s.device||'';return E('option',{'value':s['.name'],'selected':s['.name']==cur?'':null},s['.name']+(d&&s['.name']!=cur?' ('+_('now on %s').format(d)+')':''));
		}));
		const sel=E('select',{'class':'cbi-input-select'},opts);
		sel.addEventListener('change',function(){self.setNet(br,v,sel.value);});
		return sel;
	},
	render(sec){
		const self=this,br=this.bridge();
		let box=sec.querySelector(':scope > .vp-vlan');
		if(!br){if(box)box.remove();return;}
		if(box&&this.shown==this.ver&&box.getAttribute('data-br')==br.name)return;
		this.shown=this.ver;
		const n=E('div',{'class':'vp-vlan','data-br':br.name});
		n.appendChild(E('h4',{},_('VLANs (switch-style) on %s').format(br.name)));
		if(!this.on(br)){
			n.appendChild(E('p',{'class':'vp-muted vp-sm'},_('VLANs are off: %s is one flat network. Turn them on to split ports like a managed switch: each port is Access (one VLAN, untagged) or Trunk (one native VLAN plus tagged VLANs), and each VLAN can carry an interface (its own subnet, DHCP and firewall zone).').format(br.name)));
			n.appendChild(E('button',{'class':'cbi-button cbi-button-action','click':ui.createHandlerFn(this,'enable',br)},_('Turn on VLANs for %s…').format(br.name)));
		}
		else{
			const ports=this.ports(br),vl=this.vlans(br);
			const head=E('tr',{},[E('th',{},_('VLAN')),E('th',{},_('Network'))].concat(ports.map(function(p){
				const inBr=self.brPorts(br).indexOf(p)>=0,d=self.directUsers(p);
				return E('th',{'title':inBr?'':_('Not in %s yet').format(br.name)},[p,!inBr?E('div',{'class':'vp-muted vp-sm'},d.length?_('now %s').format(d.join(', ')):_('not in bridge')):'']);
			})).concat([E('th',{},'')]));
			const rows=vl.map(function(v){
				return E('tr',{},[E('td',{'class':'vp-vid'},v.vlan),E('td',{},self.netSel(br,v))].concat(ports.map(function(p){return E('td',{},self.cellSel(br,v,p));}))
					.concat([E('td',{},E('button',{'class':'cbi-button cbi-button-remove vp-quiet','click':ui.createHandlerFn(self,'removeVlan',br,v)},_('Remove')))]));
			});
			n.appendChild(E('div',{'class':'vp-vtw'},E('table',{'class':'vp-vt'},[E('thead',{},head),E('tbody',{},rows)])));
			const next=(vl.reduce(function(m,v){return Math.max(m,+v.vlan);},1)+(vl.some(function(v){return +v.vlan==10;})?1:0)),
				suggest=vl.some(function(v){return +v.vlan==10;})?next:10;
			const inp=E('input',{'type':'number','min':1,'max':4094,'value':suggest,'class':'cbi-input-text vp-vin'});
			n.appendChild(E('div',{'class':'vp-vadd'},[inp,' ',E('button',{'class':'cbi-button cbi-button-add','click':function(){self.addVlan(br,inp.value);}},_('Add VLAN'))]));
			n.appendChild(E('div',{'class':'vp-muted vp-sm vp-legend'},_('U · native = untagged and the port\'s default VLAN (PVID): what a normal device plugged in uses. One per port. U = also untagged (rare). T = tagged, for switches, access points or servers that understand VLANs. Access port = one "U · native". Trunk port = one "U · native" (optional) plus "T" in the others.')));
			const iss=this.issues(br);
			if(iss.length)n.appendChild(E('div',{'class':'vp-warns'},iss.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})));
			n.appendChild(E('div',{'class':'vp-muted vp-sm'},_('Changes are staged only; press Save & Apply to use them. Reset discards them.')));
		}
		if(box)box.parentNode.replaceChild(n,box);else sec.appendChild(n);
	},

	/* ---- per-port Configure dialog ---- */
	mode(br,port){
		const self=this;
		if(!br||this.brPorts(br).indexOf(port)<0)return {mode:'off',access:'',nat:'',tag:[]};
		const vl=this.vlans(br),nat=vl.filter(function(v){return self.state(v,port)=='u*';})[0],tag=vl.filter(function(v){return self.state(v,port)=='t';}).map(function(v){return v.vlan;});
		return {mode:(!tag.length&&nat)?'access':(tag.length?'trunk':'none'),access:nat?nat.vlan:'',nat:nat?nat.vlan:'',tag:tag};
	},
	addPortTab(s,dev){
		const self=this,name=dev?dev.getName():null;
		if(name&&vpIf.portNet(name)&&s.tabs&&s.tabs.devgeneral){
			const ip=s.taboption('devgeneral',form.DummyValue,'_vpip',_('Network (IP)'));
			ip.modalonly=true;
			ip.renderWidget=function(){const ns=vpIf.netSummary(name);return ns?E('div',{'class':'vp-ipbox'},[E('div',{},[E('span',{'class':'vp-badge vp-r-'+ns.role},ns.name),' ',ns.text]),E('div',{'class':'vp-muted vp-sm'},[ns.via?_('This port is part of %s; the address belongs to that network, not to the port.').format(ns.via)+' ':_('The address belongs to the network on this port, not to the port itself.')+' ',vpIf.ipLink(ns)])]):E('em',{},_('No network on this port.'));};
			ip.parse=function(){return Promise.resolve();};
			[s.tabs.devgeneral.children,s.children].forEach(function(ch){const i=ch.indexOf(ip);if(i>0){ch.splice(i,1);ch.unshift(ip);}});
		}
		if(!name||dev.isBridge()||dev.getType()=='wifi'||/[.@]/.test(name)||vpIf.SYSRE.test(name)||vpIf.AUTORE.test(name))return;
		s.tab('vpvlan',_('VLAN (switch-style)'));
		const o=s.taboption('vpvlan',form.DummyValue,'_vpvlan');
		o.modalonly=true;
		o.renderWidget=function(){return self.portEditor(name);};
		o.parse=function(){return Promise.resolve(self.commitPort(name));};
	},
	portEditor(name){
		const self=this,br=this.bridge();
		delete this.edit[name];
		if(this.isWanPort(name))return E('p',{'class':'vp-muted'},_('%s carries the Internet connection. Keep it out of the VLAN bridge.').format(name));
		if(!br||!this.on(br))return E('div',{},[
			E('p',{},_('VLANs are off.')),
			E('p',{'class':'vp-muted vp-sm'},_('Turn them on first in the VLAN table at the bottom of the Devices tab; then this port can be set to Access or Trunk here.'))
		]);
		const cur=this.mode(br,name),vl=this.vlans(br),st={mode:cur.mode=='none'?'access':cur.mode,access:cur.access||(vl[0]?vl[0].vlan:''),nat:cur.nat,tag:cur.tag.slice()};
		this.edit[name]={st:st,orig:JSON.stringify(cur)};
		const lab=function(v){const u=self.vlanUsers(br,v.vlan);return 'VLAN '+v.vlan+(u.length?' · '+u.join(', '):'');};
		const radio=function(val,txt,help){
			const r=E('input',{'type':'radio','name':'vpm-'+name,'value':val,'checked':st.mode==val?'':null});
			r.addEventListener('change',function(){st.mode=val;draw();});
			return E('label',{'class':'vp-mrow'},[r,' ',E('strong',{},txt),E('div',{'class':'vp-muted vp-sm'},help)]);
		};
		const body=E('div',{'class':'vp-pbody'});
		const draw=function(){
			body.innerHTML='';
			if(st.mode=='access'){
				const sel=E('select',{'class':'cbi-input-select'},vl.map(function(v){return E('option',{'value':v.vlan,'selected':v.vlan==st.access?'':null},lab(v));}));
				sel.addEventListener('change',function(){st.access=sel.value;});
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('VLAN')),sel]));
			}
			else if(st.mode=='trunk'){
				const nsel=E('select',{'class':'cbi-input-select'},[E('option',{'value':''},_('none (tagged only)'))].concat(vl.map(function(v){return E('option',{'value':v.vlan,'selected':v.vlan==st.nat?'':null},lab(v));})));
				nsel.addEventListener('change',function(){st.nat=nsel.value;draw();});
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('Native VLAN (untagged)')),nsel]));
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('Tagged VLANs')),E('div',{'class':'vp-tags'},vl.filter(function(v){return v.vlan!=st.nat;}).map(function(v){
					const cb=E('input',{'type':'checkbox','checked':st.tag.indexOf(v.vlan)>=0?'':null});
					cb.addEventListener('change',function(){st.tag=st.tag.filter(function(x){return x!=v.vlan;});if(cb.checked)st.tag.push(v.vlan);});
					return E('label',{},[cb,' ',lab(v)]);
				}))]));
			}
			const d=self.directUsers(name);
			if(st.mode!='off'&&d.length)body.appendChild(E('p',{'class':'vp-iss vp-warn'},_('%s is used directly by interface %s. It joins %s now; move %s onto a VLAN in the Network column of the VLAN table, or it loses its port.').format(name,d.join(', '),br.name,d.join(', '))));
			if(st.mode=='off'&&cur.mode!='off')body.appendChild(E('p',{'class':'vp-iss vp-warn'},_('%s leaves %s and all VLANs: devices on it lose their network until it is used again.').format(name,br.name)));
		};
		draw();
		return E('div',{'class':'vp-pv'},[
			radio('access',_('Access'),_('One VLAN, untagged. For a normal device: PC, TV, camera, printer.')),
			radio('trunk',_('Trunk'),_('Several VLANs, tagged, plus an optional native (untagged) one. For another switch, an access point or a server with VLANs.')),
			radio('off',_('Not in the switch'),_('Standalone port, outside %s. An interface can use it directly (like lan3 for iot today).').format(br.name)),
			body,
			E('p',{'class':'vp-muted vp-sm'},_('Saved with this dialog, applied with Save & Apply.'))
		]);
	},
	commitPort(name){
		const e=this.edit[name],br=this.bridge();
		if(!e||!br)return;
		const st=e.st,self=this,vl=this.vlans(br);
		const want=st.mode=='access'?{mode:'access',access:st.access,nat:st.access,tag:[]}:st.mode=='trunk'?{mode:'trunk',access:st.nat,nat:st.nat,tag:st.tag.filter(function(t){return t!=st.nat;})}:{mode:'off',access:'',nat:'',tag:[]};
		const cur=JSON.parse(e.orig);
		if(cur.mode==want.mode&&cur.nat==want.nat&&cur.tag.slice().sort().join()==want.tag.slice().sort().join()){delete this.edit[name];return;}
		vl.forEach(function(v){
			const st2=v.vlan==want.nat?'u*':(want.tag.indexOf(v.vlan)>=0?'t':(self.state(v,name)=='u'&&want.mode!='off'?'u':''));
			self.setState(v,name,st2);
		});
		if(want.mode=='off')this.dropFromBridge(br,name);else this.addToBridge(br,name);
		delete this.edit[name];
		this.ver++;
	}
};

const vpPlusView=view.extend({poll_status(map,networks){let resolveZone=null;for(let ifc of networks){const row=map.querySelector('.cbi-section-table-row[data-sid="%s"]'.format(ifc.getName()));if(row==null)
continue;const dsc=row.querySelector('[data-name="_ifacestat"] > div');const box=row.querySelector('[data-name="_ifacebox"] .ifacebox-body');const btn1=row.querySelector('.cbi-section-actions .reconnect');const btn2=row.querySelector('.cbi-section-actions .down');const stat=document.querySelector('[id="%s-ifc-status"]'.format(ifc.getName()));resolveZone=render_ifacebox_status(box,ifc);const disabled=ifc?!ifc.isUp():true;const dynamic=ifc?ifc.isDynamic():false;const pending=ifc?ifc.isPending():false;if(dsc.hasAttribute('reconnect')){dom.content(dsc,E('em',_('Interface is starting...')));}
else if(dsc.hasAttribute('disconnect')){dom.content(dsc,E('em',_('Interface is stopping...')));}
else if(ifc.getProtocol()||uci.get('network',ifc.getName())==null){render_status(dsc,ifc,false);}
else if(!ifc.getProtocol()){const e=map.querySelector('[id="cbi-network-%s"] .cbi-button-edit'.format(ifc.getName()));if(e)e.disabled=true;const link=L.url('admin/system/package-manager')+'?query=luci-proto';dom.content(dsc,[E('em',_('Unsupported protocol type.')),E('br'),E('a',{href:link},_('Install protocol extensions...'))]);}
else{dom.content(dsc,E('em',_('Interface not present or not connected yet.')));}
if(stat){const dev=ifc.getL3Device()??ifc.getDevice();dom.content(stat,[E('img',{'src':L.resource('icons/%s%s.svg').format(dev?dev.getType():'ethernet',ifc.isUp()?'':'_disabled'),'title':dev?dev.getTypeI18n():_('Not present')}),render_status(E('span'),ifc,true)]);}
if(isReadonlyView===true){btn1.disabled=true;btn2.disabled=true;}
else if(btn1.classList.contains('spinning')||btn2.classList.contains('spinning')){btn1.disabled=true;btn2.disabled=true;}
else if(dynamic===true){btn1.disabled=true;btn2.disabled=true;}
else if(pending===true){btn1.disabled=true;btn2.disabled=false;}
else if(disabled===true){btn1.disabled=false;btn2.disabled=true;}
else{btn1.disabled=false;btn2.disabled=false;}}
document.querySelectorAll('.port-status-device[data-device]').forEach(function(node){nettools.updateDevBadge(node,network.instantiateDevice(node.getAttribute('data-device')));});document.querySelectorAll('.port-status-link[data-device]').forEach(function(node){nettools.updatePortStatus(node,network.instantiateDevice(node.getAttribute('data-device')));});return Promise.all([resolveZone,network.flushCache()]);},load(){return Promise.all([network.getDSLModemType(),network.getDevices(),fs.lines('/etc/iproute2/rt_tables'),uci.changes(),vpIf.load()]);},interfaceBridgeWithIfnameSections(){return uci.sections('network','interface').filter(function(ns){return ns.type=='bridge'&&!ns.ports&&ns.ifname;});},deviceWithIfnameSections(){return uci.sections('network','device').filter(function(ns){return ns.type=='bridge'&&!ns.ports&&ns.ifname;});},interfaceWithIfnameSections(){return uci.sections('network','interface').filter(function(ns){return!ns.device&&ns.ifname;});},handleBridgeMigration(ev){const tasks=[];this.interfaceBridgeWithIfnameSections().forEach(function(ns){const device_name='br-'+ns['.name'];tasks.push(uci.callAdd('network','device',null,{'name':device_name,'type':'bridge','ports':L.toArray(ns.ifname),'mtu':ns.mtu,'macaddr':ns.macaddr,'igmp_snooping':ns.igmp_snooping}));tasks.push(uci.callSet('network',ns['.name'],{'type':'','ifname':'','mtu':'','macaddr':'','igmp_snooping':'','device':device_name}));});return Promise.all(tasks).then(L.bind(ui.changes.init,ui.changes)).then(L.bind(ui.changes.apply,ui.changes));},renderBridgeMigration(){ui.showModal(_('Network bridge configuration migration'),[E('p',_('The existing network configuration needs to be changed for LuCI to function properly.')),E('p',_('Upon pressing "Continue", bridges configuration will be updated and the network will be restarted to apply the updated configuration.')),E('div',{'class':'right'},E('button',{'class':'btn cbi-button-action important','click':ui.createHandlerFn(this,'handleBridgeMigration')},_('Continue')))]);},handleIfnameMigration(ev){const tasks=[];this.deviceWithIfnameSections().forEach(function(ds){tasks.push(uci.callSet('network',ds['.name'],{'ifname':'','ports':L.toArray(ds.ifname)}));});this.interfaceWithIfnameSections().forEach(function(ns){tasks.push(uci.callSet('network',ns['.name'],{'ifname':'','device':ns.ifname}));});return Promise.all(tasks).then(L.bind(ui.changes.init,ui.changes)).then(L.bind(ui.changes.apply,ui.changes));},renderIfnameMigration(){ui.showModal(_('Network ifname configuration migration'),[E('p',_('The existing network configuration needs to be changed for LuCI to function properly.')),E('p',_('Upon pressing "Continue", ifname options will get renamed and the network will be restarted to apply the updated configuration.')),E('div',{'class':'right'},E('button',{'class':'btn cbi-button-action important','click':ui.createHandlerFn(this,'handleIfnameMigration')},_('Continue')))]);},render([dslModemType,netDevs,rtTables]){if(this.interfaceBridgeWithIfnameSections().length)
return this.renderBridgeMigration();else if(this.deviceWithIfnameSections().length||this.interfaceWithIfnameSections().length)
return this.renderIfnameMigration();let m,s,o;rtTables=rtTables.map(function(l){const m=l.trim().match(/^(\d+)\s+(\S+)$/);return m?[+m[1],m[2]]:null;}).filter(function(e){return e&&e[0]>0;});m=new form.Map('network');m.tabbed=true;m.chain('dhcp');s=m.section(form.GridSection,'interface',_('Interfaces'));s.anonymous=true;s.addremove=true;s.filterrow=true;s.addbtntitle=_('Add new interface...');s.load=function(){return Promise.all([network.getNetworks(),firewall.getZones(),uci.load('system')]).then(L.bind(function(data){this.networks=data[0];this.zones=data[1];},this));};s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));s.tab('physical',_('Physical Settings'));s.tab('brport',_('Bridge port specific options'));s.tab('bridgevlan',_('Bridge VLAN filtering'));s.tab('firewall',_('Firewall Settings'));s.tab('dhcp',_('DHCP Server'));s.cfgsections=function(){return vpIf.sortNets(this.networks).map(function(n){return n.getName()}).filter(function(n){return n!='loopback'});};s.modaltitle=function(section_id){return _('Interfaces')+' » '+section_id;};s.renderRowActions=function(section_id){var tdEl=this.super('renderRowActions',[section_id,_('Edit')]),net=this.networks.filter(function(n){return n.getName()==section_id})[0],disabled=net?!net.isUp():true,dynamic=net?net.isDynamic():false,pending=net?net.isPending():false;dom.content(tdEl.lastChild,[E('button',{'class':'cbi-button cbi-button-neutral reconnect','click':vpIf.guard(iface_updown,this,true,section_id),'title':_('Reconnect this interface'),},_('Restart')),E('button',{'class':'cbi-button cbi-button-neutral down','click':vpIf.guard(iface_updown,this,false,section_id),'title':_('Shutdown this interface'),},_('Stop')),tdEl.lastChild.firstChild,tdEl.lastChild.lastChild]);if(!dynamic&&net&&!uci.get('network',net.getName())){tdEl.lastChild.childNodes[0].disabled=true;tdEl.lastChild.childNodes[1].disabled=true;tdEl.lastChild.childNodes[2].disabled=true;tdEl.lastChild.childNodes[3].disabled=true;}
else if(dynamic===true){tdEl.lastChild.childNodes[0].disabled=true;tdEl.lastChild.childNodes[1].disabled=true;tdEl.lastChild.childNodes[2].disabled=true;tdEl.lastChild.childNodes[3].disabled=true;}
else if(pending===true){tdEl.lastChild.childNodes[0].disabled=true;tdEl.lastChild.childNodes[1].disabled=false;tdEl.lastChild.childNodes[2].disabled=false;tdEl.lastChild.childNodes[3].disabled=false;}
else if(disabled===true){tdEl.lastChild.childNodes[0].disabled=false;tdEl.lastChild.childNodes[1].disabled=true;tdEl.lastChild.childNodes[2].disabled=false;tdEl.lastChild.childNodes[3].disabled=false;}
else{tdEl.lastChild.childNodes[0].disabled=false;tdEl.lastChild.childNodes[1].disabled=false;tdEl.lastChild.childNodes[2].disabled=false;tdEl.lastChild.childNodes[3].disabled=false;}
return tdEl;};s.addModalOptions=function(s){const protoval=uci.get('network',s.section,'proto')||'none';let o,proto_select,proto_switch,ss,so;return network.getNetwork(s.section).then(L.bind(function(ifc){const protocols=network.getProtocols();protocols.sort(function(a,b){return L.naturalCompare(a.getProtocol(),b.getProtocol());});o=s.taboption('general',form.DummyValue,'_ifacestat_modal',_('Status'));o.modalonly=true;o.cfgvalue=L.bind(function(section_id){const net=this.networks.filter(function(n){return n.getName()==section_id})[0];return render_modal_status(E('div',{'id':'%s-ifc-status'.format(section_id),'class':'ifacebadge large'}),net);},this);o.write=function(){};proto_select=s.taboption('general',form.ListValue,'proto',_('Protocol'));proto_select.modalonly=true;proto_select.default='none';proto_switch=s.taboption('general',form.Button,'_switch_proto');proto_switch.modalonly=true;proto_switch.title=_('Really switch protocol?');proto_switch.inputtitle=_('Switch protocol');proto_switch.inputstyle='apply';proto_switch.onclick=L.bind(function(ev){s.map.save().then(L.bind(m.load,m)).then(L.bind(m.render,m)).then(L.bind(this.renderMoreOptionsModal,this,s.section));},this);o=s.taboption('general',widgets.DeviceSelect,'_net_device',_('Device'));o.ucioption='device';o.nobridges=false;o.optional=false;o.network=ifc.getName();o.exclude='@'+ifc.getName();o=s.taboption('general',form.Flag,'disabled',_('Disable this interface'));o.modalonly=true;o=s.taboption('general',form.Flag,'auto',_('Bring up on boot'));o.modalonly=true;o.default=o.enabled;if(L.hasSystemFeature('firewall')){o=s.taboption('firewall',widgets.ZoneSelect,'_zone',_('Create / Assign firewall-zone'),_('Choose the firewall zone you want to assign to this interface. Select <em>unspecified</em> to remove the interface from the associated zone or fill out the <em>custom</em> field to define a new zone and attach the interface to it.'));o.network=ifc.getName();o.optional=true;o.cfgvalue=function(section_id){return firewall.getZoneByNetwork(ifc.getName()).then(function(zone){return(zone!=null?zone.getName():null);});};o.write=o.remove=function(section_id,value){return Promise.all([firewall.getZoneByNetwork(ifc.getName()),(value!=null)?firewall.getZone(value):null]).then(function([old_zone,new_zone]){if(old_zone==null&&new_zone==null&&(value==null||value==''))
return;if(old_zone!=null&&new_zone!=null&&old_zone.getName()==new_zone.getName())
return;if(old_zone!=null)
old_zone.deleteNetwork(ifc.getName());if(new_zone!=null)
new_zone.addNetwork(ifc.getName());else if(value!=null)
return firewall.addZone(value).then(function(new_zone){new_zone.addNetwork(ifc.getName());});});};}
for(let p of protocols){proto_select.value(p.getProtocol(),p.getI18n());if(p.getProtocol()!=protoval)
proto_switch.depends('proto',p.getProtocol());}
if(L.hasSystemFeature('dnsmasq')||L.hasSystemFeature('odhcpd')){o=s.taboption('dhcp',form.SectionValue,'_dhcp',form.TypedSection,'dhcp');ss=o.subsection;ss.uciconfig='dhcp';ss.addremove=false;ss.anonymous=true;ss.tab('general',_('General Setup'));ss.tab('ipv4',_('IPv4 Settings'));ss.tab('ipv6',_('IPv6 Settings'));ss.tab('dhcpv6',_('DHCPv6 Settings'));ss.tab('ipv6-ra',_('IPv6 RA Settings'));ss.filter=function(section_id){return(uci.get('dhcp',section_id,'interface')==ifc.getName());};ss.renderSectionPlaceholder=function(){return E('div',{'class':'cbi-section-create'},[E('p',_('No DHCP Server configured for this interface')+' &#160; '),E('button',{'class':'cbi-button cbi-button-add','title':_('Set up DHCP Server'),'click':ui.createHandlerFn(this,function(section_id,ev){this.map.save(function(){uci.add('dhcp','dhcp',section_id);uci.set('dhcp',section_id,'interface',section_id);if(protoval=='static'){uci.set('dhcp',section_id,'start',100);uci.set('dhcp',section_id,'limit',150);uci.set('dhcp',section_id,'leasetime','12h');uci.set('dhcp',section_id,'dhcpv4','server');}else{uci.set('dhcp',section_id,'ignore',1);}});},ifc.getName())},_('Set up DHCP Server'))]);};if(L.hasSystemFeature('dnsmasq')){ss.taboption('general',form.Flag,'ignore',_('Ignore interface'),_('Disable <abbr title="Dynamic Host Configuration Protocol">DHCP</abbr> for this interface (dnsmasq only).'));}
if(protoval=='static'){so=ss.taboption('general',form.Flag,'dynamicdhcp',_('Dynamic <abbr title="Dynamic Host Configuration Protocol">DHCP</abbr>'),_('Dynamically allocate DHCP addresses for clients. If disabled, only clients having static leases will be served.'));so.default=so.enabled;so=ss.taboption('general',form.Value,'leasetime',_('Lease time'),_('Expiry time of leased addresses, minimum is 2 minutes (<code>2m</code>).'));so.optional=true;so.default='12h';so.validate=function(section_id,value){if(value==="infinite"||value==="deprecated"){return true;}
const regex=new RegExp("^[0-9]+[smhdw]?$","i");if(regex.test(value)){return true;}
return _("Invalid DHCP lease time format. Use integer values optionally followed by s, m, h, d, or w.");}
if(L.hasSystemFeature('dnsmasq')){ss.taboption('general',form.Flag,'force',_('Force'),_('Force DHCP on this network even if another server is detected (dnsmasq only).'));}
if(L.hasSystemFeature('dnsmasq')){ss.taboption('general',form.DynamicList,'dhcp_option',_('DHCP-Options'),_('Define additional DHCP options,  for example "<code>6,192.168.2.1,192.168.2.2</code>" which advertises different DNS servers to clients (dnsmasq only).'));ss.taboption('general',form.DynamicList,'dhcp_option_force',_('Force DHCP-Options'),_('As DHCP-Options; send unsolicited (dnsmasq only).'));}
if(L.hasSystemFeature('odhcpd','dhcpv4')||L.hasSystemFeature('dnsmasq')){so=ss.taboption('ipv4',form.RichListValue,'dhcpv4',_('DHCPv4 Service'),_('Enable or disable DHCPv4 services on this interface.'));so.optional=true;so.value('disabled',_('disabled'),_('Do not provide DHCPv4 services on this interface.'));so.value('server',_('enabled'),_('Provide DHCPv4 services on this interface.'));}
if(L.hasSystemFeature('odhcpd','dhcpv4')){so=ss.taboption('ipv4',form.Value,'ipv6_only_preferred',_('IPv6-Only Preferred'),_('Specifies how often (in seconds) clients should check whether IPv6-only mode is still preferred (see %s, odhcpd only).').format('<a href="%s" target="_blank">RFC8925</a>').format('https://www.rfc-editor.org/rfc/rfc8925'));so.optional=true;so.datatype='or(0, range(300,86400))';so.default='0';}
so=ss.taboption('ipv4',form.Value,'start',_('Start','DHCP IP range start address'),_('Lowest leased address as offset from the network address.'));so.optional=true;so.datatype='or(uinteger,ip4addr("nomask"))';so.default='100';so=ss.taboption('ipv4',form.Value,'limit',_('Limit'),_('Maximum number of leased addresses.'));so.optional=true;so.datatype='uinteger';so.default='150';if(L.hasSystemFeature('dnsmasq')){so=ss.taboption('ipv4',form.Value,'netmask',_('<abbr title="Internet Protocol Version 4">IPv4</abbr>-Netmask'),_('Override the netmask sent to clients. Normally it is calculated from the subnet that is served (dnsmasq only).'));so.optional=true;so.datatype='ip4addr';so.render=function(option_index,section_id,in_table){this.placeholder=get_netmask(s,true);return form.Value.prototype.render.apply(this,[option_index,section_id,in_table]);};so.validate=function(section_id,value){const uielem=this.getUIElement(section_id);if(uielem)
uielem.setPlaceholder(get_netmask(s,false));return form.Value.prototype.validate.apply(this,[section_id,value]);};}}
const has_other_master=uci.sections('dhcp','dhcp').filter(function(s){return(s.interface!=ifc.getName()&&s.master=='1');})[0];so=ss.taboption('ipv6',form.Flag,'master',_('Designated master'));so.readonly=has_other_master?true:false;so.description=has_other_master?_('Interface "%h" is already marked as designated master.').format(has_other_master.interface||has_other_master['.name']):_('Set this interface as master for RA and DHCPv6 relaying as well as NDP proxying.');so.validate=function(section_id,value){const hybrid_downstream_desc=_('Operate in <em>relay mode</em> if a designated master interface is configured and active, otherwise fall back to <em>server mode</em>.');const ndp_downstream_desc=_('Operate in <em>relay mode</em> if a designated master interface is configured and active, otherwise disable <abbr title="Neighbour Discovery Protocol">NDP</abbr> proxying.');const hybrid_master_desc=_('Operate in <em>relay mode</em> if an upstream IPv6 prefix is present, otherwise disable service.');let ra_server_allowed=true;const checked=this.formvalue(section_id);const dhcpv6=this.section.getOption('dhcpv6').getUIElement(section_id);const ndp=this.section.getOption('ndp').getUIElement(section_id);const ra=this.section.getOption('ra').getUIElement(section_id);switch(protoval){case'dhcp':case'dhcpv6':case'3g':case'l2tp':case'ppp':case'pppoa':case'pppoe':case'pptp':case'pppossh':case'ipip':case'gre':case'grev6':ra_server_allowed=false;break;}
if(checked=='1'||!ra_server_allowed){dhcpv6.node.querySelector('li[data-value="server"]').setAttribute('unselectable','');if(dhcpv6.getValue()=='server')
dhcpv6.setValue('hybrid');ra.node.querySelector('li[data-value="server"]').setAttribute('unselectable','');if(ra.getValue()=='server')
ra.setValue('hybrid');}
if(checked=='1'){dhcpv6.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=hybrid_master_desc;ra.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=hybrid_master_desc;ndp.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=hybrid_master_desc;}
else{if(ra_server_allowed){dhcpv6.node.querySelector('li[data-value="server"]').removeAttribute('unselectable');ra.node.querySelector('li[data-value="server"]').removeAttribute('unselectable');}
dhcpv6.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=hybrid_downstream_desc;ra.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=hybrid_downstream_desc;ndp.node.querySelector('li[data-value="hybrid"] > div > span').innerHTML=ndp_downstream_desc;}
return true;};so=ss.taboption('ipv6',form.RichListValue,'ra',_('<abbr title="Router Advertisement">RA</abbr>-Service'),_('Configures the operation mode of the <abbr title="Router Advertisement">RA</abbr> service on this interface.'));so.optional=true;so.value('',_('disabled'),_('Do not send any <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr> messages on this interface.'));so.value('server',_('server mode'),_('Send <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr> messages advertising this device as IPv6 router.'));so.value('relay',_('relay mode'),_('Forward <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr> messages received on the designated master interface to downstream interfaces.'));so.value('hybrid',_('hybrid mode'),' ');so=ss.taboption('ipv6-ra',form.RichListValue,'ra_default',_('Default router'),_('Configures the default router advertisement in <abbr title="Router Advertisement">RA</abbr> messages.'));so.optional=true;so.value('',_('automatic'),_('Announce this device as default router if a local IPv6 default route is present.'));so.value('1',_('on available prefix'),_('Announce this device as default router if a public IPv6 prefix is available, regardless of local default route availability.'));so.value('2',_('forced'),_('Announce this device as default router regardless of whether a prefix or default route is present.'));so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Flag,'ra_slaac',_('Enable <abbr title="Stateless Address Auto Config">SLAAC</abbr>'),_('Set the autonomous address-configuration flag in the prefix information options of sent <abbr title="Router Advertisement">RA</abbr> messages. When enabled, clients will perform stateless IPv6 address autoconfiguration.'));so.default=so.enabled;so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.ListValue,'ra_preference',_('Router Priority'),_('A tie-breaker for clients and their routes when multiple routers exist on the same network.'));so.default='medium';so.value('low',_('Low'));so.value('medium',_('Medium'));so.value('high',_('High'));so.depends('ra','server');so=ss.taboption('ipv6-ra',form.RichListValue,'ra_flags',_('<abbr title="Router Advertisement">RA</abbr> Flags'),_('Specifies the flags sent in <abbr title="Router Advertisement">RA</abbr> messages, for example to instruct clients to request further information via stateful DHCPv6.'));so.optional=true;so.value('managed-config',_('managed config (M)'),_('The <em>Managed address configuration</em> (M) flag indicates that IPv6 addresses are available via DHCPv6.'));so.value('other-config',_('other config (O)'),_('The <em>Other configuration</em> (O) flag indicates that other information, such as DNS servers, is available via DHCPv6.'));so.value('home-agent',_('mobile home agent (H)'),_('The <em>Mobile IPv6 Home Agent</em> (H) flag indicates that the device is also acting as Mobile IPv6 home agent on this link.'));so.multiple=true;so.select_placeholder=_('none');so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.cfgvalue=function(section_id){const flags=L.toArray(uci.get('dhcp',section_id,'ra_flags'));return flags.length?flags:['other-config'];};so.remove=function(section_id){const existing=L.toArray(uci.get('dhcp',section_id,'ra_flags'));if(this.isActive(section_id)){if(existing.length!=1||existing[0]!='none')
uci.set('dhcp',section_id,'ra_flags',['none']);}
else if(existing.length){uci.unset('dhcp',section_id,'ra_flags');}};so=ss.taboption('ipv6-ra',form.RichListValue,'_ra_pio_flags',_('RA <abbr title="Prefix Information Option">PIO</abbr> Flags'),_('Allow <abbr title="Prefix Information Option">PIO</abbr> flags sent in RA messages, globally for all prefixes.'));so.optional=true;so.value('pd',_('prefix delegation (PD) preferred (P)'),_('The PD <em>preferred</em> (P) flag indicates that the network prefers clients use PD instead of individual addresses via DHCPv6 or SLAAC. Requires DHCPv6 and DHCPv6-PD.'));so.multiple=true;so.default='';so.select_placeholder=_('none');so.depends({ra:'server'});so.depends({ra:'hybrid',master:'0'});so.cfgvalue=function(section_id){const p_flag=uci.get('dhcp',section_id,'dhcpv6_pd_preferred');const flags=[];if(p_flag)flags.push('pd');return flags;};so.remove=function(section_id){uci.unset('dhcp',section_id,'dhcpv6_pd_preferred');};so.write=function(section_id,value){if(value?.includes('pd'))
uci.set('dhcp',section_id,'dhcpv6_pd_preferred','1');return;}
so=ss.taboption('ipv6-ra',form.Value,'ra_pref64',_('NAT64 prefix'),_('Announce NAT64 prefix in <abbr title="Router Advertisement">RA</abbr> messages.')+' '+
_('See %s and %s.').format('<a href="%s" target="_blank">RFC6146</a>','<a href="%s" target="_blank">RFC8781</a>').format('https://www.rfc-editor.org/rfc/rfc6146','https://www.rfc-editor.org/rfc/rfc8781'));so.optional=true;so.datatype='cidr6';so.placeholder='64:ff9b::/96';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_maxinterval',_('Max <abbr title="Router Advertisement">RA</abbr> interval'),_('Maximum time allowed  between sending unsolicited <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr>. Default is 600 seconds.'));so.optional=true;so.datatype='uinteger';so.placeholder='600';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_mininterval',_('Min <abbr title="Router Advertisement">RA</abbr> interval'),_('Minimum time allowed  between sending unsolicited <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr>. Default is 200 seconds.'));so.optional=true;so.datatype='uinteger';so.placeholder='200';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_reachabletime',_('<abbr title="Router Advertisement">RA</abbr> Reachability Timer'),_('Units: milliseconds. 0 means unspecified.')+' '+
_('Dictates how long a node assumes a neighbor is reachable after a reachability confirmation; published in <abbr title="Router Advertisement">RA</abbr> messages.'));so.optional=true;so.datatype='range(0, 3600000)';so.placeholder='0';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_retranstime',_('<abbr title="Router Advertisement">RA</abbr> Retransmission Timer'),_('Units: milliseconds. 0 means unspecified.')+' '+
_('Controls retransmitted Neighbor Solicitation messages; published in <abbr title="Router Advertisement">RA</abbr> messages.'));so.optional=true;so.placeholder='0';so.datatype='range(0, 60000)';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_lifetime',_('<abbr title="Router Advertisement">RA</abbr> Lifetime'),_('Router Lifetime published  in <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr> messages.  Maximum is 9000 seconds.'));so.optional=true;so.datatype='range(0, 9000)';so.placeholder='2700';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'ra_mtu',_('<abbr title="Router Advertisement">RA</abbr> MTU'),_('The <abbr title="Maximum Transmission Unit">MTU</abbr>  to be published in <abbr title="Router Advertisement, ICMPv6 Type 134">RA</abbr> messages. Minimum is 1280 bytes.'));so.optional=true;so.datatype='range(1280, 65535)';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.load=function(section_id){const dev=ifc.getL3Device();const path=dev?"/proc/sys/net/ipv6/conf/%s/mtu".format(dev.getName()):null;return Promise.all([dev?L.resolveDefault(fs.read(path),dev.getMTU()):null,this.super('load',[section_id])]).then(L.bind(function(res){this.placeholder=+res[0];return res[1];},this));};so=ss.taboption('ipv6-ra',form.Value,'ra_hoplimit',_('<abbr title="Router Advertisement">RA</abbr> Hop Limit'),_('The maximum hops  to be published in <abbr title="Router Advertisement">RA</abbr> messages. Maximum is 255 hops.'));so.optional=true;so.datatype='range(0, 255)';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.load=function(section_id){const dev=ifc.getL3Device();const path=dev?"/proc/sys/net/ipv6/conf/%s/hop_limit".format(dev.getName()):null;return Promise.all([dev?L.resolveDefault(fs.read(path),64):null,this.super('load',[section_id])]).then(L.bind(function(res){this.placeholder=+res[0];return res[1];},this));};so=ss.taboption('ipv6-ra',form.Value,'max_preferred_lifetime',_('IPv6 Preferred Prefix Lifetime'),_('Maximum preferred lifetime for a prefix.'));so.optional=true;so.placeholder='45m';so.value('5m',_('5m (5 minutes)'));so.value('45m',_('45m (45 minutes - default)'));so.value('3h',_('3h (3 hours)'));so.value('12h',_('12h (12 hours)'));so.value('7d',_('7d (7 days)'));so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6-ra',form.Value,'max_valid_lifetime',_('IPv6 Valid Prefix Lifetime'),_('Maximum valid lifetime for a prefix.'));so.optional=true;so.placeholder='90m';so.value('5m',_('5m (5 minutes)'));so.value('90m',_('90m (90 minutes - default)'));so.value('3h',_('3h (3 hours)'));so.value('12h',_('12h (12 hours)'));so.value('7d',_('7d (7 days)'));so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so=ss.taboption('ipv6',form.RichListValue,'dhcpv6',_('DHCPv6-Service'),_('Configures the operation mode of the DHCPv6 service on this interface.'));so.optional=true;so.value('',_('disabled'),_('Do not offer DHCPv6 service on this interface.'));so.value('server',_('server mode'),_('Provide a DHCPv6 server on this interface and reply to DHCPv6 solicitations and requests.'));so.value('relay',_('relay mode'),_('Forward DHCPv6 messages between the designated master interface and downstream interfaces.'));so.value('hybrid',_('hybrid mode'),' ');so=ss.taboption('dhcpv6',form.Flag,'dhcpv6_pd',_('DHCPv6-<abbr title="Prefix Delegation">PD</abbr>'),_('Toggle IPv6 PD via DHCPv6.'));so.depends({dhcpv6:'server'});so=ss.taboption('dhcpv6',form.Value,'dhcpv6_pd_min_len',_('<abbr title="Prefix Delegation">PD</abbr> minimum length'),_('Configures the minimum delegated prefix length assigned to a requesting downstream router, potentially overriding a requested prefix length. If left unspecified, the device will assign the smallest available prefix greater than or equal to the requested prefix.'));so.placeholder='62';so.datatype='range(1,64)';so.depends({dhcpv6:'server',dhcpv6_pd:'1'});so=ss.taboption('ipv6',form.DynamicList,'dns',_('Announce IPv4/6 DNS servers'),_('Specifies a fixed list of DNS server addresses to announce via DHCPv6.')+'<br/>'+
_('Specifies a fixed list of DNS server addresses to announce via RA.')+'<br/>'+
_('If left unspecified, the device will announce itself as DNS server unless the <em>Local IPv6 DNS server</em> option is disabled.'));so.datatype='ipaddr("nomask")';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.depends('dhcpv6','server');so.depends({dhcpv6:'hybrid',master:'0'});so=ss.taboption('ipv6',form.Flag,'dns_service',_('Local IPv6 DNS server'),_('Announce this device as IPv6 DNS server.'));so.default=so.enabled;so.depends({ra:'server',dns:/^$/});so.depends({ra:'hybrid',dns:/^$/,master:'0'});so.depends({dhcpv6:'server',dns:/^$/});so.depends({dhcpv6:'hybrid',dns:/^$/,master:'0'});so=ss.taboption('ipv6',form.DynamicList,'dnr',_('Announce encrypted DNS servers'),_('Specifies a fixed list of encrypted DNS server addresses to announce via DHCPv6/<abbr title="Router Advertisement">RA</abbr> (see %s).').format('<a href="%s" target="_blank">RFC9463</a>').format('https://www.rfc-editor.org/rfc/rfc9463')+'<br/>'+
_('IPv4 addresses are only supported if <code>odhcpd</code> also handles DHCPv4.')+'<br/>'+
_('Syntax: <code>&lt;numeric priority&gt; &lt;domain-name&gt; [IP,...] [SVC parameter ...]</code>')+'<br/>'+
_('Example: <code>100 dns.example.com 2001:db8::53,192.168.1.53 alpn=doq port=853</code>')+'<br/>'+
_('Note: the <code>_lifetime=&lt;seconds&gt;</code> SVC parameter sets the lifetime of the announced server (use <code>0</code> to indicate a server which should no longer be used).'));so.datatype='string';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.depends('dhcpv6','server');so.depends({dhcpv6:'hybrid',master:'0'});so=ss.taboption('ipv6',form.DynamicList,'domain',_('Announce DNS domains'),_('Specifies a fixed list of DNS search domains to announce via DHCPv6.'));so.datatype='hostname';so.depends('ra','server');so.depends({ra:'hybrid',master:'0'});so.depends('dhcpv6','server');so.depends({dhcpv6:'hybrid',master:'0'});so=ss.taboption('dhcpv6',form.DynamicList,'ntp',_('NTP Servers'),_('DHCPv6 option 56. %s.','DHCPv6 option 56. RFC5908 link').format('<a href="%s" target="_blank">RFC5908</a>').format('https://www.rfc-editor.org/rfc/rfc5908#section-4'));so.datatype='host(0)';for(let x of uci.get('system','ntp','server')||''){so.value(x);}
const local_nets=this.networks.filter(function(n){return n.getName()!='loopback'});if(local_nets){if(uci.get('system','ntp','enable_server')){local_nets.forEach(function(n){n.getIPAddrs().forEach(function(i4){so.value(i4.split('/')[0]);});n.getIP6Addrs().forEach(function(i6){so.value(i6.split('/')[0]);});});}}
so.optional=true;so.rmempty=true;so.depends('dhcpv6','server');so.depends({dhcpv6:'hybrid',master:'0'});so=ss.taboption('ipv6',form.RichListValue,'ndp',_('<abbr title="Neighbour Discovery Protocol">NDP</abbr>-Proxy'),_('Configures the operation mode of the NDP proxy service on this interface.'));so.optional=true;so.value('',_('disabled'),_('Do not proxy any <abbr title="Neighbour Discovery Protocol">NDP</abbr> packets.'));so.value('relay',_('relay mode'),_('Forward <abbr title="Neighbour Discovery Protocol">NDP</abbr> <abbr title="Neighbour Solicitation, Type 135">NS</abbr> and <abbr title="Neighbour Advertisement, Type 136">NA</abbr> messages between the designated master interface and downstream interfaces.'));so.value('hybrid',_('hybrid mode'),' ');so=ss.taboption('ipv6',form.Flag,'ndproxy_routing',_('Learn routes'),_('Set up routes for proxied IPv6 neighbours.'));so.default=so.enabled;so.depends('ndp','relay');so.depends('ndp','hybrid');so=ss.taboption('ipv6',form.Flag,'ndproxy_slave',_('NDP-Proxy slave'),_('Set interface as NDP-Proxy external slave. Default is off.'));so.depends({ndp:'relay',master:'0'});so.depends({ndp:'hybrid',master:'0'});}
ifc.renderFormOptions(s);o=nettools.replaceOption(s,'advanced',form.Flag,'defaultroute',_('Use default gateway'),_('If unchecked, no default route is configured'));o.default=o.enabled;if(has_peerdns(protoval)){o=nettools.replaceOption(s,'advanced',form.Flag,'peerdns',_('Use DNS servers advertised by peer'),_('If unchecked, the advertised DNS server addresses are ignored'));o.default=o.enabled;}
o=nettools.replaceOption(s,'advanced',form.DynamicList,'dns',_('Use custom DNS servers'));if(has_peerdns(protoval))
o.depends('peerdns','0');o.datatype='ipaddr';o=nettools.replaceOption(s,'advanced',form.Value,'dns_metric',_('DNS weight'),_('The DNS server entries in the local resolv.conf are primarily sorted by the weight specified here'));o.datatype='uinteger';o.placeholder='0';o=nettools.replaceOption(s,'advanced',form.Value,'metric',_('Use gateway metric'),_('Metric is an ordinal, where a gateway with 1 is chosen 1st, 2 is chosen 2nd, 3 is chosen 3rd, etc'));o.datatype='uinteger';o.placeholder='0';if(L.hasSystemFeature('mptcp')){o=nettools.replaceOption(s,'advanced',form.RichListValue,'multipath',_('Multi-Path TCP'),_('Multi-Path TCP')+' %s'.format('<a href="%s" target="_blank">RFC8684</a>').format('https://www.rfc-editor.org/rfc/rfc8684.html')+'<br/>'+
_('For packets originating from this device, e.g. VPN.'));o.value('off',_('Off'),_('Disables this interface for MPTCP'));o.value('on',_('On'),_('No special configuration'));o.value('master',_('Master'),_('Sets default route for all traffic'));o.value('backup',_('Backup'),_('Hot standby; use this interface; do not forward traffic until no other interface is available (faster)'));o.value('handover',_('Handover'),_('Cold standby; Establish a connection only when no other interface is available (slower)'));}
o=nettools.replaceOption(s,'advanced',form.Value,'ip4table',_('Override IPv4 routing table'));o.datatype='or(uinteger, string)';for(let rt of rtTables)
o.value(rt[1],'%s (%d)'.format(rt[1],rt[0]));o=nettools.replaceOption(s,'advanced',form.Value,'ip6table',_('Override IPv6 routing table'));o.datatype='or(uinteger, string)';for(let rt of rtTables)
o.value(rt[1],'%s (%d)'.format(rt[1],rt[0]));if(has_sourcefilter(protoval)){o=nettools.replaceOption(s,'advanced',form.Flag,'sourcefilter',_('IPv6 source routing'),_('Automatically handle multiple uplink interfaces using source-based policy routing.'));o.default=o.enabled;}
o=nettools.replaceOption(s,'advanced',form.Flag,'delegate',_('Delegate IPv6 prefixes'),_('Enable downstream delegation of IPv6 prefixes available on this interface'));o.default=o.enabled;o=nettools.replaceOption(s,'advanced',form.Value,'ip6assign',_('IPv6 assignment length'),_('Assign a part of given length of every public IPv6-prefix to this interface'));o.value('',_('disabled'));o.value('64');o.datatype='max(128)';o=nettools.replaceOption(s,'advanced',form.Value,'ip6hint',_('IPv6 assignment hint'),_('Assign prefix parts using this hexadecimal subprefix ID for this interface.'));o.placeholder='0';o.validate=function(section_id,value){if(value==null||value=='')
return true;const n=parseInt(value,16);if(!/^(0x)?[0-9a-fA-F]+$/.test(value)||isNaN(n)||n>=0xffffffff)
return _('Expecting a hexadecimal assignment hint');return true;};for(let i=33;i<=64;i++)
o.depends('ip6assign',String(i));o=nettools.replaceOption(s,'advanced',form.DynamicList,'ip6class',_('IPv6 prefix filter'),_('If set, downstream subnets are only allocated from the given IPv6 prefix classes.'));o.value('local','local (%s)'.format(_('Local ULA')));const prefixClasses={};this.networks.forEach(function(net){const prefixes=net._ubus('ipv6-prefix');if(Array.isArray(prefixes)){prefixes.forEach(function(pfx){if(L.isObject(pfx)&&typeof(pfx['class'])=='string'){prefixClasses[pfx['class']]=prefixClasses[pfx['class']]||{};prefixClasses[pfx['class']][net.getName()]=true;}});}});Object.keys(prefixClasses).sort().forEach(function(c){const networks=Object.keys(prefixClasses[c]).sort().join(', ');o.value(c,(c!=networks)?'%s (%s)'.format(c,networks):c);});o=nettools.replaceOption(s,'advanced',form.Value,'ip6ifaceid',_('IPv6 suffix'),_("Optional. Allowed values: 'eui64', 'random', fixed value like '::1' or '::1:2'. When IPv6 prefix (like 'a:b:c:d::') is received from a delegating server, use the suffix (like '::1') to form the IPv6 address ('a:b:c:d::1') for the interface."));o.datatype='ip6hostid';o.placeholder='::1';o=nettools.replaceOption(s,'advanced',form.Value,'ip6weight',_('IPv6 preference'),_('When delegating prefixes to multiple downstreams, interfaces with a higher preference value are considered first when allocating subnets.'));o.datatype='uinteger';o.placeholder='0';for(let o of s.children){const deps=[];switch(o.option){case'proto':case'auto':case'_dhcp':case'_zone':case'_switch_proto':case'_ifacestat_modal':continue;case'igmp_snooping':case'stp':case'type':case'_net_device':for(let p of protocols){if(!p.isVirtual()){if(o.deps.length)
for(let od of o.deps)
deps.push(Object.assign({proto:p.getProtocol()},od));else
deps.push({proto:p.getProtocol()});}}
o.deps=deps;break;default:if(o.deps.length)
for(let od of o.deps)
od.proto=protoval;else
o.depends('proto',protoval);}}
this.activeSection=s.section;},this));};s.handleModalCancel=function(){const type=uci.get('network',this.activeSection||this.addedSection,'type');const device=(type=='bridge')?'br-%s'.format(this.activeSection||this.addedSection):null;uci.sections('network','bridge-vlan',function(bvs){if(device!=null&&bvs.device==device)
uci.remove('network',bvs['.name']);});return form.GridSection.prototype.handleModalCancel.apply(this,arguments);};s.handleAdd=function(ev){const m2=new form.Map('network');const s2=m2.section(form.NamedSection,'_new_');const protocols=network.getProtocols();let proto,name,device;protocols.sort(function(a,b){return L.naturalCompare(a.getProtocol(),b.getProtocol());});s2.render=function(){return Promise.all([{},this.renderUCISection('_new_')]).then(this.renderContents.bind(this));};name=s2.option(form.Value,'name',_('Name'));name.rmempty=false;name.datatype='uciname';name.placeholder=_('New interface name…');name.validate=function(section_id,value){if(uci.get('network',value)!=null)
return _('The interface name is already used');if(value.length>15)
return _('The interface name is too long');return true;};proto=s2.option(form.ListValue,'proto',_('Protocol'));proto.onchange=function(ev,section_id,value){const elem=name.getUIElement(section_id);elem.triggerValidation();};device=s2.option(widgets.DeviceSelect,'device',_('Device'));device.noaliases=false;device.optional=false;for(let p of protocols){proto.value(p.getProtocol(),p.getI18n());if(!p.isVirtual())
device.depends('proto',p.getProtocol());}
m2.render().then(L.bind(function(nodes){ui.showModal(_('Add new interface...'),[nodes,E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.hideModal},_('Cancel')),' ',E('button',{'class':'cbi-button cbi-button-positive important','click':ui.createHandlerFn(this,function(ev){const nameval=name.isValid('_new_')?name.formvalue('_new_'):null;const protoval=proto.isValid('_new_')?proto.formvalue('_new_'):null;const protoclass=protoval?network.getProtocol(protoval,nameval):null;if(nameval==null||protoval==null||nameval==''||protoval=='')
return;return protoclass.isCreateable(nameval).then(function(checkval){if(checkval!=null){ui.addNotification(null,E('p',_('New interface for "%s" can not be created: %s').format(protoclass.getI18n(),checkval)));ui.hideModal();return;}
return m.save(function(){const section_id=uci.add('network','interface',nameval);protoclass.set('proto',protoval);protoclass.addDevice(device.formvalue('_new_'));m.children[0].addedSection=section_id;ui.hideModal();ui.showModal(null,E('p',{'class':'spinning'},[_('Loading data…')]));}).then(L.bind(m.children[0].renderMoreOptionsModal,m.children[0],nameval));});})},_('Create interface'))])],'cbi-modal');nodes.querySelector('[id="%s"] input[type="text"]'.format(name.cbid('_new_'))).focus();},this));};s.handleRemove=function(section_id,ev){return vpIf.confirmDelete(section_id).then(L.bind(function(ok){if(!ok)return;return network.deleteNetwork(section_id).then(L.bind(function(section_id,ev){return form.GridSection.prototype.handleRemove.apply(this,[section_id,ev]);},this,section_id,ev));},this));};o=s.option(form.DummyValue,'_ifacebox');o.modalonly=false;o.textvalue=function(section_id){const net=this.section.networks.filter(function(n){return n.getName()==section_id})[0];const zone=net?this.section.zones.filter(function(z){return!!z.getNetworks().filter(function(n){return n==section_id})[0]})[0]:null;if(!net)
return;const node=E('div',{'class':'ifacebox'},[E('div',{'class':'ifacebox-head','style':firewall.getZoneColorStyle(zone),'title':zone?_('Part of zone %q').format(zone.getName()):_('No zone assigned')},E('strong',net.getName())),E('div',{'class':'ifacebox-body','id':'%s-ifc-devices'.format(section_id),'data-network':section_id},[E('img',{'src':L.resource('icons/ethernet_disabled.svg'),'style':'width:16px; height:16px'}),E('br'),E('small','?')])]);render_ifacebox_status(node.childNodes[1],net);return node;};o=s.option(form.DummyValue,'_ifacestat');o.modalonly=false;o.textvalue=function(section_id){const net=this.section.networks.filter(function(n){return n.getName()==section_id})[0];if(!net)
return;const node=E('div',{'id':'%s-ifc-description'.format(section_id)});render_status(node,net,false);return node;};o=s.taboption('advanced',form.Flag,'delegate',_('Use builtin IPv6-management'));o.modalonly=true;o.default=o.enabled;o=s.taboption('advanced',form.Flag,'force_link',_('Force link'),_('Set interface properties regardless of the link carrier (If set, carrier sense events do not invoke hotplug handlers).'));o.modalonly=true;o.defaults={'1':[{proto:'static'}],'0':[]};s=m.section(form.GridSection,'device',_('Devices'));s.addremove=true;s.anonymous=true;s.addbtntitle=_('Add device configuration…');s.cfgsections=function(){return vpIf.sortDevs(this.vpStockSections());};s.vpStockSections=function(){const sections=uci.sections('network','device');const section_ids=sections.sort(function(a,b){return L.naturalCompare(a.name,b.name)}).map(function(s){return s['.name']});for(let nd of netDevs){if(sections.filter(function(s){return s.name==nd.getName()}).length)
continue;if(nd.getType()=='wifi'&&!nd.isUp())
continue;const m=nd.isBridge()?nd.getName().match(/^br-([A-Za-z0-9_]+)$/):null;const s=m?uci.get('network',m[1]):null;if(s&&s['.type']=='interface'&&s.type=='bridge')
continue;section_ids.push('dev:%s'.format(nd.getName()));}
return section_ids;};s.renderMoreOptionsModal=function(section_id,ev){const m=section_id.match(/^dev:(.+)$/);if(m){const devtype=getDevType(section_id);section_id=uci.add('network','device');uci.set('network',section_id,'name',m[1]);uci.set('network',section_id,'type',(devtype!='ethernet')?devtype:null);this.addedSection=section_id;}
return this.super('renderMoreOptionsModal',[section_id,ev]);};s.renderRowActions=function(section_id){const trEl=this.super('renderRowActions',[section_id,_('Configure…')]);const deleteBtn=trEl.querySelector('button:last-child');deleteBtn.firstChild.data=_('Unconfigure');deleteBtn.setAttribute('title',_('Remove related device settings from the configuration'));deleteBtn.disabled=section_id.match(/^dev:/)?true:null;return trEl;};s.modaltitle=function(section_id){const m=section_id.match(/^dev:(.+)$/);const name=m?m[1]:uci.get('network',section_id,'name');return name?'%s: %q'.format(getDevTypeDesc(section_id),name):_('Add device configuration');};s.addModalOptions=function(s){return Promise.resolve(this.vpStockModal(s)).then(function(){vpVl.addPortTab(s,getDevice(s.section));});};s.vpStockModal=function(s){const isNew=(uci.get('network',s.section,'name')==null);const dev=getDevice(s.section);const devName=dev?dev.getName():null;if(devName){return L.resolveDefault(callNetworkDeviceStatus(devName),{}).then((status)=>{const hasPSE=(status.pse!=null);nettools.addDeviceOptions(s,dev,isNew,rtTables,hasPSE);});}else{nettools.addDeviceOptions(s,dev,isNew,rtTables,false);return Promise.resolve();}};s.handleModalCancel=function(map){const name=uci.get('network',this.addedSection,'name');uci.sections('network','bridge-vlan',function(bvs){if(name!=null&&bvs.device==name)
uci.remove('network',bvs['.name']);});if(map.addedVLANs)
for(let mav of map.addedVLANs)
uci.remove('network',mav);if(this.addedSection)
uci.remove('network',this.addedSection);return form.GridSection.prototype.handleModalCancel.apply(this,arguments);};s.handleRemove=function(section_id,ev){if(!(ev&&ev.vpOk)){const self=this,args=arguments;return vpIf.confirmUnconf(section_id).then(function(ok){if(ok)return self.handleRemove(section_id,{vpOk:true});});}const name=uci.get('network',section_id,'name');const type=uci.get('network',section_id,'type');if(name!=null&&type=='bridge'){uci.sections('network','bridge-vlan',function(bvs){if(bvs.device==name)
uci.remove('network',bvs['.name']);});}
return form.GridSection.prototype.handleRemove.apply(this,arguments);};function getDevice(section_id){const m=section_id.match(/^dev:(.+)$/);const name=m?m[1]:uci.get('network',section_id,'name');return netDevs.filter(function(d){return d.getName()==name})[0];}
function getDevType(section_id){const dev=getDevice(section_id);const cfg=uci.get('network',section_id);const type=cfg?(uci.get('network',section_id,'type')||'ethernet'):(dev?dev.getType():'');switch(type){case'':return null;case'vlan':case'8021q':return'8021q';case'8021ad':return'8021ad';case'bonding':return'bonding';case'bridge':return'bridge';case'tunnel':return'tunnel';case'macvlan':return'macvlan';case'veth':return'veth';case'vrf':return'vrf';case'wifi':case'alias':case'switch':case'ethernet':default:return'ethernet';}}
function getDevTypeDesc(section_id){switch(getDevType(section_id)||''){case'':return E('em',[_('Device not present')]);case'8021q':return _('VLAN (802.1q)');case'8021ad':return _('VLAN (802.1ad)');case'bonding':return _('Aggregation device');case'bridge':return _('Bridge device');case'tunnel':return _('Tunnel device');case'macvlan':return _('MAC VLAN');case'veth':return _('Virtual Ethernet');case'vrf':return _('Virtual Routing and Forwarding (VRF)');default:return _('Network device');}}
o=s.option(form.DummyValue,'name',_('Device'));o.modalonly=false;o.textvalue=function(section_id){const dev=getDevice(section_id);const ext=section_id.match(/^dev:/);const icon=render_iface(dev);if(ext)
icon.querySelector('img').style.opacity='.5';return E('span',{'class':'ifacebadge'},[icon,E('span',{'style':ext?'opacity:.5':null},[dev?dev.getName():(uci.get('network',section_id,'name')||'?')])]);};o=s.option(form.DummyValue,'type',_('Type'));o.textvalue=getDevTypeDesc;o.modalonly=false;o=s.option(form.DummyValue,'macaddr',_('MAC Address'));o.modalonly=false;o.textvalue=function(section_id){const dev=getDevice(section_id);const val=uci.get('network',section_id,'macaddr');const mac=dev?dev.getMAC():null;return val?E('strong',{'data-tooltip':_('The value is overridden by configuration.')},[val.toUpperCase()]):(mac||'-');};o=s.option(form.DummyValue,'mtu',_('MTU'));o.modalonly=false;o.textvalue=function(section_id){const dev=getDevice(section_id);const val=uci.get('network',section_id,'mtu');const mtu=dev?dev.getMTU():null;return val?E('strong',{'data-tooltip':_('The value is overridden by configuration.')},[val]):(mtu||'-').toString();};s=m.section(form.TypedSection,'globals',_('Global network options'));s.addremove=false;s.anonymous=true;o=s.option(form.Value,'ula_prefix',_('IPv6 ULA-Prefix'),_('Unique Local Address (%s) - prefix <code>fd00::/8</code> (the L bit is always 1).').format('<a href="%s" target="_blank">RFC4193</a>').format('https://datatracker.ietf.org/doc/html/rfc4193#section-3')+' '+
_('ULA for IPv6 is analogous to IPv4 private network addressing.')+' '+
_('This prefix is randomly generated at first install.'));o.datatype='cidr6';o=s.option(form.Value,'dhcp_default_duid',_('Default DUID'),_('The default <abbr title="DHCP Unique Identifier">DUID</abbr> for this device, used when acting as a DHCP server or client. The client identifier can be overridden on a per-interface basis.')+'<br />'+
_('This identifier is randomly generated the first time the device is booted.'));o.datatype='and(rangelength(6,260),hexstring)';if(L.hasSystemFeature('mptcp')){o=s.option(form.Flag,'multipath',_('Multi-Path TCP'),_('For packets originating from this device, e.g. VPN.'));o.optional=true;}
const l3mdevhelp1=_('%s services running on this device in the default VRF context (ie., not bound to any VRF device) shall work across all VRF domains.');const l3mdevhelp2=_('Off means VRF traffic will be handled exclusively by sockets bound to VRFs.');o=s.option(form.Flag,'tcp_l3mdev',_('TCP Layer 3 Master Device (tcp_l3mdev) accept'),l3mdevhelp1.format('TCP')+'<br/>'+
l3mdevhelp2);o=s.option(form.Flag,'udp_l3mdev',_('UDP Layer 3 Master Device (udp_l3mdev) accept'),l3mdevhelp1.format('UDP')+'<br/>'+
l3mdevhelp2);o=s.option(form.ListValue,'packet_steering',_('Packet Steering'),_('Enable packet steering across CPUs. May help or hinder network speed.'));o.value('0',_('Disabled'));o.value('1',_('Enabled'));o.value('2',_('Enabled (all CPUs)'));o.default='1';o.optional=true;const steer_flow=uci.get('network','globals','steering_flows');o=s.option(form.Value,'steering_flows',_('Steering flows (<abbr title="Receive Packet Steering">RPS</abbr>)'),_('Directs packet flows to specific CPUs where the local socket owner listens (the local service).')+' '+
_('Note: this setting is for local services on the device only (not for forwarding).'));o.value('',_('Standard: none'));o.value('128',_('Suggested: 128'));o.value('256',_('256'));o.depends('packet_steering','1');o.depends('packet_steering','2');o.datatype='uinteger';o.default=steer_flow;if(dslModemType!=null){s=m.section(form.TypedSection,'dsl',_('DSL'));s.anonymous=true;o=s.option(form.ListValue,'annex',_('Annex'));if(dslModemType=='vdsl'){o.value('a',_('ADSL (all variants) Annex A/L/M + VDSL2 Annex A/B/C'));o.value('b',_('ADSL (all variants) Annex B + VDSL2 Annex A/B/C'));o.value('j',_('ADSL (all variants) Annex B/J + VDSL2 Annex A/B/C'));}else{o.value('a',_('ADSL (all variants) Annex A/L/M'));o.value('b',_('ADSL (all variants) Annex B'));o.value('j',_('ADSL (all variants) Annex B/J'));}
o.value('m',_('ADSL (all variants) Annex M'));o.value('at1',_('ANSI T1.413'));o.value('admt',_('ADSL (G.992.1) Annex A'));o.value('bdmt',_('ADSL (G.992.1) Annex B'));o.value('alite',_('Splitterless ADSL (G.992.2) Annex A'));o.value('a2',_('ADSL2 (G.992.3) Annex A'));o.value('b2',_('ADSL2 (G.992.3) Annex B'));o.value('l',_('ADSL2 (G.992.3) Annex L'));o.value('m2',_('ADSL2 (G.992.3) Annex M'));o.value('a2p',_('ADSL2+ (G.992.5) Annex A'));o.value('b2p',_('ADSL2+ (G.992.5) Annex B'));o.value('m2p',_('ADSL2+ (G.992.5) Annex M'));o=s.option(form.ListValue,'tone',_('Tone'));o.value('',_('auto'));o.value('a',_('A43C + J43 + A43'));o.value('av',_('A43C + J43 + A43 + V43'));o.value('b',_('B43 + B43C'));o.value('bv',_('B43 + B43C + V43'));if(dslModemType=='vdsl'){o=s.option(form.ListValue,'xfer_mode',_('Encapsulation mode'));o.value('',_('auto'));o.value('atm',_('ATM (Asynchronous Transfer Mode)'));o.value('ptm',_('PTM/EFM (Packet Transfer Mode)'));o=s.option(form.ListValue,'line_mode',_('DSL line mode'));o.value('',_('auto'));o.value('adsl',_('ADSL'));o.value('vdsl',_('VDSL'));o=s.option(form.ListValue,'ds_snr_offset',_('Downstream SNR offset'));o.default='0';for(let i=-100;i<=100;i+=5)
o.value(i,_('%.1f dB').format(i/10));}
s.option(form.Value,'firmware',_('Firmware File'));}
if(L.hasSystemFeature('br2684ctl')){s=m.section(form.TypedSection,'atm-bridge',_('ATM Bridges'),_('ATM bridges expose encapsulated ethernet in AAL5 connections as virtual Linux network interfaces which can be used in conjunction with DHCP or PPP to dial into the provider network.'));s.addremove=true;s.anonymous=true;s.addbtntitle=_('Add ATM Bridge');s.handleAdd=function(ev){const sections=uci.sections('network','atm-bridge');let max_unit=-1;for(let s of sections){const unit=+s.unit;if(!isNaN(unit)&&unit>max_unit)
max_unit=unit;}
return this.map.save(function(){const sid=uci.add('network','atm-bridge');uci.set('network',sid,'unit',max_unit+1);uci.set('network',sid,'atmdev',0);uci.set('network',sid,'encaps','llc');uci.set('network',sid,'payload','bridged');uci.set('network',sid,'vci',35);uci.set('network',sid,'vpi',8);});};s.tab('general',_('General Setup'));s.tab('advanced',_('Advanced Settings'));o=s.taboption('general',form.Value,'vci',_('ATM Virtual Channel Identifier (VCI)'));s.taboption('general',form.Value,'vpi',_('ATM Virtual Path Identifier (VPI)'));o=s.taboption('general',form.ListValue,'encaps',_('Encapsulation mode'));o.value('llc',_('LLC'));o.value('vc',_('VC-Mux'));s.taboption('advanced',form.Value,'atmdev',_('ATM device number'));s.taboption('advanced',form.Value,'unit',_('Bridge unit number'));o=s.taboption('advanced',form.ListValue,'payload',_('Forwarding mode'));o.value('bridged',_('bridged'));o.value('routed',_('routed'));}
return m.render().then(L.bind(function(m,nodes){poll.add(L.bind(function(){const section_ids=m.children[0].cfgsections();const tasks=[];for(let sid of section_ids){const row=nodes.querySelector('.cbi-section-table-row[data-sid="%s"]'.format(sid));const dsc=row.querySelector('[data-name="_ifacestat"] > div');const btn1=row.querySelector('.cbi-section-actions .reconnect');const btn2=row.querySelector('.cbi-section-actions .down');if(dsc.getAttribute('reconnect')==''){dsc.setAttribute('reconnect','1');tasks.push(fs.exec('/sbin/ifup',[sid]).catch(function(e){ui.addNotification(null,E('p',e.message));}));}
else if(dsc.getAttribute('disconnect')==''){dsc.setAttribute('disconnect','1');tasks.push(fs.exec('/sbin/ifdown',[sid]).catch(function(e){ui.addNotification(null,E('p',e.message));}));}
else if(dsc.getAttribute('reconnect')=='1'){dsc.removeAttribute('reconnect');btn1.classList.remove('spinning');btn1.disabled=false;}
else if(dsc.getAttribute('disconnect')=='1'){dsc.removeAttribute('disconnect');btn2.classList.remove('spinning');btn2.disabled=false;}}
return Promise.all(tasks).then(L.bind(network.getNetworks,network)).then(L.bind(function(nets){this.poll_status(nodes,nets);vpIf.paint(nodes,nets);},this));},this),5);return vpIf.attach(nodes);},this,m));}});
return view.extend({__init__(){return L.Request.get(L.resource('view/network/interfaces.js')).then(function(r){return r.ok&&r.text().length==61012;},function(){return false;}).then(function(same){return same?new vpPlusView():L.require('view.network.interfaces');});}});
