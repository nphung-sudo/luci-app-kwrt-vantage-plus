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
			L.resolveDefault(network.getWifiNetworks(),[])
		]).then(function(r){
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
		[['#cbi-network-device',_('Devices are the physical ports, bridges and VLANs. Interfaces (the first tab) sit on top of them and carry the addresses.')],
		 ['#cbi-network-globals',_('Settings for the whole router. The defaults are fine; change them only for a specific reason.')]].forEach(function(x){
			const s=root.querySelector(x[0]);if(s&&!s.querySelector(':scope > .vp-tabnote'))s.insertBefore(E('div',{'class':'vp-note vp-tabnote'},x[1]),s.firstChild);
		});
		if(Date.now()-this.arpAt>30000)this.loadArp();
	},
	attach(root){
		const self=this;
		this.paint(root);
		let t=null;
		new MutationObserver(function(){
			if(root.querySelector('#cbi-network-interface .vp-ov')&&root.querySelector('#cbi-network-interface .vp-grp'))return;
			clearTimeout(t);t=setTimeout(function(){self.paint(root);},50);
		}).observe(root,{childList:true,subtree:true});
		return root;
	}
};
