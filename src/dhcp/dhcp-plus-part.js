/* kwrt-vantage-plus: DHCP page helpers (inserted into the stock dhcp.js by build.js):
   Overview tab (one panel per DHCP network), Static Leases toolbar + Status column, Active Leases "Make static" list */
const VP_CSS='@@CSS@@';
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
