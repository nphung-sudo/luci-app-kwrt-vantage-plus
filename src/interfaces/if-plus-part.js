/* kwrt-vantage-plus: helpers for the Interfaces page (interfaces-plus).
   Adds an Internet overview, groups the rows by role, shows zone, DHCP range, devices online and port speeds under
   each row, and asks before Restart/Stop/Delete on an interface whose loss would cut the Internet or this page.
   Read-only: every change still goes through the stock form and buttons. */
const vpIf={
	css:'@@CSS@@',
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
