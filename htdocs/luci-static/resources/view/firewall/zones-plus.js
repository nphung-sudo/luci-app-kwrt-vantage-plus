'use strict';'require view';'require dom';'require fs';'require poll';'require rpc';'require uci';'require form';'require network';'require firewall';'require tools.firewall as fwtool';'require tools.widgets as widgets';
/* kwrt-vantage-plus: shared helpers for the Firewall pages (zones-plus, rules-plus, forwards-plus).
   Read-only: reads uci firewall/dhcp, the ARP table, interface status and host hints. All edits still go
   through the stock forms on the page. */
const vpFw={
	css:".vp-fw h3 { margin: 0 0 8px; }\n.vp-fw h5 { margin: 16px 0 6px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); }\n.vp-muted { color: var(--text-3, #888); font-size: .85em; }\n.vp-mono { font-family: var(--v-mono, monospace); font-size: .9em; }\n.vp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }\n.vp-on { background: var(--ok, #3fb950); }\n.vp-off { background: var(--text-3, #888); opacity: .5; }\n.vp-warns { display: flex; flex-direction: column; gap: 4px; }\n.vp-iss { font-size: .88em; line-height: 1.35; }\n.vp-iss.vp-warn { color: var(--warn, #d29922); }\n.vp-iss.vp-err { color: var(--err, #e5534b); }\n.vp-iss.vp-info { color: var(--text-3, #888); }\n.vp-off-row { opacity: .5; }\n.vp-badge { padding: 1px 8px; border-radius: 999px; font-size: .78em; font-weight: 600; }\n.vp-b-ok { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.vp-b-err { color: var(--err, #e5534b); background: color-mix(in srgb, var(--err, #e5534b) 12%, transparent); }\n.vp-exp { width: 100%; }\n.vp-mwrap { overflow-x: auto; }\ntable.vp-matrix { border-collapse: separate; border-spacing: 4px; }\ntable.vp-matrix th { font-size: .8em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); text-align: left; padding: 4px 8px; font-weight: 600; }\ntable.vp-matrix td { min-width: 110px; padding: 8px 10px; border-radius: 8px; font-size: .88em; vertical-align: top; }\ntable.vp-matrix td strong { display: block; }\n.vp-m-open { background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.vp-m-open strong { color: var(--ok, #3fb950); }\n.vp-m-part { background: color-mix(in srgb, var(--warn, #d29922) 12%, transparent); cursor: help; }\n.vp-m-part strong { color: var(--warn, #d29922); }\n.vp-m-shut { background: color-mix(in srgb, var(--text-3, #888) 10%, transparent); }\n.vp-m-shut strong { color: var(--text-3, #888); }\n.vp-legend { margin-top: 6px; }\n.vp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0 0 10px; }\n.vp-bar input[type=search] { width: 18em; min-width: 0; }\n.vp-bar select { width: auto; min-width: 0; }\n.vp-rtag { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }\n.vp-dir, .vp-def { font-size: .75em; padding: 0 6px; border-radius: 6px; border: 1px solid var(--line, rgba(127,127,127,.3)); color: var(--text-3, #888); white-space: nowrap; }\n.vp-def { border-style: dashed; }\n.vp-fwd { margin-top: 4px; font-size: .85em; display: flex; flex-direction: column; gap: 2px; }\n.vp-note { margin: 4px 0 12px; padding: 8px 12px; border-radius: 8px; font-size: .88em; border: 1px solid var(--line, rgba(127,127,127,.3)); display: flex; flex-direction: column; gap: 4px; }\n.vp-fcnote { margin-left: 200px; max-width: 760px; }\n@media (max-width: 900px) { .vp-fcnote { margin-left: 0; } }\n.vp-sm { font-size: .85em; }",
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

const vpPlusView=view.extend({callConntrackHelpers:rpc.declare({object:'luci',method:'getConntrackHelpers',expect:{result:[]}}),getRuntimeStatus(){return L.resolveDefault(fs.exec_direct('/usr/libexec/luci-firewall-status',[],'json'),{});},load(){return Promise.all([this.callConntrackHelpers(),firewall.getDefaults(),this.getRuntimeStatus(),vpFw.load()]);},render(data){if(fwtool.checkLegacySNAT())
return fwtool.renderMigration();else
return this.renderZones(data);},renderZones([ctHelpers,fwDefaults,runtimeStatus]){let m,s,o,out;const fw4=L.hasSystemFeature('firewall4');const runtimeStatusText=E('span',{},['-']);const updateRuntimeStatus=(status)=>{const natModes={fullcone:'FULLCONENAT',nat1:_('Broadcom Fullcone NAT1'),disabled:_('Disabled')};const natMode=natModes[status?.nat_mode]||_('Unknown');const tcpcca=status?.tcp_cca?status.tcp_cca.toUpperCase():_('Unknown');runtimeStatusText.textContent=_('Running status: %s, TCP congestion control algorithm is %s').format(natMode,tcpcca);};const addTCPCCAOption=()=>{const tcpcca=s.option(form.DummyValue,'_vp_tcpcca',_('TCP CCA'),_('Running value, set in /etc/sysctl.d. Read-only: the old selector changed nothing.'));tcpcca.cfgvalue=()=>(runtimeStatus&&runtimeStatus.tcp_cca)||'-';};updateRuntimeStatus(runtimeStatus);m=new form.Map('firewall',_('Firewall - Zone Settings'),_('The firewall creates zones over your network interfaces to control network traffic flow.'));s=m.section(form.TypedSection,'defaults',_('General Settings'));s.anonymous=true;s.addremove=false;o=s.option(form.Flag,'synflood_protect',_('Enable SYN-flood protection'));o.cfgvalue=function(section_id){const val=uci.get('firewall',section_id,'synflood_protect');return(val!=null)?val:uci.get('firewall',section_id,'syn_flood');};o.write=function(section_id,value){uci.unset('firewall',section_id,'syn_flood');uci.set('firewall',section_id,'synflood_protect',value);};o.remove=function(section_id){uci.unset('firewall',section_id,'syn_flood');uci.unset('firewall',section_id,'synflood_protect');};o=s.option(form.Flag,'drop_invalid',_('Drop invalid packets'));if(L.hasSystemFeature('fullcone')){o=s.option(form.ListValue,'fullcone',_('Enable FullCone NAT'));o.value('0',_('Disable'));o.value('1',_('FULLCONENAT'));o.value('2',_('Broadcom Fullcone NAT1'));addTCPCCAOption();if(fw4)
o=s.option(form.Flag,'fullcone6',_('Enable FullCone NAT6'));o.depends('fullcone','1');}
else{addTCPCCAOption();}
let p=[s.option(form.ListValue,'input',_('Input'),_('Default for traffic to the router itself when a zone sets nothing.')),s.option(form.ListValue,'output',_('Output'),_('Default for traffic sent by the router.')),s.option(form.ListValue,'forward',_('Forward'),_('Default for traffic passing between zones without a forwarding or rule.'))];for(let popt of p){popt.value('REJECT',_('reject'));popt.value('DROP',_('drop'));popt.value('ACCEPT',_('accept'));}
const hasMediatekHNAT=fw4&&runtimeStatus?.hnat_available===true;if(L.hasSystemFeature('offloading')||hasMediatekHNAT){s=m.section(form.TypedSection,'defaults',_('Routing/NAT Offloading'),_('Not fully compatible with QoS/SQM.'));s.anonymous=true;s.addremove=false;o=s.option(form.RichListValue,"offloading_type",_("Flow offloading type"));o.value('0',_("None"));o.value('1',_("Software flow offloading"),_('Software based offloading for routing/NAT.'));if(L.hasSystemFeature('offloading_hw'))
o.value('2',_("Hardware flow offloading"),_('Hardware based offloading for routing with/without NAT.')+' '+_(' Requires hardware NAT support.'));if(hasMediatekHNAT)
o.value('3',"Mediatek HNAT","基于Mediatek原厂闭源驱动的HNAT卸载");o.optional=false;o.load=function(section_id){const flow_offloading=uci.get('firewall',section_id,'flow_offloading');const flow_offloading_hw=uci.get('firewall',section_id,'flow_offloading_hw');const has_hw_offloading=L.hasSystemFeature('offloading_hw');if(hasMediatekHNAT&&flow_offloading==='3')
return'3';return(flow_offloading==='1')?((flow_offloading_hw==='1'&&has_hw_offloading)?'2':'1'):'0';};o.write=function(section_id,value){uci.set('firewall',section_id,'flow_offloading',value==='3'?'3':((value==='1'||value==='2')?'1':'0'));uci.unset('firewall',section_id,'mediatek_hnat');uci.set('firewall',section_id,'flow_offloading_hw',(value==='2'&&L.hasSystemFeature('offloading_hw'))?'1':null);};}
s=m.section(form.GridSection,'zone',_('Zones'));s.addremove=true;s.anonymous=true;s.sortable=true;s.filterrow=true;s.nodescriptions=true;s.handleRemove=function(section_id,ev){return firewall.deleteZone(section_id).then(L.bind(function(){return this.super('handleRemove',[section_id,ev]);},this));};s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));s.tab('conntrack',_('Conntrack Settings'));s.tab('extra',_('Extra iptables arguments'));o=s.taboption('general',form.DummyValue,'_generalinfo');o.rawhtml=true;o.modalonly=true;o.cfgvalue=function(section_id){let name=uci.get('firewall',section_id,'name');if(name==null)
name=_("this new zone");return _('This section defines common properties of %q. The <em>input</em> and <em>output</em> options set the default policies for traffic entering and leaving this zone while the <em>forward</em> option describes the policy for forwarded traffic between different networks within the zone. <em>Covered networks</em> specifies which available networks are members of this zone.').replace(/%s/g,name).replace(/%q/g,'"'+name+'"');};o=s.taboption('general',form.Value,'name',_('Name'));o.placeholder=_('Unnamed zone');o.modalonly=true;o.rmempty=false;o.datatype=fw4?'ucifw4zonename':'and(ucifw4zonename,maxlength(11))';o.write=function(section_id,formvalue){const cfgvalue=this.cfgvalue(section_id);if(cfgvalue==null||cfgvalue=='')
return uci.set('firewall',section_id,'name',formvalue);else if(cfgvalue!=formvalue)
return firewall.renameZone(cfgvalue,formvalue);};o=s.option(widgets.ZoneForwards,'_info',_('Zone ⇒ Forwards'));o.editable=true;o.modalonly=false;o.cfgvalue=function(section_id){return uci.get('firewall',section_id,'name');};p=[s.taboption('general',form.ListValue,'input',_('Input')),s.taboption('general',form.ListValue,'output',_('Output')),s.taboption('general',form.ListValue,'forward',_('Intra zone forward'))];for(let popt of p){popt.value('REJECT',_('reject'));popt.value('DROP',_('drop'));popt.value('ACCEPT',_('accept'));popt.editable=true;}
p[0].default=fwDefaults.getInput();p[1].default=fwDefaults.getOutput();p[2].default=fwDefaults.getForward();o=s.taboption('general',form.Flag,'masq',_('IPv4 Masquerading'),_('Enable network address and port translation IPv4 (NAT4 or NAPT4) for outbound traffic on this zone. This is typically enabled on the <em>wan</em> zone.'));o.editable=true;o.tooltip=function(section_id){var family=uci.get('firewall',section_id,'family')
var masq_src=uci.get('firewall',section_id,'masq_src')
var masq_dest=uci.get('firewall',section_id,'masq_dest')
if((!family||family.indexOf('6')==-1)&&(masq_src||masq_dest))
return _('Limited masquerading enabled');return null;};o=s.taboption('general',form.Flag,'mtu_fix',_('MSS clamping'));o.modalonly=true;o=s.taboption('general',widgets.NetworkSelect,'network',_('Covered networks'));o.modalonly=true;o.multiple=true;o.cfgvalue=function(section_id){return uci.get('firewall',section_id,'network');};o.write=function(section_id,formvalue){const name=uci.get('firewall',section_id,'name');const cfgvalue=this.cfgvalue(section_id);const oldNetworks=L.toArray(cfgvalue);const newNetworks=L.toArray(formvalue);oldNetworks.sort();newNetworks.sort();if(oldNetworks.join(' ')==newNetworks.join(' '))
return;const tasks=[firewall.getZone(name)];if(Array.isArray(formvalue))
for(let netname of newNetworks){tasks.push(network.getNetwork(netname).then(L.bind(function(netname,net){return net||network.addNetwork(netname,{'proto':'none'});},this,netname)));}
return Promise.all(tasks).then(function(zone_networks){if(zone_networks[0]){zone_networks[0].clearNetworks();for(var i=1;i<zone_networks.length;i++)
zone_networks[0].addNetwork(zone_networks[i].getName());}});};o=s.taboption('advanced',form.DummyValue,'_advancedinfo');o.rawhtml=true;o.modalonly=true;o.cfgvalue=function(section_id){let name=uci.get('firewall',section_id,'name');if(name==null)
name=_("this new zone");return _('The options below control the forwarding policies between this zone (%s) and other zones. <em>Destination zones</em> cover forwarded traffic <strong>originating from %q</strong>. <em>Source zones</em> match forwarded traffic from other zones <strong>targeted at %q</strong>. The forwarding rule is <em>unidirectional</em>, e.g. a forward from lan to wan does <em>not</em> imply a permission to forward from wan to lan as well.').format(name);};o=s.taboption('advanced',widgets.DeviceSelect,'device',_('Covered devices'),_('Use this option to classify zone traffic by raw, non-<em>uci</em> managed network devices.'));o.modalonly=true;o.noaliases=true;o.multiple=true;o=s.taboption('advanced',form.DynamicList,'subnet',_('Covered subnets'),_('Use this option to classify zone traffic by source or destination subnet instead of networks or devices.'));o.datatype='neg(cidr("true"))';o.modalonly=true;o.multiple=true;if(fw4){o=s.taboption('advanced',form.Flag,'masq6',_('IPv6 Masquerading'),_('Enable network address and port translation IPv6 (NAT6 or NAPT6) for outbound traffic on this zone.'));o.modalonly=true;o.tooltip=function(section_id){const family=uci.get('firewall',section_id,'family')
const masq_src=uci.get('firewall',section_id,'masq_src')
const masq_dest=uci.get('firewall',section_id,'masq_dest')
if((!family||family.indexOf('6')>=0)&&(masq_src||masq_dest))
return _('Limited masquerading enabled');return null;};}
o=s.taboption('advanced',form.ListValue,'family',_('Restrict to address family'));o.value('',_('IPv4 and IPv6'));o.value('ipv4',_('IPv4 only'));o.value('ipv6',_('IPv6 only'));o.modalonly=true;o=s.taboption('advanced',form.DynamicList,'masq_src',_('Restrict Masquerading to given source subnets'));if(fw4){o.datatype='list(neg(or(uciname,hostname,ipmask)))';}else{o.depends('family','');o.depends('family','ipv4');o.datatype='list(neg(or(uciname,hostname,ipmask4)))';}
o.placeholder='0.0.0.0/0';o.modalonly=true;o=s.taboption('advanced',form.DynamicList,'masq_dest',_('Restrict Masquerading to given destination subnets'));if(fw4){o.datatype='list(neg(or(uciname,hostname,ipmask)))';}else{o.depends('family','');o.depends('family','ipv4');o.datatype='list(neg(or(uciname,hostname,ipmask4)))';}
o.placeholder='0.0.0.0/0';o.modalonly=true;o=s.taboption('conntrack',form.Flag,'masq_allow_invalid',_('Allow "invalid" traffic'),_('Do not install extra rules to reject forwarded traffic with conntrack state <em>invalid</em>. This may be required for complex asymmetric route setups.'));o.modalonly=true;o=s.taboption('conntrack',form.Flag,'auto_helper',_('Automatic helper assignment'),_('Automatically assign conntrack helpers based on traffic protocol and port'));o.default=o.enabled;o.modalonly=true;o=s.taboption('conntrack',form.MultiValue,'helper',_('Conntrack helpers'),_('Explicitly choses allowed connection tracking helpers for zone traffic'));o.depends('auto_helper','0');o.modalonly=true;for(let cth of ctHelpers)
o.value(cth.name,E('<span><span class="hide-close">%s (%s)</span><span class="hide-open">%s</span></span>'.format(cth.description,cth.name.toUpperCase(),cth.name.toUpperCase())));o=s.taboption('advanced',form.MultiValue,'log',_('Enable logging'),_('Log matched packets on the selected tables to syslog.'));o.modalonly=true;o.value('filter');o.value('mangle');o.placeholder='No table selected';const TABLES={filter:1,mangle:2};o.cfgvalue=function(section_id){let bitfield=this.super('load',[section_id])||this.default;return Object.keys(TABLES).filter(table=>bitfield&TABLES[table]);};o.write=function(section_id,value){let bitfield=L.toArray(value).reduce((acc,table)=>acc|(TABLES[table]||0),0);return this.super('write',[section_id,bitfield]);};o=s.taboption('advanced',form.Value,'log_limit',_('Limit log messages'));o.depends({log:[],"!reverse":true});o.placeholder='10/minute';o.modalonly=true;if(!fw4){o=s.taboption('extra',form.DummyValue,'_extrainfo');o.rawhtml=true;o.modalonly=true;o.cfgvalue=function(section_id){return _('Passing raw iptables arguments to source and destination traffic classification rules allows to match packets based on other criteria than interfaces or subnets. These options should be used with extreme care as invalid values could render the firewall ruleset broken, completely exposing all services.');};o=s.taboption('extra',form.Value,'extra_src',_('Extra source arguments'),_('Additional raw <em>iptables</em> arguments to classify zone source traffic, e.g. <code>-p tcp --sport 443</code> to only match inbound HTTPS traffic.'));o.modalonly=true;o.cfgvalue=function(section_id){return uci.get('firewall',section_id,'extra_src')||uci.get('firewall',section_id,'extra');};o.write=function(section_id,value){uci.unset('firewall',section_id,'extra');uci.set('firewall',section_id,'extra_src',value);};o=s.taboption('extra',form.Value,'extra_dest',_('Extra destination arguments'),_('Additional raw <em>iptables</em> arguments to classify zone destination traffic, e.g. <code>-p tcp --dport 443</code> to only match outbound HTTPS traffic.'));o.modalonly=true;o.cfgvalue=function(section_id){return uci.get('firewall',section_id,'extra_dest')||uci.get('firewall',section_id,'extra_src')||uci.get('firewall',section_id,'extra');};o.write=function(section_id,value){uci.unset('firewall',section_id,'extra');uci.set('firewall',section_id,'extra_dest',value);};}
o=s.taboption('general',form.DummyValue,'_forwardinfo');o.rawhtml=true;o.modalonly=true;o.cfgvalue=function(section_id){let name=uci.get('firewall',section_id,'name');if(name==null)
name=_("this new zone");return _('The options below control the forwarding policies between this zone (%s) and other zones. <em>Destination zones</em> cover forwarded traffic <strong>originating from %q</strong>. <em>Source zones</em> match forwarded traffic from other zones <strong>targeted at %q</strong>. The forwarding rule is <em>unidirectional</em>, e.g. a forward from lan to wan does <em>not</em> imply a permission to forward from wan to lan as well.').format(name);};out=o=s.taboption('general',widgets.ZoneSelect,'out',_('Allow forward to <em>destination zones</em>:'));o.nocreate=true;o.multiple=true;o.modalonly=true;o.filter=function(section_id,value){return(uci.get('firewall',section_id,'name')!=value);};o.cfgvalue=function(section_id){const out=(this.option=='out');const zone=this.lookupZone(uci.get('firewall',section_id,'name'));const fwds=zone?zone.getForwardingsBy(out?'src':'dest'):[];const value=[];for(let fwd of fwds)
value.push(out?fwd.getDestination():fwd.getSource());return value;};o.write=o.remove=function(section_id,formvalue){const out=(this.option=='out');const zone=this.lookupZone(uci.get('firewall',section_id,'name'));const fwds=zone?zone.getForwardingsBy(out?'src':'dest'):[];if(formvalue==null)
formvalue=[];if(Array.isArray(formvalue)){for(let fwd of fwds){var cmp=out?fwd.getDestination():fwd.getSource();if(!formvalue.filter(function(d){return d==cmp}).length)
zone.deleteForwarding(fwd);}
for(let fv of formvalue)
if(out)
zone.addForwardingTo(fv);else
zone.addForwardingFrom(fv);}};o=s.taboption('general',widgets.ZoneSelect,'in',_('Allow forward from <em>source zones</em>:'));o.nocreate=true;o.multiple=true;o.modalonly=true;o.write=o.remove=out.write;o.filter=out.filter;o.cfgvalue=out.cfgvalue;return m.render().then(L.bind(function(mapEl){const firstSection=mapEl.querySelector('.cbi-section');const statusSection=E('div',{'class':'cbi-section firewall-runtime-status','style':'overflow-x:auto'},[E('div',{'style':'padding:.75em 1.5em;color:#008000;font-size:1em;font-weight:600;white-space:nowrap'},[runtimeStatusText])]);firstSection.parentNode.insertBefore(statusSection,firstSection);poll.add(L.bind(function(){return this.getRuntimeStatus().then(updateRuntimeStatus);},this),5);vpFw.attachZones(mapEl,runtimeStatus);return mapEl;},this));}});
return view.extend({__init__(){return Promise.resolve(L.probeSystemFeatures()).then(function(){return L.hasSystemFeature('firewall4')?new vpPlusView():L.require('view.firewall.zones');});}});
