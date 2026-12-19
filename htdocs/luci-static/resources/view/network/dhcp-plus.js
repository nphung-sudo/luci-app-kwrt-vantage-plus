'use strict';'require view';'require dom';'require poll';'require rpc';'require uci';'require ui';'require form';'require network';'require validation';'require fs';'require tools.widgets as widgets';const callHostHints=rpc.declare({object:'luci-rpc',method:'getHostHints',expect:{'':{}}});const callDUIDHints=rpc.declare({object:'luci-rpc',method:'getDUIDHints',expect:{'':{}}});const callDHCPLeases=rpc.declare({object:'luci-rpc',method:'getDHCPLeases',expect:{'':{}}});const callUfpList=rpc.declare({object:'fingerprint',method:'fingerprint',expect:{'':{}}});var callNetworkDevices=rpc.declare({object:'luci-rpc',method:'getNetworkDevices',expect:{'':{}}});const listServices=rpc.declare({object:'service',method:'list',expect:{'':{}}});
/* kwrt-vantage-plus: DHCP page helpers (inserted into the stock dhcp.js by build.js):
   Overview tab (one panel per DHCP network), Static Leases toolbar + Status column, Active Leases "Make static" list */
const VP_CSS=".vp-dhcp { margin: 0 0 6px; }\n.vp-muted { color: var(--text-3, #888); font-size: .85em; }\n.vp-mono { font-family: var(--v-mono, monospace); font-size: .9em; }\n.vp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }\n.vp-bar input[type=search] { width: 18em; min-width: 0; }\n.vp-bar select { width: auto; min-width: 0; }\n.vp-chip.vp-sel { border-color: var(--warn, #d29922); color: var(--warn, #d29922); }\n.vp-st { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; font-size: .9em; }\n.vp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }\n.vp-on { background: var(--ok, #3fb950); }\n.vp-off { background: var(--text-3, #888); opacity: .5; }\n.vp-iss { flex-basis: 100%; font-size: .85em; line-height: 1.3; }\n.vp-iss.vp-warn { color: var(--warn, #d29922); }\n.vp-iss.vp-err { color: var(--err, #e5534b); }\n.vp-iss.vp-info { color: var(--text-3, #888); }\ntr.vp-has-issue > td:first-child { box-shadow: inset 3px 0 0 var(--warn, #d29922); }\n.vp-dynwrap { margin-top: 18px; }\n.vp-dyn td.vp-act { width: 1%; white-space: nowrap; text-align: right; }\n.vp-ov { display: flex; flex-direction: column; gap: 14px; }\n.vp-panel { border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 12px; overflow: hidden; }\n.vp-panel-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; padding: 10px 16px; border-bottom: 1px solid var(--line, rgba(127,127,127,.3)); }\n.vp-panel-h strong { font-size: 1.15em; }\n.vp-panel-b { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 4px 24px; padding: 4px 16px 14px; }\n.vp-panel h5 { margin: 12px 0 6px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); }\n.vp-kv { display: flex; gap: 10px; padding: 2px 0; font-size: .92em; }\n.vp-k { flex: 0 0 44%; color: var(--text-3, #888); }\n.vp-v { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.vp-names { font-size: .85em; margin-top: 2px; }\n.vp-list > div { padding: 2px 0; font-size: .92em; }\n.vp-off-row { opacity: .55; }\n.vp-badge { padding: 1px 8px; border-radius: 999px; font-size: .78em; font-weight: 600; }\n.vp-b-ok { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.vp-b-err { color: var(--err, #e5534b); background: color-mix(in srgb, var(--err, #e5534b) 12%, transparent); }\n.vp-meter { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--text-3, #888) 22%, transparent); overflow: hidden; margin: 2px 0 6px; }\n.vp-meter > div { height: 100%; background: var(--accent, #c6e84a); border-radius: inherit; }\n.vp-sum { margin: 0 0 14px; padding: 12px 16px; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 12px; }\n.vp-sum-h { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-bottom: 8px; }\n.vp-sum-h strong { font-size: 1.1em; }\n.vp-grow { flex: 1; }\n.vp-sum-g { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 0 24px; }\n.vp-sum-w { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }\n.vp-sum-n { margin-top: 8px; }\n.vp-sum-n a { font-size: inherit; }\n.vp-v6 { margin-top: 8px; }\n.vp-advbtn { font-size: .85em; }\n.vp-sum table.vp-v6 { width: 100% !important; margin: 8px 0 0 !important; }\n.vp-sum .vp-sum-w a { font-size: inherit; }\n.vp-scroll { max-height: 60vh; overflow: auto; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 10px; margin: 6px 0; }\ndiv.vp-scroll > table.table, .cbi-section div.vp-scroll > table { margin: 0 !important; width: 100% !important; max-width: 100% !important; }\n.vp-scroll thead th, .vp-scroll tr.table-titles > th, .vp-scroll tr.cbi-section-table-titles > th { position: sticky !important; top: 0 !important; z-index: 2; background: var(--s1, #16181b) !important; box-shadow: inset 0 -1px 0 var(--line, rgba(127,127,127,.3)); }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(1) { width: 20%; }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(2) { width: 14%; }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(3) { width: 11%; }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(4) { width: 20%; }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(5) { width: 8%; }\n.vp-scroll table.cbi-section-table > thead > tr > th:nth-child(6) { width: 15%; }\n.vp-scroll table.cbi-section-table td .vp-st { max-width: 100%; }";
function vpIp2n(ip){const p=String(ip||'').split('.');if(p.length!=4)return null;let n=0;for(const x of p){const v=+x;if(!(v>=0&&v<=255)||x==='')return null;n=n*256+v;}return n;}
function vpMask2n(m){if(/^\d+$/.test(String(m)))return m>=32?4294967295:(m<=0?0:(4294967295-(Math.pow(2,32-m)-1)));return vpIp2n(m);}
function vpArp(txt){const o={};String(txt||"").split("\n").slice(1).forEach(function(l){const f=l.trim().split(/\s+/);if(f.length>=4&&f[2]=="0x2"&&f[3]!="00:00:00:00:00:00")o[f[3].toUpperCase()]=f[0];});return o;}
function vpBits(m){let n=vpMask2n(m),b=0;while(n){b+=n&1;n>>>=1;}return b;}
function vpMacs(v){return L.toArray(v).map(function(m){return String(m).toUpperCase();});}
function vpList(v){return Array.isArray(v)?v:String(v||'').split(/\s+/).filter(Boolean);}
const vpSvc=rpc.declare({object:'service',method:'list',params:['name'],expect:{'':{}}});
function vpRunning(r,n){if(!r)return null;const i=r[n]&&r[n].instances;if(!i)return false;return Object.keys(i).some(function(k){return i[k].running;});}
const vpDhcp={
	nets:[],
	init(ss,pools,leaseinfo,arp){
		this.arp=vpArp(arp);
		this.ss=ss;this.leases=Array.isArray(leaseinfo&&leaseinfo.dhcp_leases)?leaseinfo.dhcp_leases:[];
		this.filt={q:'',net:'',tag:'',bad:false};
		this.pools=pools.map(function(p){
			const sec=uci.get('dhcp',p.section_id)||{};const net=vpIp2n(p.network),mask=vpMask2n(p.netmask);
			const start=+(sec.start||100),limit=+(sec.limit||150);
			return {sid:p.section_id,iface:sec.interface||p.section_id,name:String(sec.interface||p.section_id).toUpperCase(),net:net,mask:mask,
				start:start,limit:limit,cidr:p.network+'/'+vpBits(p.netmask),
				lo:net!=null?net+start:null,hi:net!=null?net+start+limit-1:null};
		});
	},
	poolOf(ip){const n=vpIp2n(ip);if(n==null)return null;for(const p of this.pools)if(p.net!=null&&((n&p.mask)>>>0)===p.net)return p;return null;},
	n2ip(n){return [n>>>24,(n>>>16)&255,(n>>>8)&255,n&255].join('.');},
	hasIssue(st){return st.issues.some(function(i){return i.lv!='info';});},
	/* every static lease with what is wrong with it */
	analyse(){
		const hosts=uci.sections('dhcp','host'),byIp={},byMac={},self=this;
		hosts.forEach(function(h){if(h.ip&&h.ip!='ignore')(byIp[h.ip]=byIp[h.ip]||[]).push(h);vpMacs(h.mac).forEach(function(m){(byMac[m]=byMac[m]||[]).push(h);});});
		const leaseByMac={};this.leases.forEach(function(l){if(l.macaddr)leaseByMac[String(l.macaddr).toUpperCase()]=l;});
		const out={};
		hosts.forEach(function(h){
			const macs=vpMacs(h.mac),lease=macs.map(function(m){return leaseByMac[m];}).filter(Boolean)[0]||null;
			const pool=self.poolOf(h.ip),issues=[];
			if(lease&&h.ip&&h.ip!='ignore'&&lease.ipaddr!=h.ip){const lp=self.poolOf(lease.ipaddr);
				issues.push({lv:'warn',t:_('Gets %s instead%s: it joins another network, so this lease does not apply').format(lease.ipaddr,lp?' ('+lp.name+')':'')});}
			if(h.ip&&byIp[h.ip]&&byIp[h.ip].length>1)issues.push({lv:'err',t:_('Same IP as another static lease')});
			macs.forEach(function(m){if(byMac[m]&&byMac[m].length>1&&!issues.some(function(i){return i.mac;}))issues.push({lv:'err',mac:1,t:_('Same MAC as another static lease')});});
			if(h.ip&&h.ip!='ignore'&&!pool)issues.push({lv:'err',t:_('Outside every DHCP network')});
			else if(pool&&vpIp2n(h.ip)>=pool.lo&&vpIp2n(h.ip)<=pool.hi)issues.push({lv:'info',t:_('Inside the dynamic range %s–%s').format(self.n2ip(pool.lo),self.n2ip(pool.hi))});
			if(!macs.length&&!h.duid)issues.push({lv:'warn',t:_('No MAC address')});
			out[h['.name']]={h:h,lease:lease,pool:pool,issues:issues,online:macs.some(function(m){return !!self.arp[m];})};
		});
		this.state=out;
		const staticMacs=this.staticMacs={},staticHost=this.staticHost={};
		hosts.forEach(function(h){const hp=self.poolOf(h.ip);vpMacs(h.mac).forEach(function(m){staticMacs[m]=hp?hp.sid:1;staticHost[m]=h;});});
		this.dyn=this.leases.filter(function(l){return l.macaddr&&!staticMacs[String(l.macaddr).toUpperCase()];});
		return out;
	},
	cell(sid){return E('span',{'class':'vp-st','data-vp-sid':sid});},
	paintCell(el){
		const st=this.state&&this.state[el.getAttribute('data-vp-sid')];
		if(!st){dom.content(el,E('span',{'class':'vp-muted'},_('new')));return;}
		const kids=[E('span',{'class':'vp-dot '+(st.online?'vp-on':'vp-off')}),E('span',{},st.online?_('Online'):_('Offline'))];
		st.issues.forEach(function(i){kids.push(E('div',{'class':'vp-iss vp-'+i.lv},i.t));});
		dom.content(el,kids);
		const tr=el.closest('tr');if(tr)tr.classList.toggle('vp-has-issue',this.hasIssue(st));
	},
	matches(st){
		const f=this.filt,h=st.h;
		if(f.net&&(!st.pool||st.pool.sid!=f.net))return false;
		if(f.tag&&L.toArray(h.tag).indexOf(f.tag)<0)return false;
		if(f.bad&&!this.hasIssue(st))return false;
		if(f.q){const hay=[h.name,h.ip].concat(L.toArray(h.mac),L.toArray(h.tag),st.lease?[st.lease.hostname,st.lease.ipaddr]:[]).join(' ').toLowerCase();
			if(f.q.split(/\s+/).some(function(w){return w&&hay.indexOf(w)<0;}))return false;}
		return true;
	},
	/* the devices seen in one network, by kind */
	seen(p){
		const self=this,dynMac={},r={own:[],dyn:[],foreign:[],other:[]};
		this.dyn.forEach(function(l){dynMac[String(l.macaddr).toUpperCase()]=l;});
		for(const m in this.arp){if(this.poolOf(this.arp[m])!==p)continue;
			const h=this.staticHost[m],ip=this.arp[m];
			if(h&&this.staticMacs[m]===p.sid)r.own.push(h.name||m);
			else if(h)r.foreign.push({name:h.name||m,ip:ip,want:h.ip});
			else if(dynMac[m])r.dyn.push((dynMac[m].hostname&&dynMac[m].hostname!='*')?dynMac[m].hostname:ip);
			else r.other.push(ip);}
		return r;
	},
	ensure(){
		if(this.el)return;
		const self=this;
		this.el={ov:E('div',{'class':'vp-ov'}),count:E('span',{'class':'vp-muted'}),dyn:E('div',{'class':'vp-scroll'}),
			netSel:E('select',{'class':'cbi-input-select','change':function(ev){self.filt.net=ev.target.value;self.paint();}}),
			bad:E('button',{'class':'btn cbi-button vp-chip','click':function(){self.filt.bad=!self.filt.bad;self.paint();}})};
		this.el.dynWrap=E('div',{'class':'vp-dynwrap'},[E('h4',{},_('Connected without a static lease')),this.el.dyn]);
	},
	kv(k,v){return E('div',{'class':'vp-kv'},[E('span',{'class':'vp-k'},k),E('span',{'class':'vp-v'},v)]);},
	opts(sec){const o={};L.toArray(sec.dhcp_option).forEach(function(x){const m=String(x).match(/^(?:option:)?(\d+|router|dns-server),(.*)$/);if(m)o[{router:'3','dns-server':'6'}[m[1]]||m[1]]=m[2].split(',').join(', ');});return o;},
	zoneOf(iface){return uci.sections('firewall','zone').filter(function(z){return vpList(z.network).indexOf(iface)>=0;})[0]||null;},
	panel(p){
		const self=this,sec=uci.get('dhcp',p.sid)||{},net=this.nets.filter(function(n){return n.getName()==p.iface;})[0];
		const dev=net?(net.getL3Device()||net.getDevice()):null,up=net?net.isUp():false,addr=net?(net.getIPAddrs()[0]||'').split('/')[0]:'';
		const o=this.opts(sec),s=this.seen(p);
		const dynUsed=this.dyn.filter(function(l){return self.poolOf(l.ipaddr)===p;}).length;
		let stat=0,inRange=0,bad=0;for(const k in this.state){const st=this.state[k];if(st.pool!==p)continue;stat++;
			const n=vpIp2n(st.h.ip);if(n>=p.lo&&n<=p.hi)inRange++;if(this.hasIssue(st))bad++;}
		const pct=p.limit?Math.min(100,Math.round(dynUsed*100/p.limit)):0;
		/* Wi-Fi on this network */
		const wifi=uci.sections('wireless','wifi-iface').filter(function(w){return vpList(w.network).indexOf(p.iface)>=0;}).map(function(w){
			const rd=uci.get('wireless',w.device)||{},band={'2g':'2.4 GHz','5g':'5 GHz','6g':'6 GHz','60g':'60 GHz'}[rd.band]||rd.band||'';
			const off=w.disabled=='1'||rd.disabled=='1';
			return E('div',{'class':off?'vp-off-row':''},[E('b',{},w.ssid||_('(no SSID)')),E('span',{'class':'vp-muted'},' · '+[band,w.device,w.mode=='ap'?null:w.mode].filter(Boolean).join(' · ')+(off?' · '+_('disabled'):''))]);
		});
		/* firewall zone */
		const z=this.zoneOf(p.iface);let fw;
		if(z){const to=uci.sections('firewall','forwarding').filter(function(f){return f.src==z.name&&f.enabled!='0';}).map(function(f){return f.dest;});
			const from=uci.sections('firewall','forwarding').filter(function(f){return f.dest==z.name&&f.enabled!='0';}).map(function(f){return f.src;});
			const rules=uci.sections('firewall','rule').filter(function(r){return r.src==z.name&&!r.dest&&r.enabled!='0'&&r.target!='REJECT'&&r.target!='DROP';}).length;
			fw=[E('div',{},[E('b',{},z.name),E('span',{'class':'vp-muted'},' · '+_('to router: %s').format(z.input||'-')+' · '+_('forward: %s').format(z.forward||'-'))]),
				E('div',{'class':'vp-muted'},_('Can reach: %s').format(to.length?to.join(', '):_('nothing'))),
				E('div',{'class':'vp-muted'},_('Reachable from: %s').format(from.length?from.join(', '):_('nothing'))),
				(z.input!='ACCEPT')?E('div',{'class':'vp-muted'},_('%d rules open router services to this zone').format(rules)):''];}
		else fw=E('span',{'class':'vp-iss vp-warn'},_('Not in any firewall zone'));
		const names=function(a,max){return a.length?a.slice(0,max).join(', ')+(a.length>max?' '+_('+%d more').format(a.length-max):''):'';};
		return E('section',{'class':'vp-panel'},[
			E('header',{'class':'vp-panel-h'},[E('strong',{},p.name),E('span',{'class':'vp-muted vp-mono'},p.cidr),
				E('span',{'class':'vp-badge '+(up?'vp-b-ok':'vp-b-err')},up?_('Up'):_('Down')),
				up&&net.getUptime()?E('span',{'class':'vp-muted'},_('for %s').format('%t'.format(net.getUptime()))):'']),
			E('div',{'class':'vp-panel-b'},[
				E('div',{'class':'vp-col'},[
					E('h5',{},_('Interface')),
					this.kv(_('Name'),p.iface+(net?' ('+net.getI18n()+')':'')),
					this.kv(_('Device'),E('span',{'class':'vp-mono'},dev?dev.getName():'-')),
					this.kv(_('Router address'),E('span',{'class':'vp-mono'},addr||'-')),
					E('h5',{},_('DHCP')),
					this.kv(_('Mode'),sec.dhcpv4=='disabled'||sec.ignore=='1'?_('off'):_('server')+(sec.force=='1'?' · '+_('forced'):'')),
					this.kv(_('Dynamic range'),E('span',{'class':'vp-mono'},'%s–%s'.format(this.n2ip(p.lo),this.n2ip(p.hi)))),
					this.kv(_('Lease time'),sec.leasetime||'12h'),
					this.kv(_('Gateway sent'),E('span',{'class':'vp-mono'},o['3']||addr||'-')),
					this.kv(_('DNS sent'),E('span',{'class':'vp-mono'},o['6']||addr||'-')),
					this.kv(_('IPv6'),_('RA %s · DHCPv6 %s').format(sec.ra||_('off'),sec.dhcpv6||_('off')))
				]),
				E('div',{'class':'vp-col'},[
					E('h5',{},_('Address use')),
					E('div',{'class':'vp-meter'},E('div',{'style':'width:'+pct+'%'})),
					E('div',{'class':'vp-muted'},_('%d of %d dynamic addresses in use · %d free').format(dynUsed,p.limit,p.limit-dynUsed)),
					this.kv(_('Static leases'),_('%d (%d inside the dynamic range)').format(stat,inRange)),
					E('h5',{},_('Online now: %d').format(s.own.length+s.dyn.length+s.foreign.length+s.other.length)),
					this.kv(_('With static lease'),String(s.own.length)),
					this.kv(_('Dynamic'),[String(s.dyn.length),s.dyn.length?E('div',{'class':'vp-muted vp-names'},names(s.dyn,6)):'']),
					s.foreign.length?this.kv(_('Static lease of another network'),[String(s.foreign.length),E('div',{'class':'vp-names'},s.foreign.map(function(f){return E('div',{'class':'vp-iss vp-warn'},_('%s: here as %s, lease is %s').format(f.name,f.ip,f.want));}))]):'',
					s.other.length?this.kv(_('No lease (fixed IP on the device)'),[String(s.other.length),E('div',{'class':'vp-muted vp-names vp-mono'},names(s.other,6))]):''
				]),
				E('div',{'class':'vp-col'},[
					E('h5',{},_('Wi-Fi on this network')),
					wifi.length?E('div',{'class':'vp-list'},wifi):E('div',{'class':'vp-muted'},_('none on this router (cable, or an access point)')),
					E('h5',{},_('Firewall zone')),E('div',{'class':'vp-list'},fw),
					E('h5',{},_('Static leases')),
					E('button',{'class':'btn cbi-button'+(bad?' vp-chip vp-sel':''),'click':function(){self.goStatic(p.sid,!!bad);}},bad?_('%d problems: show').format(bad):_('No problems: show leases'))
				])
			])
		]);
	},
	goStatic(net,bad){
		this.filt.net=net;this.filt.bad=bad;this.paint();
		const a=document.querySelector('.cbi-tabmenu > li[data-tab="__leases__"] > a');if(a)a.click();
	},
	paint(){
		if(!this.el||!this.pools)return;
		this.analyse();const self=this,grid=this.root&&document.body.contains(this.root)?this.grid():null;
		if(grid){let shown=0,total=0;this.wrap(grid);
			grid.querySelectorAll('.vp-st[data-vp-sid]').forEach(function(el){self.paintCell(el);});
			grid.querySelectorAll('tr.cbi-section-table-row[data-sid]').forEach(function(tr){const st=self.state[tr.getAttribute('data-sid')];total++;
				const ok=!st||self.matches(st);tr.style.display=ok?'':'none';if(ok)shown++;});
			dom.content(this.el.count,shown==total?_('%d static leases').format(total):_('%d of %d shown').format(shown,total));}
		dom.content(this.el.ov,this.pools.map(function(p){return self.panel(p);}));
		this.el.netSel.value=this.filt.net;
		const bad=Object.keys(this.state).filter(function(k){return self.hasIssue(self.state[k]);}).length;
		this.el.bad.classList.toggle('vp-sel',this.filt.bad);this.el.bad.disabled=!bad&&!this.filt.bad;
		dom.content(this.el.bad,bad?_('Problems (%d)').format(bad):_('No problems'));
		/* devices without a static lease */
		dom.content(this.el.dyn,this.dyn.length?E('table',{'class':'table vp-dyn'},[
			E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Hostname')),E('th',{'class':'th'},_('IPv4 address')),E('th',{'class':'th'},_('MAC address')),E('th',{'class':'th'},_('Network')),E('th',{'class':'th'},_('Remaining time')),E('th',{'class':'th'})])
		].concat(this.dyn.map(function(l){const p=self.poolOf(l.ipaddr);
			return E('tr',{'class':'tr'},[E('td',{'class':'td'},l.hostname&&l.hostname!='*'?l.hostname:E('em',{'class':'vp-muted'},_('no name'))),
				E('td',{'class':'td vp-mono'},l.ipaddr),E('td',{'class':'td vp-mono'},l.macaddr),E('td',{'class':'td'},p?p.name:'-'),
				E('td',{'class':'td'},l.expires===false?_('unlimited'):l.expires>0?'%t'.format(l.expires):_('expired')),
				E('td',{'class':'td vp-act'},E('button',{'class':'btn cbi-button cbi-button-add','click':ui.createHandlerFn(self,'makeStatic',l)},_('Make static')))]);
		}))):E('em',{'class':'vp-muted'},_('Every connected device has a static lease.')));
	},
	/* long tables scroll inside a box with the header row kept in view */
	wrap(tbl){if(!tbl||!tbl.parentNode||tbl.parentNode.classList.contains('vp-scroll'))return;const w=E('div',{'class':'vp-scroll'});tbl.parentNode.insertBefore(w,tbl);w.appendChild(tbl);},
	grid(){const sec=this.root.closest('.cbi-section')||document;return sec.querySelector('table.cbi-section-table');},
	makeStatic(l){
		const ss=this.ss,sid=ss.map.data.add('dhcp','host');
		const name=String(l.hostname||'').replace(/[^A-Za-z0-9_.-]/g,'').replace(/^[-.]+|[-.]+$/g,'');
		if(name&&name!='*')ss.map.data.set('dhcp',sid,'name',name);
		ss.map.data.set('dhcp',sid,'mac',[String(l.macaddr).toUpperCase()]);
		ss.map.data.set('dhcp',sid,'ip',l.ipaddr);
		ss.addedSection=sid;
		return ss.renderMoreOptionsModal(sid);
	},
	renderOv(){this.ensure();return E('div',{'class':'vp-dhcp'},[E('style',{},VP_CSS),this.el.ov]);},
	render(){
		this.ensure();
		const self=this,tags={};
		uci.sections('dhcp','host').forEach(function(h){L.toArray(h.tag).forEach(function(t){tags[t]=(tags[t]||0)+1;});});
		const tagSel=E('select',{'class':'cbi-input-select','change':function(ev){self.filt.tag=ev.target.value;self.paint();}},
			[E('option',{'value':''},_('All tags'))].concat(Object.keys(tags).sort().map(function(t){return E('option',{'value':t},'%s (%d)'.format(t,tags[t]));})));
		dom.content(this.el.netSel,[E('option',{'value':''},_('All networks'))].concat((this.pools||[]).map(function(p){return E('option',{'value':p.sid},p.name+' '+p.cidr);})));
		this.root=E('div',{'class':'vp-dhcp'},[
			E('div',{'class':'vp-bar'},[
				E('input',{'type':'search','class':'cbi-input-text','placeholder':_('Search name, IP, MAC, tag…'),'input':function(ev){self.filt.q=ev.target.value.trim().toLowerCase();self.paint();}}),
				this.el.netSel,tagSel,this.el.bad,this.el.count])]);
		return this.root;
	},
	/* after the map is in the page: keep the cells and filter in step with grid re-renders */
	attach(mapEl){
		const self=this;let t=null;
		new MutationObserver(function(muts){if(self.painting)return;
			if(!muts.some(function(m){return Array.prototype.some.call(m.addedNodes,function(n){return n.nodeType==1&&(n.matches('tr,table,.vp-st')||n.querySelector&&n.querySelector('.vp-st'));});}))return;
			clearTimeout(t);t=setTimeout(function(){self.repaint();},50);
		}).observe(mapEl,{childList:true,subtree:true});
		this.wrap(mapEl.querySelector('#lease_status_table'));this.wrap(mapEl.querySelector('#lease6_status_table'));
		this.decorate(mapEl);
		this.repaint();
	},
	repaint(){const s=this;this.painting=true;try{this.paint();this.paintTabs();}finally{setTimeout(function(){s.painting=false;},0);}},
	/* dnsmasq and odhcpd tabs: a summary box on top, rarely used parts behind "Show advanced" */
	svc:null,adv:{dnsmasq:false,odhcpd:false},
	loadSvc(){const self=this;return Promise.all([vpSvc('dnsmasq'),vpSvc('odhcpd'),vpSvc('adguardhome')].map(function(p){return p.catch(function(){return null;});})).then(function(r){
		self.svc={dnsmasq:vpRunning(r[0],'dnsmasq'),odhcpd:vpRunning(r[1],'odhcpd'),adguard:vpRunning(r[2],'adguardhome')};self.repaint();});},
	decorate(mapEl){
		const self=this;this.mapEl=mapEl;
		const dn=mapEl.querySelector('#cbi-dhcp-dnsmasq'),od=mapEl.querySelector('#cbi-dhcp-odhcpd');
		this.el.dnBox=E('div',{'class':'vp-sum'});this.el.odBox=E('div',{'class':'vp-sum'});
		if(dn)dn.insertBefore(this.el.dnBox,dn.firstChild);
		if(od)od.insertBefore(this.el.odBox,od.firstChild);
		/* switching DHCPv4 to odhcpd changes who hands out every IPv4 address: ask first */
		const md=od&&od.querySelector('#cbi-dhcp-odhcpd-maindhcp input[type=checkbox]');
		if(md)md.addEventListener('change',function(){if(!md.checked)return;
			ui.showModal(_('Hand out IPv4 with odhcpd?'),[
				E('p',{},_('dnsmasq stops serving DHCPv4. odhcpd then hands out every IPv4 address, but only on networks where DHCPv4 is switched on in odhcpd mode.')),
				E('p',{},_('dnsmasq tags, PXE/TFTP, relay and DHCP options set for dnsmasq no longer apply. Static leases keep working.')),
				E('div',{'class':'right'},[
					E('button',{'class':'btn cbi-button','click':function(){md.checked=false;md.dispatchEvent(new Event('change',{bubbles:true}));ui.hideModal();}},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-negative','click':ui.hideModal},_('Use odhcpd'))])]);});
		this.loadSvc();
	},
	advToggle(which){const self=this;return E('button',{'class':'btn cbi-button vp-advbtn','click':function(){self.adv[which]=!self.adv[which];self.repaint();}},
		this.adv[which]?_('Hide advanced'):_('Show advanced'));},
	state3(v,on,off){return v==null?E('span',{'class':'vp-muted'},_('unknown')):E('span',{'class':'vp-badge '+(v?'vp-b-ok':'vp-b-err')},v?on:off);},
	/* hide or show tab buttons and rows; a tab that holds configuration always stays visible */
	showTab(sec,tab,show){const li=sec.querySelector('.cbi-tabmenu > li[data-tab="'+tab+'"]');if(!li)return;
		li.style.display=show?'':'none';
		if(!show&&li.classList.contains('cbi-tab')){const g=sec.querySelector('.cbi-tabmenu > li[data-tab="general"] > a');if(g)g.click();}},
	paintTabs(){
		if(!this.mapEl||!this.el||!this.el.dnBox)return;
		const self=this,svc=this.svc||{},dn=this.mapEl.querySelector('#cbi-dhcp-dnsmasq'),od=this.mapEl.querySelector('#cbi-dhcp-odhcpd');
		const inst=uci.sections('dhcp','dnsmasq'),d0=inst[0]||{},port=d0.port==null||d0.port===''?53:+d0.port;
		const served=(this.pools||[]).filter(function(p){const s=uci.get('dhcp',p.sid)||{};return s.ignore!='1'&&s.dhcpv4!='disabled';});
		const sumLimit=served.reduce(function(a,p){return a+p.limit;},0),max=d0.dhcpleasemax?+d0.dhcpleasemax:null;
		const odv4=uci.get('dhcp','odhcpd','maindhcp')=='1';
		/* dnsmasq */
		if(dn){
			const warn=[];
			if(svc.adguard&&port==53)warn.push({lv:'err',t:_('dnsmasq and AdGuard Home both want DNS port 53: one of them will fail to start.')});
			if(max!=null&&max<sumLimit)warn.push({lv:'warn',t:_('Max. DHCP leases (%d) is lower than the dynamic ranges together (%d): late devices get no address.').format(max,sumLimit)});
			if(d0.authoritative!='1')warn.push({lv:'info',t:_('Not authoritative: devices that remember an address from another router wait for a timeout before they get a new one.')});
			if(inst.length>1)warn.push({lv:'info',t:_('%d dnsmasq instances are configured.').format(inst.length)});
			if(odv4)warn.push({lv:'info',t:_('DHCPv4 is handed out by odhcpd (odhcpd tab), so the DHCP part of dnsmasq is not used.')});
			const up=L.toArray(d0.server);
			dom.content(this.el.dnBox,[
				E('div',{'class':'vp-sum-h'},[E('strong',{},'dnsmasq'),this.state3(svc.dnsmasq,_('Running'),_('Stopped')),E('span',{'class':'vp-muted'},_('IPv4 addresses (DHCP) and local names (DNS)')),E('span',{'class':'vp-grow'}),this.advToggle('dnsmasq')]),
				E('div',{'class':'vp-sum-g'},[
					this.kv(_('Hands out IPv4 on'),odv4?_('nothing (odhcpd does it)'):served.length?served.map(function(p){return p.name+' '+self.n2ip(p.lo)+'–'+self.n2ip(p.hi);}).join(', '):_('no network')),
					this.kv(_('DNS'),port==0?_('off'):[_('port %d').format(port),port!=53&&svc.adguard?E('span',{'class':'vp-muted'},' · '+_('port 53 is AdGuard Home')):'']),
					this.kv(_('Upstream DNS'),up.length?up.join(', '):(d0.noresolv=='1'?_('none'):_('from the WAN connection'))),
					this.kv(_('Local domain'),d0.domain?'.'+d0.domain:_('none')),
					this.kv(_('Active leases'),_('%d of max. %s').format(this.leases.length,max!=null?max:_('1000 (default)')))
				]),
				warn.length?E('div',{'class':'vp-sum-w'},warn.map(function(w){return E('div',{'class':'vp-iss vp-'+w.lv},w.t);})):''
			]);
			const relay=uci.sections('dhcp','relay').length>0,
				tags=['tag','match','vendorclass','userclass','mac','subscrid','circuitid','remoteid'].some(function(t){return uci.sections('dhcp',t).length>0;}),
				pxe=uci.sections('dhcp','boot').length>0||inst.some(function(i){return i.enable_tftp=='1'||i.dhcp_boot;});
			const a=this.adv.dnsmasq;
			this.showTab(dn,'relay',a||relay);this.showTab(dn,'tagsparent',a||tags);this.showTab(dn,'pxe_tftp',a||pxe);
			dn.querySelectorAll(':scope > .cbi-section-create').forEach(function(e){e.style.display=a||inst.length>1?'':'none';});
		}
		/* odhcpd */
		if(od){
			const nets=uci.sections('dhcp','dhcp').filter(function(s){return s.ignore!='1'&&s.interface;});
			const v=function(x){return x&&x!='disabled'?E('span',{'class':'vp-badge vp-b-ok'},x):E('span',{'class':'vp-muted'},_('off'));};
			const anyOn=nets.some(function(s){return (s.ra&&s.ra!='disabled')||(s.dhcpv6&&s.dhcpv6!='disabled');});
			dom.content(this.el.odBox,[
				E('div',{'class':'vp-sum-h'},[E('strong',{},'odhcpd'),this.state3(svc.odhcpd,_('Running'),_('Stopped')),E('span',{'class':'vp-muted'},_('IPv6 for the local networks (router advertisements, DHCPv6)')),E('span',{'class':'vp-grow'}),this.advToggle('odhcpd')]),
				E('div',{'class':'vp-sum-g'},[this.kv(_('IPv4 handed out by'),odv4?'odhcpd':'dnsmasq')]),
				svc.odhcpd===false?E('div',{'class':'vp-sum-w'},E('div',{'class':odv4||anyOn?'vp-iss vp-err':'vp-iss vp-info'},[odv4||anyOn?_('odhcpd is not running, so the settings below do nothing. Start it and enable it at boot in '):_('odhcpd is not running. That is fine while IPv6 is off; to use IPv6 later, start it in '),E('a',{'href':L.url('admin/system/startup')},_('System → Startup')),'.'])):'',
				E('table',{'class':'table vp-v6'},[E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Network')),E('th',{'class':'th'},_('Router advertisement')),E('th',{'class':'th'},_('DHCPv6')),E('th',{'class':'th'},_('NDP proxy'))])].concat(
					nets.map(function(s){return E('tr',{'class':'tr'},[E('td',{'class':'td'},String(s.interface).toUpperCase()),E('td',{'class':'td'},v(s.ra)),E('td',{'class':'td'},v(s.dhcpv6)),E('td',{'class':'td'},v(s.ndp))]);}))),
				E('div',{'class':'vp-muted vp-sum-n'},[anyOn?'':_('No network hands out IPv6 addresses. ')+' ',_('Switch it on per network in '),E('a',{'href':L.url('admin/network/network')},_('Interfaces')),_(' → Edit → DHCP Server → IPv6 Settings.')])
			]);
			const a=this.adv.odhcpd;
			['leasefile','leasetrigger','hostsdir','piodir'].forEach(function(n){const r=od.querySelector('#cbi-dhcp-odhcpd-'+n);if(r)r.style.display=a?'':'none';});
			this.showTab(od,'pxe6',a||uci.sections('dhcp','boot6').length>0);
		}
	},

	update(leases){
		const self=this;this.leases=leases;
		Promise.all([L.resolveDefault(fs.read('/proc/net/arp'),null),network.getNetworks().catch(function(){return null;})]).then(function(r){
			if(r[0]!=null)self.arp=vpArp(r[0]);if(r[1])self.nets=r[1];self.repaint();});
		this.loadSvc();
	}
};
const VPDhcpOv=form.DummyValue.extend({render(){return Promise.resolve(vpDhcp.renderOv());}});
const VPDhcpTop=form.DummyValue.extend({render(){return Promise.resolve(vpDhcp.render());}});
const VPDhcpDyn=form.DummyValue.extend({render(){vpDhcp.ensure();return Promise.resolve(vpDhcp.el.dynWrap);}});
const CBILeaseStatus=form.DummyValue.extend({renderWidget(section_id,option_id,cfgvalue){return E([E('h4',_('Active DHCPv4 Leases')),E('table',{'id':'lease_status_table','class':'table'},[E('tr',{'class':'tr table-titles'},[L.hasSystemFeature('odhcpd','dhcpv4')?E('th',{'class':'th'},_('Interface')):E([]),E('th',{'class':'th'},_('Hostname')),E('th',{'class':'th'},_('IPv4 address')),E('th',{'class':'th'},_('MAC address')),E('th',{'class':'th'},_('DUID')),E('th',{'class':'th'},_('IAID')),E('th',{'class':'th'},_('Remaining time'))]),E('tr',{'class':'tr placeholder'},[E('td',{'class':'td'},E('em',_('Collecting data...')))])])]);}});const CBILease6Status=form.DummyValue.extend({renderWidget(section_id,option_id,cfgvalue){return E([E('h4',_('Active DHCPv6 Leases')),E('table',{'id':'lease6_status_table','class':'table'},[E('tr',{'class':'tr table-titles'},[L.hasSystemFeature('odhcpd','dhcpv6')?E('th',{'class':'th'},_('Interface')):E([]),E('th',{'class':'th'},_('Hostname')),E('th',{'class':'th'},_('IPv6 addresses')),E('th',{'class':'th'},_('DUID')),E('th',{'class':'th'},_('IAID')),E('th',{'class':'th'},_('Remaining time'))]),E('tr',{'class':'tr placeholder'},[E('td',{'class':'td'},E('em',_('Collecting data...')))])])]);}});function calculateNetwork(addr,mask){addr=validation.parseIPv4(String(addr));if(!isNaN(mask))
mask=validation.parseIPv4(network.prefixToMask(+mask));else
mask=validation.parseIPv4(String(mask));if(addr==null||mask==null)
return null;return[[addr[0]&(mask[0]>>>0&255),addr[1]&(mask[1]>>>0&255),addr[2]&(mask[2]>>>0&255),addr[3]&(mask[3]>>>0&255)].join('.'),mask.join('.')];}
function generateDnsmasqInstanceEntry(d){const idx=d['.index'],name=d['.name'],anon=d['.anonymous'];const label=anon?`dnsmasq[${idx}]`:name;const parts=[`${idx} (${_('Name')}: ${label}`];if(d.domain)parts.push(`${_('Domain')}: ${d.domain}`);if(d.local)parts.push(`${_('Local')}: ${d.local}`);return[name,parts.join(', ')+')'];}
function getDHCPPools(){return uci.load('dhcp').then(function(){const tasks=[],pools=[];for(const section of uci.sections('dhcp','dhcp')){if(section.ignore=='1'||!section.interface)
continue;tasks.push(network.getNetwork(section.interface).then(L.bind(function(section_id,net){const cidr=net?(net.getIPAddrs()[0]||'').split('/'):null;if(cidr&&cidr.length==2){const net_mask=calculateNetwork(cidr[0],cidr[1]);pools.push({section_id:section_id,network:net_mask[0],netmask:net_mask[1]});}},null,section['.name'])));}
return Promise.all(tasks).then(function(){return pools;});});}
function validateHostname(sid,s){if(!s)return true;if(s.length>256)
return _('Expecting: %s').format(_('valid hostname'));const labels=s.replace(/^\*?\.?|\.$/g,'').split(/\./);for(const label of labels){if(!label.match(/^[a-z0-9_](?:[a-z0-9-]{0,61}[a-z0-9])?$/i))
return _('Expecting: %s').format(_('valid hostname'));}
return true;}
function validateDUIDIAID(sid,s){if(!s)return true;const parts=s.split('%');if(parts.length>2)
return _('Expecting: %s').format(_('maximum one "%"'));if(parts[0].length<20||parts[0].length>260||!parts[0].match(/^([a-f0-9]{2})+$/i))
return _('Expecting: %s').format(_('DUID with an even number (20 to 260) of hexadecimal characters'));if(parts.length==2&&(parts[1].length<1||parts[1].length>8||!parts[1].match(/^[a-f0-9]+$/i)))
return _('Expecting: %s').format(_('IAID of 1 to 8 hexadecimal characters'));return true;};function expandAndFormatMAC(macs){const result=[];macs.forEach(mac=>{if(isValidMAC(mac)){const expandedMac=mac.split(':').map(part=>{return(part.length===1&&part!=='*')?'0'+part:part;}).join(':').toUpperCase();result.push(expandedMac);}});return result.length?result:null;}
function isValidMAC(sid,s){if(!s)return true;for(const mac of L.toArray(s))
if(!mac.match(/^(([0-9a-f]{2}|\*):){5}([0-9a-f]{2}|\*)$/i))
return _('Expecting a valid MAC address, optionally including wildcards')+_('; invalid MAC: ')+mac;return true;}
const reservedTags={'known':_('known'),'!known':_('!known (not known)'),'known-othernet':_('known-othernet (on different subnet)'),};function validateTags(section_id,value){if(Object.keys(reservedTags).some(tag=>{return value==tag;}))
return _('Reserved tag');return true;};return view.extend({load(){return Promise.all([callHostHints(),callDUIDHints(),getDHCPPools(),network.getNetworks(),L.hasSystemFeature('ufpd')?callUfpList():null,callNetworkDevices(),listServices(),callDHCPLeases().catch(function(){return{};}),L.resolveDefault(fs.read('/proc/net/arp'),''),L.resolveDefault(uci.load(['wireless','firewall']),null),]);},render([hosts,duids,pools,networks,macdata,devices,services,leaseinfo,arp]){let m;devices=Object.keys(devices);services=Object.keys(services);m=new form.Map('dhcp',_('DHCP'));m.tabbed=true;vpDhcp.nets=networks;let vo=m.section(form.TypedSection,'__overview__',_('Overview'));vo.hidetitle=true;vo.anonymous=true;vo.cfgsections=function(){return['__overview__']};vo.option(VPDhcpOv,'__vp_ov__');this.add_leases_cfg(m,hosts,duids,pools,macdata,leaseinfo,arp);if(L.hasSystemFeature('dnsmasq'))
this.add_dnsmasq_cfg(m,networks,devices,services);if(L.hasSystemFeature('odhcpd'))
this.add_odhcpd_cfg(m);return m.render().then(function(mapEl){poll.add(function(){return callDHCPLeases().then(function(leaseinfo){const leases=Array.isArray(leaseinfo.dhcp_leases)?leaseinfo.dhcp_leases:[];const leases6=Array.isArray(leaseinfo.dhcp6_leases)?leaseinfo.dhcp6_leases:[];vpDhcp.update(leases);cbi_update_table('#lease_status_table',leases.map(function(lease){let exp;let vendor;if(lease.expires===false)
exp=E('em',_('unlimited'));else if(lease.expires<=0)
exp=E('em',_('expired'));else
exp='%t'.format(lease.expires);for(let mac in macdata){if(mac.toUpperCase()===lease.macaddr){vendor=macdata[mac].vendor?` (${macdata[mac].vendor})`:null;}}
const hint=lease.macaddr?hosts[lease.macaddr]:null;const name=hint?hint.name:null;let host=null;if(name&&lease.hostname&&lease.hostname!=name)
host='%s (%s)'.format(lease.hostname,name);else if(lease.hostname)
host=lease.hostname;const columns=[host||'-',lease.ipaddr,vendor?lease.macaddr+vendor:lease.macaddr,lease.duid||'-',lease.iaid||'-',exp];if(L.hasSystemFeature('odhcpd','dhcpv4'))
columns.unshift(lease.interface||'-');return columns;}),E('em',_('There are no active leases')));cbi_update_table('#lease6_status_table',leases6.map(function(lease){let exp;if(lease.expires===false)
exp=E('em',_('unlimited'));else if(lease.expires<=0)
exp=E('em',_('expired'));else
exp='%t'.format(lease.expires);const hint=lease.macaddr?hosts[lease.macaddr]:null;const name=hint?(hint.name||L.toArray(hint.ipaddrs||hint.ipv4)[0]||L.toArray(hint.ip6addrs||hint.ipv6)[0]):null;let host=null;if(name&&lease.hostname&&lease.hostname!=name&&lease.ip6addr!=name)
host='%s (%s)'.format(lease.hostname,name);else if(lease.hostname)
host=lease.hostname;else if(name)
host=name;const columns=[host||'-',lease.ip6addrs?lease.ip6addrs.join('<br />'):lease.ip6addr,lease.duid,lease.iaid,exp];if(L.hasSystemFeature('odhcpd','dhcpv6'))
columns.unshift(lease.interface||'-');return columns;}),E('em',_('There are no active leases')));});});vpDhcp.attach(mapEl);return mapEl;});},add_dnsmasq_cfg(m,networks,devices,services){let s,o,ss,so,tagstab;s=m.section(form.TypedSection,'dnsmasq',_('dnsmasq'));s.hidetitle=true;s.anonymous=false;s.addremove=true;s.addbtntitle=_('Add server instance','Dnsmasq instance');s.renderContents=function(){const renderTask=form.TypedSection.prototype.renderContents.apply(this,arguments);const sections=this.cfgsections();return Promise.resolve(renderTask).then(function(nodes){if(sections.length==1){nodes.querySelector('#cbi-dhcp-dnsmasq > h3').remove();nodes.querySelector('#cbi-dhcp-dnsmasq > .cbi-section-remove').remove();}
else if(sections.length>1){nodes.querySelectorAll('#cbi-dhcp-dnsmasq > .cbi-section-remove').forEach(function(div,i){const section=uci.get('dhcp',sections[i]);const hline=div.nextElementSibling;const btn=div.firstElementChild;if(!section||section['.anonymous']){hline.innerText=i?_('Unnamed instance #%d','Dnsmasq instance').format(i+1):_('Default instance','Dnsmasq instance');btn.innerText=i?_('Remove instance #%d','Dnsmasq instance').format(i+1):_('Remove default instance','Dnsmasq instance');}
else{hline.innerText=_('Instance "%q"','Dnsmasq instance').format(section['.name']);btn.innerText=_('Remove instance "%q"','Dnsmasq instance').format(section['.name']);}});}
nodes.querySelector('#cbi-dhcp-dnsmasq > .cbi-section-create input').placeholder=_('New instance name…','Dnsmasq instance');return nodes;});};s.tab('general',_('General'));s.tab('devices',_('Devices &amp; Ports'));s.tab('logging',_('Log'));s.tab('files',_('Files'));s.tab('relay',_('Relay'));s.tab('tagsparent',_('Tags'));s.taboption('general',form.Flag,'authoritative',_('Authoritative'),_('This is the only DHCP server in the local network.'));s.taboption('general',form.Value,'domain',_('Local domain'),_('Local domain suffix appended to DHCP names and hosts file entries.'));o=s.taboption('general',form.Flag,'sequential_ip',_('Allocate IPs sequentially'),_('Allocate IP addresses sequentially, starting from the lowest available address.'));o.optional=true;o=s.taboption('general',form.Value,'dhcpleasemax',_('Max. DHCP leases'),_('Maximum allowed number of active DHCP leases.'));o.optional=true;o.datatype='uinteger';o.placeholder=1000;o=s.taboption('general',form.Flag,'address_as_local',_('Resolve addresses locally'),_('Never send queries for FQDNs in the Address option to an upstream resolver.'));o.optional=true;o=s.taboption('devices',form.Flag,'nonwildcard',_('Non-wildcard'),_('Bind only to configured interface addresses, instead of the wildcard address.'));o.default=o.enabled;o.optional=false;o.rmempty=true;o=s.taboption('devices',widgets.NetworkSelect,'interface',_('Listen interfaces'),_('Listen only on the specified interfaces, and loopback if not excluded explicitly.'));o.multiple=true;o.nocreate=true;o=s.taboption('devices',widgets.IPSelect,'listen_address',_('Listen addresses'),_('Listen only on the specified addresses.'));o.multiple=true;o=s.taboption('devices',widgets.NetworkSelect,'notinterface',_('Exclude interfaces'),_('Do not listen on the specified interfaces.'));o.loopback=true;o.multiple=true;o.nocreate=true;o=s.taboption('logging',form.Flag,'logdhcp',_('Extra DHCP logging'),_('Log all options sent to DHCP clients and the tags used to determine them.'));o.optional=true;o=s.taboption('logging',form.Value,'logfacility',_('Log facility'),_('Set log class/facility for syslog entries.'));o.optional=true;o.value('KERN');o.value('USER');o.value('MAIL');o.value('DAEMON');o.value('AUTH');o.value('LPR');o.value('NEWS');o.value('UUCP');o.value('CRON');o.value('LOCAL0');o.value('LOCAL1');o.value('LOCAL2');o.value('LOCAL3');o.value('LOCAL4');o.value('LOCAL5');o.value('LOCAL6');o.value('LOCAL7');o.value('-',_('stderr'));o=s.taboption('logging',form.Flag,'quietdhcp',_('Suppress logging'),_('Suppress logging of the routine operation for the DHCP protocol.'));o.optional=true;o.depends('logdhcp','0');s.taboption('files',form.Flag,'readethers',_('Use %s').format('<code>/etc/ethers</code>'),_('Read %s to configure the DHCP server.').format('<code>/etc/ethers</code>'));s.taboption('files',form.Value,'leasefile',_('Lease file'),_('File to store DHCP lease information.'));o=s.taboption('relay',form.SectionValue,'__relays__',form.TableSection,'relay',null,_('Relay DHCP requests elsewhere. OK: v4↔v4, v6↔v6. Not OK: v4↔v6, v6↔v4.')
+'<br />'+_('Note: you may also need a DHCP Proxy (currently unavailable) when specifying a non-standard Relay To port(<code>addr#port</code>).')
+'<br />'+_('You may add multiple unique Relay To on the same Listen addr.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;ss.nodescriptions=true;so=ss.option(widgets.IPSelect,'local_addr',_('Relay from'));so.rmempty=false;so.multiple=false;so=ss.option(form.Value,'server_addr',_('Relay to address'));so.rmempty=false;so.optional=false;so.placeholder='192.168.10.1#535';so.validate=function(section,value){const m=this.section.formvalue(section,'local_addr');let n=this.section.formvalue(section,'server_addr');let p;if(!m||!n){return _('Both "Relay from" and "Relay to address" must be specified.');}
else{p=n.split('#');if(p.length>1&&!/^[0-9]+$/.test(p[1]))
return _('Expected port number.');else
n=p[0];if((validation.parseIPv6(m)&&validation.parseIPv6(n))||validation.parseIPv4(m)&&validation.parseIPv4(n))
return true;else
return _('Address families of "Relay from" and "Relay to address" must match.')}};so=ss.option(widgets.NetworkSelect,'interface',_('Only accept replies via'));so.optional=true;so.rmempty=false;so.placeholder='lan';s.tab('pxe_tftp',_('PXE/TFTP'));o=s.taboption('pxe_tftp',form.Flag,'enable_tftp',_('Enable TFTP server'),_('Enable the built-in single-instance TFTP server.'));o.optional=true;o=s.taboption('pxe_tftp',form.Value,'tftp_root',_('TFTP server root'),_('Root directory for files served via TFTP. <em>Enable TFTP server</em> and <em>TFTP server root</em> turn on the TFTP server and serve files from <em>TFTP server root</em>.'));o.depends('enable_tftp','1');o.optional=true;o.placeholder='/';o=s.taboption('pxe_tftp',form.Value,'dhcp_boot',_('Network boot image'),_('Filename of the boot image advertised to clients.'));o.depends('enable_tftp','1');o.optional=true;o.placeholder='pxelinux.0';o=s.taboption('pxe_tftp',form.SectionValue,'__pxe__',form.GridSection,'boot',null,_('Special <abbr title="Preboot eXecution Environment">PXE</abbr> boot options for Dnsmasq.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.modaltitle=_('Edit PXE/TFTP/BOOTP Host');ss.nodescriptions=true;so=ss.option(form.Value,'filename',_('Filename'),_('Host requests this filename from the boot server.'));so.optional=false;so.placeholder='pxelinux.0';so=ss.option(form.Value,'servername',_('Server name'),_('The hostname of the boot server'));so.optional=false;so.placeholder='myNAS';so=ss.option(form.Value,'serveraddress',_('Server address'),_('The IP address of the boot server'));so.optional=false;so.placeholder='192.168.1.2';so=ss.option(form.DynamicList,'dhcp_option',_('DHCP Options'),_('Additional options to send to the below match tags.')+'<br />'+
_('%s means "the address of the system running dnsmasq".').format('<code>0.0.0.0</code>'));so.optional=true;so.placeholder='option:root-path,192.168.1.2:/data/netboot/root';so=ss.option(form.Value,'networkid',_('Match this Tag'),_('Only DHCP Clients with this tag are sent this boot option.'));so.optional=true;so.noaliases=true;so=ss.option(form.Flag,'force',_('Force'),_('Always send the chosen DHCP options. Sometimes needed, with e.g. PXELinux.'));so.optional=true;so=ss.option(form.Value,'instance',_('Instance'),_('Dnsmasq instance to which this boot section is bound. If unspecified, the section is valid for all dnsmasq instances.'));so.optional=true;Object.values(L.uci.sections('dhcp','dnsmasq')).forEach(function(val,index){const[name,display_str]=generateDnsmasqInstanceEntry(val);so.value(name,display_str);});const exclamationmark_invert='<code>!</code>';const tagcodestring='<code>tag</code>';const tag_named_ov_string='<code>option(6):&lt;opt-name&gt;,[&lt;value&gt;[,&lt;value&gt;]]</code>';const addtag=_('Add tag');const dhcp_option_code='<code>option(6)</code>';const dhcp_optioncolon_code='<code>option(6):</code>';const dhcp_option_client_arch='<code>option:client-arch,6</code>';const dhcp_value_code='<code>,value</code>';const tag_match_code_name='<code>match</code>';const tag_match_option_syntax='<code>&lt;option number&gt;|option:&lt;option name&gt;[,&lt;value&gt;]</code>';const tag_name_efi_ia32='<code>efi-ia32</code>';const wildcard_code='<code>*</code>';o=s.taboption('tagsparent',form.SectionValue,'__tagsparent__',form.TypedSection,'__tagsparent__');tagstab=o.subsection;tagstab.anonymous=true;tagstab.cfgsections=function(){return['__tagsparent__']};tagstab.tab('matchtags',_('Match Tags'));tagstab.tab('settags',_('Set Tags'));tagstab.tab('vc',_('VC'));tagstab.tab('uc',_('UC'));o=tagstab.taboption('matchtags',form.SectionValue,'__tags__',form.TableSection,'tag',null,_(`A ${tagcodestring} is an alphanumeric label.`)+' '+_(`They are attached to a DHCP client or transaction.`)+'<br />'+
_(`dnsmasq conditionally applies chosen DHCP options when a specific ${tagcodestring} is encountered.`)+'<br />'+
_(`In other words: "This ${tagcodestring} gets these ${tag_named_ov_string}".`)+'<br />'+
_(`${tagcodestring}s do not do anything by themselves. They are labels that other directives test against.`)+'<br />'+
_(`Note: invalid ${tag_named_ov_string} combinations may cause dnsmasq to crash silently.`)+'<br /><br />'+
_(`Prepend a ${tagcodestring} with ${exclamationmark_invert} to invert their domain of application, e.g. to send options to a host lacking a ${tagcodestring}.`)+'<br /><br />'+
_(`Use the %s button to add a new ${tagcodestring}.`).format(_(`<em>${addtag}</em>`)));ss=o.subsection;ss.placeholder=_('tag name');ss.sortable=true;ss.addremove=true;ss.rowcolors=true;ss.modaltitle=_('Edit tag');ss.addbtntitle=addtag;ss.nodescriptions=true;ss.renderSectionAdd=function(extra_class){const el=form.TableSection.prototype.renderSectionAdd.apply(this,arguments);const nameEl=el.querySelector('.cbi-section-create-name');ui.addValidator(nameEl,'uciname',true,(v)=>{const sections=[...uci.sections('dhcp','tag').map(s=>s['.name']),...uci.sections('dhcp','tag').map(s=>'!'+s['.name']),...services,...devices,];if(sections.find((s)=>{return s==v;})){return _('Name already exists.')+' '+
_('Choose a unique name.');}
return true;},'blur','keyup');return el;};so=ss.option(form.DynamicList,'dhcp_option',_('Apply these DHCP Options'),_('Options to be added for this tag.'));so.rmempty=true;so.optional=true;so.placeholder='3,192.168.10.1,10.10.10.1';so=ss.option(form.Flag,'force',_('Force'),_('Send options to clients that did not request them.'));so.rmempty=false;so.optional=true;o=tagstab.taboption('settags',form.SectionValue,'__settags__',form.TableSection,'match',null,_(`Encountering chosen DHCP ${dhcp_option_code}s (or also its ${dhcp_value_code}) from clients triggers dnsmasq to set alphanumeric ${tagcodestring}s.`)+'<br />'+
_(`In other words: "${tag_match_code_name} these ${dhcp_option_code}s to set this ${tagcodestring}" or "These ${dhcp_option_code}s set this ${tagcodestring}".`)+'<br />'+
_(`Internally, these configuration entries are called ${tag_match_code_name}.`)+'<br />'+
_(`Matching option syntax: ${tag_match_option_syntax}.`)+' '+
_(`Prefix named (IPv6) options with ${dhcp_optioncolon_code}.`)+' '+
_(`Wildcards (${wildcard_code}) allowed.`)+'<br /><br />'+
_(`Match ${dhcp_option_client_arch}, Tag ${tag_name_efi_ia32}, sets tag ${tag_name_efi_ia32}`)+' '+
_('when number %s appears in the list of architectures sent by the client in option %s.').format('<code>6</code>','<code>93</code>')+'<br />'+
_(`Use the %s Button to add a new ${tag_match_code_name}.`).format(_('<em>Add</em>')));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.nodescriptions=true;ss.modaltitle=_('Edit Match');ss.rowcolors=true;so=ss.option(form.Value,'match',_('Match this client option(+value)'));so.rmempty=false;so.optional=false;so.placeholder='61,8c:80:90:01:02:03';so=ss.option(form.Value,'networkid',_('In order to Set this Tag'));so.rmempty=false;so.optional=false;so.validate=validateTags;uci.sections('dhcp','tag').map(s=>s['.name']).forEach(tag=>{so.value(tag);so.value('!'+tag);});so=ss.option(form.Flag,'force',_('Force'),_('Send options to clients that did not request them.'));so.rmempty=false;so.optional=true;o=tagstab.taboption('vc',form.SectionValue,'__vc__',form.TableSection,'vendorclass',null,_('Match Vendor Class (VC) strings sent by DHCP clients as a trigger to set tags on them.')+'<br /><br />'+
_('Use the <em>Add</em> Button to add a new VC.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.nodescriptions=true;ss.modaltitle=_('Edit VC');ss.rowcolors=true;so=ss.option(form.Value,'vendorclass',_('Match this Vendor Class'));so.rmempty=false;so.optional=false;so=ss.option(form.Value,'networkid',_('In order to set this Tag'));so.rmempty=false;so.optional=false;so.validate=validateTags;uci.sections('dhcp','tag').map(s=>s['.name']).forEach(tag=>{so.value(tag);so.value('!'+tag);});so=ss.option(form.Flag,'force',_('Force'),_('Send options to clients that did not request them.'));so.rmempty=false;so.optional=true;o=tagstab.taboption('uc',form.SectionValue,'__uc__',form.TableSection,'userclass',null,_('Match User Class (UC) strings sent by DHCP clients as a trigger to set tags on them.')+'<br /><br />'+
_('Use the <em>Add</em> Button to add a new UC.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.nodescriptions=true;ss.modaltitle=_('Edit UC');ss.rowcolors=true;so=ss.option(form.Value,'userclass',_('Match this User Class'));so.rmempty=false;so.optional=false;so=ss.option(form.Value,'networkid',_('In order to set this Tag'));so.rmempty=false;so.optional=false;so.validate=validateTags;uci.sections('dhcp','tag').map(s=>s['.name']).forEach(tag=>{so.value(tag);so.value('!'+tag);});so=ss.option(form.Flag,'force',_('Force'),_('Send options to clients that did not request them.'));so.rmempty=false;so.optional=true;return s;},add_odhcpd_cfg(m){let s,o,ss,so;s=m.section(form.TypedSection,'odhcpd',_('odhcpd'));s.hidetitle=true;s.anonymous=true;s.tab('general',_('General'),_('Note that many options are set on a per-interface basis in the <a href="./network">Interfaces</a> tab.'));o=s.taboption('general',form.Flag,'maindhcp',_('DHCPv4'),_('Use <code>odhcp</code> for DHCPv4. This will disable DHCPv4 support in <code>dnsmasq</code>.')+'<br />'+
_('The DHCPv4 functionality also needs to be enabled on a per-interface basis.'));o=s.taboption('general',form.Value,'leasefile',_('Lease file'),_('File to store active DHCP leases in.'));o=s.taboption('general',form.Value,'leasetrigger',_('Lease trigger'),_('Path to a script to run each time the lease file changes.'));o=s.taboption('general',form.Value,'hostsdir',_('Hosts file'),_('Directory to store hosts files (IP address to hostname mapping) in. Used by e.g. <code>dnsmasq</code>.'));o=s.taboption('general',form.Value,'piodir',_('PIO directory'),_('Directory to store IPv6 prefix information files in (to detect and announce stale prefixes).'));o=s.taboption('general',form.Value,'loglevel',_('Log level'),_('Log level of the <code>odhcpd</code> daemon.'));o.value('0',_('Emergency'));o.value('1',_('Alert'));o.value('2',_('Critical'));o.value('3',_('Error'));o.value('4',_('Warning'));o.value('5',_('Notice'));o.value('6',_('Info'));o.value('7',_('Debug'));s.tab('pxe6',_('PXE over IPv6'));o=s.taboption('pxe6',form.SectionValue,'__pxe6__',form.TableSection,'boot6',null,_('<abbr title="Preboot eXecution Environment">PXE</abbr> over IPv6 boot options.')+'<br />'+
_('The last entry without an architecture becomes the default.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.nodescriptions=true;ss.sortable=true;so=ss.option(form.Value,'url',_('URL'));so.optional=false;so.datatype='string';so.placeholder='tftp://[fd11::1]/pxe.efi';so=ss.option(form.Value,'arch',_('Architecture'));so.optional=true;so.rmempty=true;so.datatype='range(0,65535)';so.default='';so.value('');so.value('0',_('00: x86 BIOS'));so.value('6',_('06: x86 UEFI (IA32)'));so.value('7',_('07: x64 UEFI'));so.value('10',_('10: ARM 32-bit UEFI'));so.value('11',_('11: ARM 64-bit UEFI'));so.value('15',_('15: x86 UEFI boot from HTTP'));so.value('16',_('16: x64 UEFI boot from HTTP'));so.value('17',_('17: ebc boot from HTTP'));so.value('18',_('18: ARM UEFI 32 boot from HTTP'));so.value('19',_('19: ARM UEFI 64 boot from HTTP'));so.value('20',_('20: pc/at bios boot from HTTP'));so.value('21',_('21: ARM 32 uboot'));so.value('22',_('22: ARM 64 uboot'));so.value('23',_('23: ARM uboot 32 boot from HTTP'));so.value('24',_('24: ARM uboot 64 boot from HTTP'));so.value('25',_('25: RISC-V 32-bit UEFI'));so.value('26',_('26: RISC-V 32-bit UEFI boot from HTTP'));so.value('27',_('27: RISC-V 64-bit UEFI'));so.value('28',_('28: RISC-V 64-bit UEFI boot from HTTP'));so.value('29',_('29: RISC-V 128-bit UEFI'));so.value('30',_('30: RISC-V 128-bit UEFI boot from HTTP'));so.value('31',_('31: s390 Basic'));so.value('32',_('32: s390 Extended'));so.value('33',_('33: MIPS 32-bit UEFI'));so.value('34',_('34: MIPS 64-bit UEFI'));so.value('35',_('35: Sunway 32-bit UEFI'));so.value('36',_('36: Sunway 64-bit UEFI'));so.value('37',_('37: LoongArch 32-bit UEFI'));so.value('38',_('38: LoongArch 32-bit UEFI boot from HTTP'));so.value('39',_('39: LoongArch 64-bit UEFI'));so.value('39',_('40: LoongArch 64-bit UEFI boot from HTTP'));so.value('41',_('41: ARM rpiboot'));},add_leases_cfg(m,hosts,duids,pools,macdata,leaseinfo,arp){const has_dhcpv6=L.hasSystemFeature('dnsmasq','dhcpv6')||L.hasSystemFeature('odhcpd');let s,o,ss,so;s=m.section(form.TypedSection,'__leases__',_('Static Leases'));s.hidetitle=true;s.anonymous=true;s.cfgsections=function(){return['__leases__']};s.option(VPDhcpTop,'__vp_top__');o=s.option(form.SectionValue,'__static_leases__',form.GridSection,'host',null,_('Static leases are used to assign fixed IP addresses and symbolic hostnames to DHCP clients. They are also required for non-dynamic interface configurations where only hosts with a corresponding lease are served.')+'<br /><br />'+
_('Use the <em>Add</em> Button to add a new lease entry. The <em>MAC address</em> identifies the host, the <em>IPv4 address</em> specifies the fixed address to use, and the <em>Hostname</em> is assigned as a symbolic name to the requesting host. The optional <em>Lease time</em> can be used to set non-standard host-specific lease time, e.g. 12h, 3d or infinite.')+'<br /><br />'+
_('The tag construct filters which host directives are used; more than one tag can be provided, in this case the request must match all of them. Tagged directives are used in preference to untagged ones. Note that one of mac, duid or hostname still needs to be specified (can be a wildcard).'));ss=o.subsection;ss.anonymous=true;ss.addremove=true;ss.sortable=true;ss.nodescriptions=true;ss.max_cols=8;vpDhcp.init(ss,pools,leaseinfo,arp);ss.modaltitle=_('Edit static lease');so=ss.option(form.Value,'name',_('Hostname'),_('The hostname for this host (optional).'));so.validate=validateHostname;so.rmempty=true;so.write=function(section,value){uci.set('dhcp',section,'name',value);uci.set('dhcp',section,'dns','1');};so.remove=function(section){uci.unset('dhcp',section,'name');uci.unset('dhcp',section,'dns');};so=ss.option(form.DynamicList,'mac',_('MAC Addresses'),_('The hardware address(es) of this host.')+'<br /><br />'+
_('The same IPv4 address will be (re)assigned to <em>any</em> host using one of the MAC addresses listed above.')+'<br />'+
_('Only one of the MAC addresses is expected to be in active use on the network at any given time.'));so.rmempty=true;so.cfgvalue=function(section){const macs=uci.get('dhcp',section,'mac');let formattedMacs;let hint,entry;if(!Array.isArray(macs)){formattedMacs=expandAndFormatMAC(L.toArray(macs));}else{formattedMacs=expandAndFormatMAC(macs);}
if(!macdata){return formattedMacs;}
if(Array.isArray(formattedMacs)){for(let mac in formattedMacs){entry=formattedMacs[mac].toLowerCase();if(macdata[entry]){hint=macdata[entry].vendor?macdata[entry].vendor:null;formattedMacs[mac]+=` (${hint})`;}}
return formattedMacs;}
if(formattedMacs){entry=formattedMacs[0].toLowerCase();hint=macdata[entry].vendor?macdata[entry].vendor:null;formattedMacs[0]+=` (${hint})`;}
return formattedMacs;};so.validate=function(section_id,value){if(!section_id)return true;const this_macs=this.section.formvalue(section_id,'mac').map(function(m){return m.toUpperCase()});for(const host of uci.sections('dhcp','host')){if(host['.name']==section_id)
continue;const host_macs=L.toArray(host.mac).map(function(m){return m.toUpperCase()});if(host_macs.some(lm=>this_macs.includes(lm)))
return _('The MAC address %h is already used by another static lease in the same DHCP pool').format(host_macs.find(lm=>this_macs.includes(lm)));}
return isValidMAC(section_id,value);}
Object.keys(hosts).forEach(function(mac){let vendor;const lower_mac=mac.toLowerCase();if(macdata)
vendor=macdata[lower_mac]?macdata[lower_mac].vendor:null;const hint=vendor||hosts[mac].name||L.toArray(hosts[mac].ipaddrs||hosts[mac].ipv4)[0];so.value(mac,hint?'%s (%s)'.format(mac,hint):mac);});so=ss.option(form.Value,'ip',_('IPv4 address'),_('The IPv4 address for this host, or <em>ignore</em> to ignore DHCP requests from this host.'));so.value('ignore',_('Ignore'));so.datatype='or(ip4addr,"ignore")';so.validate=function(section,value){const m=this.section.formvalue(section,'mac');const n=this.section.formvalue(section,'name');if((m&&!m.length>0)&&!n)
return _('One of hostname or MAC address must be specified!');if(!value||value=='ignore')
return true;const leases=uci.sections('dhcp','host');for(const lease of leases)
if(lease['.name']!=section&&lease.ip==value)
return _('The IP address %h is already used by another static lease').format(value);for(const pool of pools){const net_mask=calculateNetwork(value,pool.netmask);if(net_mask&&net_mask[0]==pool.network)
return true;}
return _('The IP address is outside of any DHCP pool address range');};const ipaddrs={};Object.keys(hosts).forEach(function(mac){for(const ip of L.toArray(hosts[mac].ipaddrs||hosts[mac].ipv4))
ipaddrs[ip]=hosts[mac].name||mac;});L.sortedKeys(ipaddrs,null,'addr').forEach(function(ipv4){o.value(ipv4,ipaddrs[ipv4]?'%s (%s)'.format(ipv4,ipaddrs[ipv4]):ipv4);});so=ss.option(form.DummyValue,'__vp_state__',_('Status'));so.modalonly=false;so.textvalue=function(sid){return vpDhcp.cell(sid);};so=ss.option(form.Value,'leasetime',_('Lease time'),_('Host-specific lease time, e.g. <code>5m</code>, <code>3h</code>, <code>7d</code>.'));so.rmempty=true;so.value('5m',_('5m (5 minutes)'));so.value('3h',_('3h (3 hours)'));so.value('12h',_('12h (12 hours - default)'));so.value('7d',_('7d (7 days)'));so.value('infinite',_('infinite (lease does not expire)'));so=ss.option(form.DynamicList,'duid',_('DUID/IAIDs'),_('The <abbr title="Dynamic Host Configuration Protocol for IPv6">DHCPv6</abbr>-<abbr title="DHCP Unique Identifier">DUID</abbr>s and, optionally, <abbr title="Identity Association Identifier">IAID</abbr>s of this host.')+'<br /><br />'+
_('The same IPv6 addresses will be (re)assigned to <em>any</em> host using one of the <code>DUID</code> or <code>DUID%IAID</code> values listed above. Only one is expected to be in active use on the network at any given time.')+'<br /><br />'+
_('Syntax: <code>&lt;DUID-hex-str&gt;</code> <em>or</em> <code>&lt;DUID-hex-str&gt;%&lt;IAID-hex-str&gt;</code>'));so.rmempty=true;so.validate=validateDUIDIAID;so.modalonly=true;Object.keys(duids).forEach(function(duid_iaid){const desc=duids[duid_iaid].hostname||duids[duid_iaid].macaddr||duids[duid_iaid].ip6addrs[0]||'?';so.value(duid_iaid,'%s (%s)'.format(duid_iaid,desc));});so=ss.option(form.Value,'hostid',_('IPv6 Token'),_('The hexadecimal <abbr title="Address suffix"><a href="%s">IPv6 token</a></abbr> for this host (up to 16 chars, i.e. 64 bits).').format('https://datatracker.ietf.org/doc/html/draft-chown-6man-tokenised-ipv6-identifiers-02'));so.datatype='and(rangelength(0,16),hexstring)';so.modalonly=true;so=ss.option(form.DynamicList,'tag',_('Set Tag'),_('Additional tags for this host.'));so.validate=validateTags;uci.sections('dhcp','tag').map(s=>s['.name']).forEach(tag=>{so.value(tag);so.value('!'+tag);});so=ss.option(form.DynamicList,'match_tag',_('Match Tag'),_('When a host matches an entry then the special tag %s is set. Use %s to match all known hosts.').format('<code>known</code>','<code>known</code>')+'<br /><br />'+
_('Ignore requests from unknown machines using %s.').format('<code>!known</code>')+'<br /><br />'+
_('If a host matches an entry which cannot be used because it specifies an address on a different subnet, the tag %s is set.').format('<code>known-othernet</code>'));for(const[key,value]of Object.entries(reservedTags)){so.value(key,value);}
so.optional=true;so.modalonly=true;so=ss.option(form.Value,'instance',_('Instance'),_('Dnsmasq instance to which this DHCP host section is bound. If unspecified, the section is valid for all dnsmasq instances.'));so.optional=true;Object.values(L.uci.sections('dhcp','dnsmasq')).forEach(function(val,index){const[name,display_str]=generateDnsmasqInstanceEntry(val);so.value(name,display_str);});so.modalonly=true;/* instance */so=ss.option(form.Flag,'broadcast',_('Broadcast'),_('Force broadcast DHCP response.'));so.modalonly=true;so=ss.option(form.Flag,'dns',_('Forward/reverse DNS'),_('Add static forward and reverse DNS entries for this host.'));so.modalonly=true;s=m.section(form.TypedSection,'__active__',_('Active Leases'));s.hidetitle=true;s.anonymous=true;s.cfgsections=function(){return['__active__']};s.option(VPDhcpDyn,'__vp_dyn__');s.option(CBILeaseStatus,'__status__');if(has_dhcpv6)
s.option(CBILease6Status,'__status6__');}});