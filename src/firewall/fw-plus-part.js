/* kwrt-vantage-plus: shared helpers for the Firewall pages (zones-plus, rules-plus, forwards-plus).
   Read-only: reads uci firewall/dhcp, the ARP table, interface status and host hints. All edits still go
   through the stock forms on the page. */
const vpFw={
	css:'@@CSS@@',
	/* stock OpenWrt rules (names from /etc/config/firewall defaults) */
	DEF:{'Allow-DHCP-Renew':1,'Allow-Ping':1,'Allow-IGMP':1,'Allow-DHCPv6':1,'Allow-MLD':1,'Allow-ICMPv6-Input':1,'Allow-ICMPv6-Forward':1,'Allow-IPSec-ESP':1,'Allow-ISAKMP':1},
	/* hidden behind "Show hidden": VPN passthrough defaults (no IPsec VPN in use) and IPv6-only rules */
	DEF_HIDE:{'Allow-IPSec-ESP':1,'Allow-ISAKMP':1},
	callRead:rpc.declare({object:'file',method:'read',params:['path'],expect:{data:''}}),
	callDump:rpc.declare({object:'network.interface',method:'dump',expect:{'interface':[]}}),
	callHints:rpc.declare({object:'luci-rpc',method:'getHostHints',expect:{'':{}}}),
	arp:{},leases:{},hints:{},wanIp:null,wanIf:null,
	load(){
		const self=this;
		return Promise.all([
			L.resolveDefault(uci.load('dhcp'),null),
			L.resolveDefault(self.callRead('/proc/net/arp'),''),
			L.resolveDefault(self.callDump(),[]),
			L.resolveDefault(self.callHints(),{})
		]).then(function(r){
			self.arp={};
			String(r[1]||'').split('\n').slice(1).forEach(function(l){const c=l.trim().split(/\s+/);if(c.length>=4&&c[2]!='0x0')self.arp[c[0]]=c[3].toUpperCase();});
			self.leases={};
			uci.sections('dhcp','host').forEach(function(h){L.toArray(h.ip).forEach(function(ip){self.leases[ip]={name:h.name||'',mac:L.toArray(h.mac).join(' ').toUpperCase()};});});
			self.hints={};
			Object.keys(r[3]||{}).forEach(function(mac){const h=r[3][mac];L.toArray(h.ipaddrs||h.ipv4).forEach(function(ip){if(h.name)self.hints[ip]=h.name;});});
			self.wanIp=null;self.wanIf=null;
			(r[2]||[]).forEach(function(i){if(!i.up||self.wanIp)return;
				if((i.route||[]).some(function(rt){return rt.target=='0.0.0.0'&&rt.mask==0;})&&(i['ipv4-address']||[]).length){self.wanIp=i['ipv4-address'][0].address;self.wanIf=i['interface'];}});
		});
	},
	host(ip){
		const l=this.leases[ip];
		return {name:(l&&l.name)||this.hints[ip]||'',fixed:!!l,online:ip?!!this.arp[ip]:null};
	},
	zones(){return uci.sections('firewall','zone').map(function(z){return {name:z.name,input:(z.input||'').toUpperCase(),forward:(z.forward||'').toUpperCase(),masq:z.masq=='1'};}).filter(function(z){return z.name;});},
	on(s){return s.enabled!='0';},
	dir(s){const src=s.src||'',dest=s.dest||'';
		const a=src==''?_('router'):(src=='*'?_('any zone'):src),b=dest==''?_('router'):(dest=='*'?_('any zone'):dest);
		return a+' → '+b;},
	ports(s,key){return L.toArray(s[key]).join(' ').replace(/\s+/g,', ');},
	dot(on){return E('span',{'class':'vp-dot '+(on?'vp-on':'vp-off')});},
	style(){return E('style',{},[this.css]);},
	/* everything reachable from the Internet */
	exposure(){
		const self=this,out={fwd:[],inp:[]};
		uci.sections('firewall','redirect').forEach(function(s){
			if((s.target||'DNAT')!='DNAT'||(s.src||'wan')!='wan')return;
			const h=self.host(s.dest_ip);
			out.fwd.push({s:s,h:h,on:self.on(s),port:self.ports(s,'src_dport')||_('all'),dport:self.ports(s,'dest_port')||self.ports(s,'src_dport')});
		});
		uci.sections('firewall','rule').forEach(function(s){
			if(s.src!='wan'||s.dest||(s.target||'').toUpperCase()!='ACCEPT'||self.DEF[s.name])return;
			out.inp.push({s:s,on:self.on(s),port:self.ports(s,'dest_port')||_('all ports')});
		});
		return out;
	},
	warnings(){
		const self=this,w=[],ex=this.exposure();
		this.zones().forEach(function(z){if(z.name=='wan'&&z.input=='ACCEPT')w.push(['err',_('Zone wan accepts all input: every service on the router is open to the Internet.')]);});
		ex.fwd.forEach(function(f){if(!f.on)return;
			const n=f.s.name||f.s['.name'];
			if(!f.s.dest_ip)return;
			if(!f.h.fixed)w.push(['warn',_('Port forward %s points to %s, which has no static lease: the device may get another address.').format(n,f.s.dest_ip)]);
			if(!f.h.online)w.push(['info',_('Port forward %s: %s is not online now (not in the ARP table).').format(n,f.s.dest_ip)]);});
		ex.inp.forEach(function(i){if(i.on)w.push(['warn',_('Rule %s opens port %s on the router to the Internet.').format(i.s.name||i.s['.name'],i.port)]);});
		return w;
	},
	/* zone x zone matrix: rows = from, columns = to (+ router) */
	matrix(){
		const self=this,zs=this.zones(),fw={},rules=uci.sections('firewall','rule').filter(function(s){return self.on(s)&&(s.target||'').toUpperCase()=='ACCEPT';});
		uci.sections('firewall','forwarding').forEach(function(f){if(self.on(f))fw[f.src+'>'+f.dest]=1;});
		const redir=uci.sections('firewall','redirect').filter(function(s){return self.on(s)&&(s.target||'DNAT')=='DNAT';});
		const cell=function(src,dest){
			const ex=rules.filter(function(r){return r.src==src&&(dest==null?!r.dest:(r.dest==dest||r.dest=='*'));});
			const rd=dest==null?[]:redir.filter(function(r){return (r.src||'wan')==src&&(r.dest||'lan')==dest&&r.dest_ip;});
			const z=zs.filter(function(x){return x.name==src;})[0];
			let st,cls;
			if(dest==null){st=z.input=='ACCEPT'?'open':'blocked';}
			else if(dest==src){st=z.forward=='ACCEPT'?'open':'blocked';}
			else st=fw[src+'>'+dest]?'open':'blocked';
			cls=st=='open'?'vp-m-open':((ex.length||rd.length)?'vp-m-part':'vp-m-shut');
			const tip=ex.map(function(r){return (r.name||r['.name'])+(r.dest_port?' ('+self.ports(r,'dest_port')+')':'');}).concat(rd.map(function(r){return (r.name||r['.name'])+' ('+_('port forward')+')';}));
			const lines=[E('strong',{},st=='open'?_('Allowed'):_('Blocked'))];
			if(st!='open'){
				if(ex.length)lines.push(E('div',{'class':'vp-muted'},_('%d rule(s) allow').format(ex.length)));
				if(rd.length)lines.push(E('div',{'class':'vp-muted'},_('%d port forward(s)').format(rd.length)));
			}
			return E('td',{'class':cls,'title':tip.join('\n')},lines);
		};
		const head=E('tr',{},[E('th',{},_('From \\ To'))].concat(zs.map(function(z){return E('th',{},z.name);})).concat([E('th',{},_('Router itself'))]));
		const body=zs.map(function(z){return E('tr',{},[E('th',{},z.name)].concat(zs.map(function(d){return cell(z.name,d.name);})).concat([cell(z.name,null)]));});
		return E('table',{'class':'vp-matrix'},[head].concat(body));
	},
	summary(){
		const self=this,ex=this.exposure(),w=this.warnings();
		const fwdRows=ex.fwd.map(function(f){const s=f.s;
			return E('tr',{'class':'tr'+(f.on?'':' vp-off-row')},[
				E('td',{'class':'td'},[s.name||s['.name'],f.on?'':E('span',{'class':'vp-muted'},' ('+_('disabled')+')')]),
				E('td',{'class':'td vp-mono'},L.toArray(s.proto||'tcp udp').join('/')+' '+f.port),
				E('td',{'class':'td'},s.dest_ip?[self.dot(f.h.online),' ',f.h.name||_('unknown device'),' ',E('span',{'class':'vp-mono vp-muted'},s.dest_ip+':'+f.dport)]:E('span',{'class':'vp-muted'},_('router itself'))),
				E('td',{'class':'td vp-mono vp-muted'},self.wanIp?self.wanIp+':'+f.port.split(',')[0]:'-')
			]);});
		const inpRows=ex.inp.map(function(i){const s=i.s;
			return E('tr',{'class':'tr'+(i.on?'':' vp-off-row')},[
				E('td',{'class':'td'},s.name||s['.name']),
				E('td',{'class':'td vp-mono'},L.toArray(s.proto||'tcp udp').join('/')+' '+i.port),
				E('td',{'class':'td'},_('router itself')),
				E('td',{'class':'td'},i.on?E('span',{'class':'vp-badge vp-b-err'},_('Open')):E('span',{'class':'vp-badge vp-b-ok'},_('Off')))
			]);});
		return E('div',{'class':'cbi-section vp-fw'},[this.style(),
			E('h3',{},_('Overview')),
			w.length?E('div',{'class':'vp-warns'},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})):E('div',{'class':'vp-muted'},_('No problems found.')),
			E('h5',{},_('Open to the Internet')+(self.wanIp?' · WAN '+self.wanIp+(self.wanIf?' ('+self.wanIf+')':''):'')),
			(fwdRows.length||inpRows.length)?E('table',{'class':'table vp-exp'},[
				E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Name')),E('th',{'class':'th'},_('Port')),E('th',{'class':'th'},_('Goes to')),E('th',{'class':'th'},_('From outside'))])
			].concat(fwdRows,inpRows)):E('div',{'class':'vp-muted'},_('Nothing is forwarded or opened from the Internet.')),
			E('h5',{},_('Who can reach whom')),
			E('div',{'class':'vp-mwrap'},this.matrix()),
			E('div',{'class':'vp-muted vp-legend'},_('Allowed: zone forwarding or accept policy. Blocked: only the listed rules or port forwards get through (hover a cell for names). Edit zones below, rules in Traffic Rules.'))
		]);
	},
	/* Port Forwards: target device under each row */
	decorateForwards(mapEl){
		const self=this;
		mapEl.querySelectorAll('tr.cbi-section-table-row[data-sid]').forEach(function(tr){
			const old=tr.querySelector('.vp-fwd');if(old)old.remove();
			const sid=tr.getAttribute('data-sid'),s=uci.get('firewall',sid);if(!s||s['.type']!='redirect')return;
			const td=tr.querySelector('td');if(!td)return;
			const lines=[];
			if(s.dest_ip&&(s.target||'DNAT')=='DNAT'){
				const h=self.host(s.dest_ip);
				lines.push(E('div',{},[self.dot(h.online),' ',h.name||_('unknown device'),' · ',h.online?_('Online'):_('Offline')]));
				if(!h.fixed)lines.push(E('div',{'class':'vp-iss vp-warn'},_('No static lease for %s').format(s.dest_ip)));
			}
			else if(!s.dest_ip&&(s.target||'DNAT')=='DNAT')lines.push(E('div',{'class':'vp-muted'},(L.toArray(s.src_dport)[0]=='53'?_('Catches DNS from %s and answers it on the router (AdGuard Home)'):_('Sends this traffic from %s to the router itself')).format(s.src||'wan')));
			if((s.src||'wan')=='wan'&&self.wanIp&&s.src_dport)lines.push(E('div',{'class':'vp-muted vp-mono'},_('From outside: %s').format(self.wanIp+':'+L.toArray(s.src_dport)[0])));
			if(lines.length)td.appendChild(E('div',{'class':'vp-fwd'},lines));
			tr.classList.toggle('vp-off-row',s.enabled=='0');
		});
	},
	/* Traffic Rules: search, direction filter, hidden defaults, direction badge */
	ruleState:{q:'',dir:'',all:false},
	ruleBar(mapEl){
		const self=this,st=this.ruleState;
		const q=E('input',{'type':'search','placeholder':_('Search name, port, IP…'),'value':st.q,'input':function(){st.q=this.value.toLowerCase();self.paintRules(mapEl);}});
		const sel=E('select',{'class':'cbi-input-select','change':function(){st.dir=this.value;self.paintRules(mapEl);}});
		const btn=E('button',{'class':'btn cbi-button','click':function(ev){ev.preventDefault();st.all=!st.all;self.paintRules(mapEl);}});
		const cnt=E('span',{'class':'vp-muted'});
		this.rb={q:q,sel:sel,btn:btn,cnt:cnt};
		return E('div',{'class':'vp-bar vp-fwbar'},[this.style(),q,sel,btn,cnt]);
	},
	hiddenRule(s){return !!this.DEF_HIDE[s.name]||(s.family||'').toLowerCase()=='ipv6';},
	paintRules(mapEl){
		const self=this,st=this.ruleState,rb=this.rb;if(!rb)return;
		const rows=[].slice.call(mapEl.querySelectorAll('tr.cbi-section-table-row[data-sid]'));
		const dirs={};let shown=0,hidden=0;
		rows.forEach(function(tr){
			const s=uci.get('firewall',tr.getAttribute('data-sid'));if(!s)return;
			const d=self.dir(s);dirs[d]=(dirs[d]||0)+1;
			let td=tr.querySelector('td'),b=td&&td.querySelector('.vp-rtag');
			if(td&&!b){b=E('div',{'class':'vp-rtag'});td.appendChild(b);}
			if(b){b.innerHTML='';b.appendChild(E('span',{'class':'vp-dir'},d));if(self.DEF[s.name])b.appendChild(E('span',{'class':'vp-def'},_('default')));}
			tr.classList.toggle('vp-off-row',s.enabled=='0');
			const hid=!st.all&&self.hiddenRule(s);if(hid)hidden++;
			const txt=(tr.textContent||'').toLowerCase();
			const ok=!hid&&(!st.dir||st.dir==d)&&(!st.q||txt.indexOf(st.q)>=0);
			tr.style.display=ok?'':'none';if(ok)shown++;
		});
		const keys=Object.keys(dirs).sort();
		if(rb.sel.getAttribute('data-k')!=keys.join('|')){
			rb.sel.innerHTML='';rb.sel.appendChild(E('option',{'value':''},_('All directions')));
			keys.forEach(function(k){rb.sel.appendChild(E('option',{'value':k},k+' ('+dirs[k]+')'));});
			rb.sel.setAttribute('data-k',keys.join('|'));
		}
		rb.sel.value=st.dir;
		const nh=rows.filter(function(tr){const s=uci.get('firewall',tr.getAttribute('data-sid'));return s&&self.hiddenRule(s);}).length;
		rb.btn.textContent=st.all?_('Hide IPv6 / VPN defaults'):_('Show %d hidden (IPv6 / VPN defaults)').format(nh);
		rb.btn.style.display=nh?'':'none';
		rb.cnt.textContent=_('%d of %d rules').format(shown,rows.length);
	},
	observe(mapEl,fn){
		let t=null,busy=false;
		new MutationObserver(function(){if(busy)return;clearTimeout(t);t=setTimeout(function(){busy=true;try{fn();}finally{setTimeout(function(){busy=false;},0);}},60);}).observe(mapEl,{childList:true,subtree:true});
	},
	attachRules(mapEl){
		const self=this,sec=mapEl.querySelector('.cbi-section');
		if(sec){const tbl=sec.querySelector('table');(tbl||sec.firstChild)&&(tbl?tbl.parentNode.insertBefore(this.ruleBar(mapEl),tbl):sec.insertBefore(this.ruleBar(mapEl),sec.firstChild));}
		this.paintRules(mapEl);
		this.observe(mapEl,function(){self.paintRules(mapEl);});
	},
	attachForwards(mapEl){
		const self=this;mapEl.insertBefore(this.style(),mapEl.firstChild);
		this.decorateForwards(mapEl);
		this.observe(mapEl,function(){self.decorateForwards(mapEl);});
	},
	attachZones(mapEl,rs){
		const first=mapEl.querySelector('.cbi-section');
		if(first)first.parentNode.insertBefore(this.summary(),first);
		this.rs=rs||{};
		const row=mapEl.querySelector('.cbi-value[data-name="fullcone"]');
		if(row){this.fcNote=E('div',{'class':'vp-note vp-fcnote'});row.parentNode.insertBefore(this.fcNote,row.nextSibling);this.paintFullcone();
			const sel=row.querySelector('select');if(sel)sel.addEventListener('change',L.bind(function(){this.paintFullcone(sel.value);},this));}
	},
	/* Enable FullCone NAT: plain explanation, which firewall applies the option, what runs now, warnings */
	paintFullcone(val){
		const self=this,d=uci.sections('firewall','defaults')[0]||{},v=val!=null?val:(d.fullcone||'0');
		const fw4=L.hasSystemFeature('firewall4');
		const run={fullcone:_('Full Cone (FULLCONENAT)'),nat1:_('Full Cone (Broadcom NAT1)'),disabled:_('off (normal NAT)')}[this.rs.nat_mode]||_('unknown');
		const w=[];
		if(v!='0'&&d.flow_offloading=='1')w.push(['warn',_('Routing/NAT offloading is on: offloaded connections can skip Full Cone, and the two may not work well together.')]);
		const fwd=this.exposure().fwd.filter(function(f){return f.on;});
		if(v!='0'&&fwd.length)w.push(['info',_('Port forwards stay as they are (%s); Full Cone only adds ports that devices open themselves.').format(fwd.map(function(f){return f.s.name||f.s['.name'];}).join(', '))]);
		if(v!='0'&&!fw4&&!L.hasSystemFeature('fullcone'))w.push(['err',_('No Full Cone kernel module is loaded: this setting has no effect.')]);
		const on=this.rs.nat_mode&&this.rs.nat_mode!='disabled';
		if((v!='0')!=on&&val==null)w.push(['info',_('The saved setting and the running firewall differ: Save & Apply restarts the firewall with it.')]);
		dom.content(this.fcNote,[
			E('div',{},_('Full Cone lets any host on the Internet reach a port that a device in your network opened itself (game consoles and video calls then report NAT type “Open”). Unlike DMZ, nothing is open until a device opens it; the price is that, while it stays open, anyone can send to it.')),
			E('div',{'class':'vp-muted vp-sm'},(fw4?_('Applied by fw4 (nftables) with the nft_fullcone module.'):_('Applied by fw3 (iptables) with the xt_FULLCONENAT module.'))+' '+_('Running now: %s.').format(run)),
			w.length?E('div',{'class':'vp-warns'},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})):''
		]);
	}
};
