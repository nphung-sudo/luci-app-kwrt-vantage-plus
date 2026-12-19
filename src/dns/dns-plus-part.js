/* kwrt-vantage-plus: DNS page helpers (inserted into the stock dns.js by build.js).
   Overview of whichever DNS server answers the network: detects the DNS software installed on the router
   (/usr/libexec/dns-plus-info), draws the path a lookup takes, runs health checks, shows dnsmasq counters
   and the recent queries of AdGuard Home (/usr/libexec/dns-plus-log), and switches the server on port 53
   with /usr/libexec/dns-plus-mode (preview first, undone by itself after 90 s unless kept).
   Below it: the stock dnsmasq settings, rarely used tabs behind "Show advanced tabs". */
const VP_CSS='@@CSS@@';
const vpMetrics=rpc.declare({object:'dnsmasq',method:'metrics',expect:{'':{}}});
function vpPrivate(ip){return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.0\.0\.0$)/.test(ip)||ip.indexOf(':')>=0;}
function vpLookup(t){const r={server:null,addrs:[],err:null};let ans=false;
	String(t||'').split('\n').forEach(function(l){let m;
		if((m=l.match(/^Server:\s+(\S+)/)))r.server=m[1];else if(/answer:/.test(l))ans=true;
		else if(ans&&(m=l.match(/^Address(?: \d+)?:\s+(\S+)/))){if(r.addrs.indexOf(m[1])<0)r.addrs.push(m[1]);}
		else if((m=l.match(/\*\* server can't find [^:]+: (\S+)/)))r.err=m[1];else if((m=l.match(/^nslookup: (.*)$/)))r.err=m[1];});
	return r;}
function vpExecJson(cmd,args){return L.resolveDefault(fs.exec(cmd,args||[]),null).then(function(r){try{return JSON.parse(r.stdout);}catch(e){return null;}});}
const vpDns={
	adv:false,
	ADV_TABS:['cache','devices','dnssecopt','filteropts','limits','logging','files'],
	REC_TABS:{ipsets:'ipset',srvhosts:'srvhost',mxhosts:'mxhost',cnamehosts:'cname',dnsrr:'dnsrr'},
	badge(on,a,b,cls){return E('span',{'class':'vp-badge '+(cls||(on?'vp-b-ok':'vp-b-err'))},on?a:b);},
	h5(t,extra){return E('h5',{'class':'vp-h5'},[t].concat(extra||[]));},

	/* ---------- facts ---------- */
	dm(){return uci.sections('dhcp','dnsmasq')[0]||{};},
	dmPort(){const p=this.dm().port;return p==null||p===''?53:+p;},
	dmServers(){return L.toArray(this.dm().server).filter(function(s){return s.charAt(0)!='/';});},
	listen53(){return (this.info.listen||[]).filter(function(l){return /:53$/.test(l.addr);});},
	blockers(){return (this.info.blockers||[]).filter(function(b){return b.enabled;});},
	ts(){return this.info.tailscale||{};},
	/* is the tailnet forwarded to 100.100.100.100 by the server that answers port 53? */
	tsRule(md){
		const s=this.ts().suffix;if(!s)return {dm:false,agh:false,on:false};
		const dm=L.toArray(this.dm().server).indexOf('/'+s+'/100.100.100.100')>=0;
		const agh=((this.info.adguard||{}).upstream_dns||[]).some(function(u){return u.indexOf('[/'+s+'/]100.100.100.100')==0;});
		return {dm:dm,agh:agh,on:md.id=='adguardhome'?agh:dm};
	},
	/* which server answers port 53, and where dnsmasq sends lookups */
	mode(){
		const progs=this.listen53().map(function(l){return l.prog;});
		if(progs.indexOf('AdGuardHome')>=0)return {id:'adguardhome',front:'AdGuard Home'};
		if(progs.indexOf('dnsmasq')>=0||(!progs.length&&this.dmPort()==53)){
			const s=this.dmServers(),m=s.length==1&&s[0].match(/^127\.0\.0\.1#(\d+)$/);
			if(m){const p=(this.info.providers||[]).filter(function(x){return x.port==m[1]&&x.id!='adguardhome';})[0];
				return {id:'via',prov:p,port:m[1],front:'dnsmasq',servers:[]};}
			if(s.length&&this.dm().noresolv=='1')return {id:'custom',servers:s,front:'dnsmasq'};
			return {id:'default',servers:s,front:'dnsmasq'};
		}
		return {id:'other',front:progs[0]||null};
	},

	attach(mapEl,info,hosts){
		const self=this;this.mapEl=mapEl;this.info=info||{};this.hosts=hosts||{};
		const sec=mapEl.querySelector('#cbi-dhcp-dnsmasq');if(!sec)return;
		this.root=E('div',{'class':'vp-dnsroot'});
		sec.parentNode.insertBefore(E('style',{},VP_CSS),sec);
		sec.parentNode.insertBefore(this.root,sec);
		this.fwdNote=E('div',{'class':'vp-note'});
		const fwd=sec.querySelector('div[data-tab="forward"]');if(fwd)fwd.insertBefore(this.fwdNote,fwd.firstChild);
		const hostsTab=sec.querySelector('div[data-tab="hosts"]');if(hostsTab)hostsTab.appendChild(this.autoNames());
		this.advBtn=E('button',{'class':'btn cbi-button vp-advbtn','click':function(ev){ev.preventDefault();self.adv=!self.adv;self.paintTabs();}});
		sec.insertBefore(E('div',{'class':'vp-sec-h'},[E('strong',{},_('dnsmasq settings')),E('span',{'class':'vp-muted'},_('local names (.lan), DHCP hostnames and its own upstreams')),E('span',{'class':'vp-grow'}),this.advBtn]),sec.firstChild);
		this.paint();this.paintTabs();
		this.checks();this.loadStats();
		this.timer=window.setInterval(function(){if(!document.hidden&&document.body.contains(self.root)){self.checks();self.loadStats();}},60000);
	},
	refreshInfo(){const self=this;return vpExecJson('/usr/libexec/dns-plus-info').then(function(i){if(i)self.info=i;self.paint();self.checks();self.loadStats();});},

	/* ---------- the overview ---------- */
	paint(){
		const md=this.mode();this.md=md;
		this.healthEl=this.healthEl||E('div',{'class':'vp-health'});
		this.statsEl=this.statsEl||E('div',{'class':'vp-stats'});
		this.qEl=this.qEl||E('div',{'class':'vp-queries'});
		dom.content(this.root,[
			E('div',{'class':'vp-sum'},[
				E('div',{'class':'vp-sum-h'},[E('span',{'class':'vp-muted'},_('Answering DNS on port 53')),E('strong',{'class':'vp-big'},this.modeName(md)),this.pendingEl()]),
				this.path(md),
				this.pathTs(md),
				this.warnings(md),
				E('div',{'class':'vp-grid2'},[E('div',{},[this.h5(_('Health'),[E('button',{'class':'btn cbi-button vp-mini','click':L.bind(function(ev){ev.preventDefault();this.checks();},this)},_('Check now'))]),this.healthEl]),
					E('div',{},[this.h5(_('Statistics')),this.statsEl])])
			]),
			this.software(md),
			this.modePanel(md),
			E('div',{'class':'vp-sum'},[this.h5(_('Recent queries')),this.qEl]),
			E('div',{'class':'vp-sum'},[this.testBox()])
		]);
		this.fwdNote.textContent=md.id=='adguardhome'?_('These forwards are used by dnsmasq only: local names (.lan) and lookups of the router itself. Devices ask AdGuard Home, whose upstream servers are set in its web interface.'):
			_('Upstream servers of dnsmasq: they decide where the whole network resolves names. The DNS server panel at the top sets them for you.');
	},
	modeName(md){
		if(md.id=='adguardhome')return 'AdGuard Home';
		if(md.id=='via')return 'dnsmasq → '+(md.prov?md.prov.name:'127.0.0.1#'+md.port);
		if(md.id=='custom')return _('dnsmasq → your servers');
		if(md.id=='default')return _('dnsmasq (OpenWrt default)');
		return md.front?md.front:_('Nothing');
	},
	pendingEl(){
		const self=this,p=+(this.info.pending||0);
		if(!p)return '';
		const txt=E('span',{},''),el=E('span',{'class':'vp-pending'},[txt,' ',
			E('button',{'class':'btn cbi-button cbi-button-positive vp-mini','click':function(ev){ev.preventDefault();self.run(['confirm']);}},_('Keep')),' ',
			E('button',{'class':'btn cbi-button cbi-button-negative vp-mini','click':function(ev){ev.preventDefault();self.run(['rollback']);}},_('Undo now'))]);
		const tick=function(){const l=p-Math.floor(Date.now()/1000);
			if(l<=-3){window.clearInterval(self.pTimer);self.pTimer=null;self.refreshInfo();return;}
			txt.textContent=_('New setting on trial: undone by itself in %d s').format(Math.max(0,l));};
		tick();if(this.pTimer)window.clearInterval(this.pTimer);this.pTimer=window.setInterval(tick,1000);
		return el;
	},
	node(title,state,lines,cls){return E('div',{'class':'vp-node '+(cls||'')},[E('div',{'class':'vp-node-h'},[E('b',{},title),state||'']),E('div',{'class':'vp-node-b'},lines)]);},
	arrow(t){return E('div',{'class':'vp-arrow'},[E('span',{},'→'),t?E('small',{},t):'']);},
	run1(on){return this.badge(on,_('Running'),_('Stopped'));},
	upLines(list){return list.length?list.map(function(u){return E('div',{'class':'vp-mono vp-sm'},u);}):[E('div',{'class':'vp-muted'},_('none'))];},
	agWeb(){const ag=this.info.adguard||{};return ag.web?'http://'+ag.web.replace(/^0\.0\.0\.0|^\[::\]/,window.location.hostname)+'/':null;},
	pathTs(md){
		const ts=this.ts(),r=this.tsRule(md);if(!ts.installed||!ts.suffix)return '';
		return E('div',{'class':'vp-path vp-path2'},[E('div',{'class':'vp-node vp-ghost'},E('div',{'class':'vp-muted'},_('names of the tailnet (*.%s)').format(ts.suffix))),
			this.arrow(r.on?_('forwarded'):_('not forwarded')),
			this.node('Tailscale MagicDNS',this.run1(!!ts.running),[E('div',{'class':'vp-mono vp-sm'},'100.100.100.100'),E('div',{'class':'vp-muted'},_('%d of %d devices online').format(ts.online||0,ts.peers||0))],r.on?'':'vp-off-node')]);
	},
	path(md){
		const info=this.info,ag=info.adguard||{},port=this.dmPort(),d0=this.dm();
		const dmOn=(info.listen||[]).some(function(l){return l.prog=='dnsmasq';});
		const names=uci.sections('dhcp','host').filter(function(h){return h.name;}).length+uci.sections('dhcp','domain').length;
		const dmNode=this.node('dnsmasq',this.run1(dmOn),[E('div',{},_('port %d · domain .%s').format(port,d0.domain||'lan')),E('div',{'class':'vp-muted'},_('%d local names').format(names))].concat(this.blockers().map(function(b){return E('div',{'class':'vp-blk'},_('blocks with %s · %s domains').format(b.name,b.domains.toLocaleString()));})),md.front=='dnsmasq'?'vp-main':'');
		const dev=this.node(_('Devices'),'',[E('div',{'class':'vp-muted'},_('get the router as DNS from DHCP'))]);
		const wan=info.wan_resolvers||[];
		if(md.id=='adguardhome'){
			const ups=ag.upstream_dns||[],web=this.agWeb();
			return E('div',{},[E('div',{'class':'vp-path'},[dev,this.arrow(),
				this.node('AdGuard Home',this.run1(!!ag.running),[E('div',{},_('port %s · filtering %s').format(ag.port||'?',ag.protection=='true'?_('on'):_('off'))),
					E('div',{'class':'vp-muted'},_('cache %s · DNSSEC %s').format(ag.cache_enabled=='true'?_('on'):_('off'),ag.dnssec=='true'?_('on'):_('off'))),
					web?E('a',{'href':web,'target':'_blank','rel':'noopener'},_('Open AdGuard Home')):''],'vp-main'),
				this.arrow((ag.upstream_mode||'').replace('_',' ')),
				this.node(_('Internet resolvers'),'',this.upLines(ups.filter(function(u){return u.charAt(0)!='[';})).concat([E('div',{'class':'vp-muted vp-sm'},_('bootstrap: %s').format((ag.bootstrap_dns||[]).join(', ')||'-'))]))]),
				E('div',{'class':'vp-path vp-path2'},[E('div',{'class':'vp-node vp-ghost'},E('div',{'class':'vp-muted'},_('local names go to dnsmasq'))),
					this.arrow(ups.filter(function(u){return u.charAt(0)=='[';}).map(function(u){return u.replace(/\].*$/,']');}).join(' ')||'.lan'),dmNode])]);
		}
		if(md.id=='via'){
			const p=md.prov;
			return E('div',{'class':'vp-path'},[dev,this.arrow(),dmNode,this.arrow(_('everything else')),
				this.node(p?p.name:_('Service on port %s').format(md.port),p?this.run1(p.running):'',[E('div',{'class':'vp-mono vp-sm'},'127.0.0.1#'+md.port),
					p&&p.ui?E('a',{'href':L.url(p.ui)},_('Its settings')):E('div',{'class':'vp-muted vp-sm'},_('upstreams are set in its own config'))],'vp-main'),
				this.arrow(),this.node(_('Internet'),'',[E('div',{'class':'vp-muted'},_('as that service decides'))])]);
		}
		if(md.id=='custom'||md.id=='default'){
			const s=md.servers.length?md.servers:wan;
			return E('div',{'class':'vp-path'},[dev,this.arrow(),dmNode,this.arrow(md.servers.length?(d0.allservers=='1'?_('all at once'):_('in turn')):_('from WAN')),
				this.node(md.servers.length?_('Your servers'):_('Resolvers of the Internet line'),'',this.upLines(s))]);
		}
		return E('div',{'class':'vp-path'},[dev,this.arrow(),this.node(md.front||_('Nothing'),this.badge(false,'',_('unknown')),[E('div',{'class':'vp-muted'},_('Port 53 is not answered by a server this page knows.'))],'vp-main')]);
	},
	warnings(md){
		const info=this.info,ag=info.adguard||{},port=this.dmPort(),d0=this.dm(),listen=info.listen||[],pw=info.passwall||{};
		const wanZone=uci.sections('firewall','zone').filter(function(z){return z.name=='wan';})[0]||{};
		const pub=listen.filter(function(l){return !vpPrivate(l.addr.replace(/:\d+$/,''));});
		const w=[];
		if(!this.listen53().length)w.push(['err',_('Nothing answers on port 53: devices that use the router for DNS get no answers.')]);
		if(info.agh_init=='changed')w.push(['err',_('The AdGuard Home start script was replaced (a package upgrade does this) and the stock one cannot read this router\'s config. Run check-router.sh fix, or copy /etc/adguardhome/adguardhome.init to /etc/init.d/adguardhome and restart AdGuard Home.')]);
		if(ag.installed&&ag.enabled&&!ag.running)w.push(['err',_('AdGuard Home is enabled but not running.')]);
		if(md.id=='adguardhome'&&port==53)w.push(['err',_('dnsmasq is set to port 53, which AdGuard Home uses: one of them cannot start.')]);
		if(md.id=='adguardhome'&&d0.dns_redirect=='1')w.push(['err',_('DNS redirect is on: every DNS query is forced to dnsmasq, so AdGuard Home filtering is skipped.')]);
		if(md.id=='adguardhome'&&!(ag.upstream_dns||[]).some(function(u){return /^\[\/[^\]]*lan\/[^\]]*\]/.test(u)&&u.indexOf(':'+port)>0;}))w.push(['warn',_('AdGuard Home has no upstream rule like [/lan/]127.0.0.1:%d: local names (.lan) will not resolve.').format(port)]);
		if(md.id=='via'&&md.prov&&!md.prov.running)w.push(['err',_('%s is not running: dnsmasq forwards every lookup to it, so names do not resolve.').format(md.prov.name)]);
		if(md.id=='default'&&!md.servers.length&&!(info.wan_resolvers||[]).length)w.push(['err',_('dnsmasq has no upstream servers and the WAN gives none.')]);
		this.blockers().forEach(function(b){
			if(md.front!='dnsmasq')w.push(['warn',_('%s puts its block list into dnsmasq, but devices ask %s first: only what reaches dnsmasq (local names, the router) is filtered.').format(b.name,md.front||'-')]);
			else if(!b.domains)w.push(['warn',_('%s is enabled but no block list is loaded into dnsmasq.').format(b.name)]);
			else if(b.updated&&Date.now()/1000-b.updated>8*86400)w.push(['info',_('%s block list was last updated %d days ago.').format(b.name,Math.round((Date.now()/1000-b.updated)/86400))]);
		});
		if(md.front=='dnsmasq'&&this.blockers().length>1)w.push(['warn',_('More than one ad blocker is enabled; use one.')]);
		const tsr=this.tsRule(md),tsi=this.ts();
		if(tsr.on&&!tsi.running)w.push(['err',_('Tailnet names are forwarded to Tailscale, but Tailscale is not running: those lookups fail.')]);
		if(pw.enabled&&pw.dns_redirect)w.push(['warn',_('Passwall is on and redirects DNS: lookups may not follow the path shown here.')]);
		if(pub.length)w.push([wanZone.input=='ACCEPT'?'err':'info',_('Listening on public address %s.').format(pub.map(function(l){return l.addr+' ('+l.prog+')';}).join(', '))+' '+(wanZone.input=='ACCEPT'?_('The WAN firewall accepts input: anyone on the internet can use this DNS server.'):_('The WAN firewall rejects input, so it is not reachable from the internet.'))]);
		const rr=info.router_resolvers||[];
		if(rr.length&&rr.indexOf('127.0.0.1')<0)w.push(['info',_('The router itself asks %s directly (its own lookups skip the server above).').format(rr.join(', '))]);
		return w.length?E('div',{'class':'vp-sum-w'},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})):'';
	},

	/* ---------- health ---------- */
	look(name,server){
		const t0=Date.now();
		return L.resolveDefault(fs.exec('/usr/bin/nslookup',[name,server]),null).then(function(r){const x=vpLookup(r?(r.stdout||'')+(r.stderr||''):'');x.ms=Date.now()-t0;return x;});
	},
	checks(){
		const self=this,md=this.md||this.mode(),port=this.dmPort(),ag=this.info.adguard||{};
		const hs=uci.sections('dhcp','host').filter(function(h){return h.name&&h.ip;});
		const lease=hs.filter(function(h){return h.dns=='1';})[0]||hs[0];
		const dom0=this.dm().domain||'lan';
		const t=[[_('Internet names (port 53)'),'openwrt.org','127.0.0.1']];
		if(lease)t.push([_('Local name %s').format(lease.name+'.'+dom0),lease.name+'.'+dom0,'127.0.0.1']);
		if(port!=53)t.push([_('dnsmasq (port %d)').format(port),'openwrt.org','127.0.0.1:'+port]);
		if(md.id=='via')t.push([md.prov?md.prov.name:'127.0.0.1#'+md.port,'openwrt.org','127.0.0.1:'+md.port]);
		const ts=this.ts();if(ts.running&&ts.self)t.push([_('Tailscale name %s').format(ts.self.split('.')[0]+'.…ts.net'),ts.self,'127.0.0.1',!this.tsRule(md).on]);
		/* plain IP upstreams are asked directly; encrypted ones (tls://, https://) on port 53 of the same address */
		const ups=md.id=='adguardhome'?(ag.upstream_dns||[]).filter(function(u){return u.charAt(0)!='[';}):((md.servers||[]).length?md.servers:(md.id=='default'?this.info.wan_resolvers||[]:[]));
		const seen={};
		ups.forEach(function(u){const m=String(u).replace(/^(tls|https|quic|udp|tcp):\/\//,'').match(/^(\d+\.\d+\.\d+\.\d+)/);
			if(m&&!seen[m[1]]&&m[1]!='127.0.0.1'){seen[m[1]]=1;t.push([_('Upstream %s').format(m[1])+(u.indexOf('://')>0?' ('+_('plain DNS test')+')':''),'openwrt.org',m[1]]);}});
		if(!this.healthEl.firstChild)dom.content(this.healthEl,E('em',{'class':'vp-muted'},_('Checking…')));
		/* one at a time: LuCI batches parallel calls into one request, which would give every row the same time */
		let chain=Promise.resolve([]);
		t.forEach(function(x){chain=chain.then(function(acc){return self.look(x[1],x[2]).then(function(r){acc.push(r);return acc;});});});
		return chain.then(function(res){
			dom.content(self.healthEl,res.map(function(r,i){
				const ok=r.addrs.length>0,blk=ok&&r.addrs.every(function(a){return a=='0.0.0.0'||a=='::';});
				const exp=!ok&&t[i][3];
				return E('div',{'class':'vp-hrow'},[E('span',{'class':'vp-dot '+(ok&&!blk?'vp-on':exp?'vp-off':'vp-bad')}),E('span',{'class':'vp-grow'},t[i][0]),
					E('span',{'class':'vp-mono vp-sm '+(ok||exp?'vp-muted':'vp-errt')},ok?(blk?_('blocked'):r.ms+' ms'):exp?_('not forwarded'):(r.err||_('no answer')))]);
			}).concat([E('div',{'class':'vp-muted vp-sm vp-hnote'},_('Checked at %s, again every minute while this page is open. Times include the trip through LuCI.').format(new Date().toLocaleTimeString()))]));
		});
	},

	/* ---------- statistics and recent queries ---------- */
	loadStats(){
		const self=this,ag=(this.info.adguard||{}).running;
		return Promise.all([L.resolveDefault(vpMetrics(),null),ag?vpExecJson('/usr/libexec/dns-plus-log'):Promise.resolve(null)]).then(function(r){self.paintStats(r[0],r[1]);});
	},
	who(ip){
		const h=this.hosts||{};let n=null;
		uci.sections('dhcp','host').some(function(x){if(x.ip==ip&&x.name){n=x.name;return true;}return false;});
		if(!n)Object.keys(h).some(function(m){if(L.toArray(h[m].ipaddrs||h[m].ipv4).indexOf(ip)>=0&&h[m].name){n=h[m].name;return true;}return false;});
		return n;
	},
	pct(a,b){return b?Math.round(a*100/b)+'%':'-';},
	tile(v,l,sub,cls){return E('div',{'class':'vp-tile '+(cls||'')},[E('b',{},String(v)),E('span',{},l),sub?E('small',{'class':'vp-muted'},sub):'']);},
	paintStats(mt,lg){
		const self=this,s=[];
		if(lg&&lg.source){
			const span=lg.first&&lg.last?Math.max(1,Math.round((Date.parse(lg.last)-Date.parse(lg.first))/60000)):0;
			s.push(E('div',{'class':'vp-tiles'},[
				this.tile(lg.total,_('queries'),_('last %d min').format(span)),
				this.tile(this.pct(lg.blocked,lg.total),_('blocked'),_('%d queries').format(lg.blocked),'vp-t-warn'),
				this.tile(this.pct(lg.cached,lg.total),_('from cache'),''),
				this.tile(lg.avg_ms!=null?lg.avg_ms+' ms':'-',_('average time'),'')]));
			const list=function(title,a,fmt){return E('div',{'class':'vp-top'},[E('div',{'class':'vp-top-h'},title)].concat(a.length?a.map(function(x){return E('div',{'class':'vp-top-r'},[E('span',{'class':'vp-grow vp-ell'},fmt?fmt(x[0]):x[0]),E('span',{'class':'vp-muted'},String(x[1]))]);}):[E('div',{'class':'vp-muted'},'-')]));};
			s.push(E('div',{'class':'vp-tops'},[list(_('Most asked'),lg.top.slice(0,6)),list(_('Most blocked'),lg.top_blocked.slice(0,6)),
				list(_('Busiest devices'),lg.clients.slice(0,6),function(ip){const n=self.who(ip);return n?[n,' ',E('span',{'class':'vp-muted vp-mono'},ip)]:E('span',{'class':'vp-mono'},ip);})]));
			if(lg.size>200*1024*1024)s.push(E('div',{'class':'vp-iss vp-info'},_('The AdGuard Home query log file is %d MB; a shorter log interval in AdGuard Home (Settings → General settings) saves space and flash writes.').format(Math.round(lg.size/1048576))));
		}
		if(mt&&mt.dns_local_answered!=null)
			s.push(E('div',{'class':'vp-muted vp-sm vp-dmstat'},_('dnsmasq since its start: %d answered itself (local names, cache), %d sent upstream, %d unanswered.').format(mt.dns_local_answered||0,mt.dns_queries_forwarded||0,mt.dns_unanswered||0)));
		if(!(lg&&lg.source)&&(this.md||{}).front=='dnsmasq')this.blockers().forEach(function(b){
			s.unshift(E('div',{'class':'vp-tiles'},[self.tile(b.domains.toLocaleString(),_('domains blocked'),b.name,'vp-t-warn'),
				self.tile(b.updated?new Date(b.updated*1000).toLocaleDateString():'-',_('list updated'),'')]));});
		if(!s.length)s.push(E('div',{'class':'vp-muted'},_('No statistics available.')));
		dom.content(this.statsEl,s);
		this.paintQueries(lg);
	},
	paintQueries(lg){
		const self=this;
		if(!lg||!lg.source){dom.content(this.qEl,E('div',{'class':'vp-muted'},_('Shown when AdGuard Home runs: it keeps a query log. With dnsmasq (also with Adblock) queries are logged only when “Log queries” is on (Show advanced tabs → Logging), into the system log (RAM).')));return;}
		this.qData=lg.recent||[];
		if(!this.qIn){
			this.qIn=E('input',{'type':'search','placeholder':_('Filter by name or device…'),'input':function(){self.paintQRows();}});
			this.qBlk=E('button',{'class':'btn cbi-button','click':function(ev){ev.preventDefault();self.qOnlyBlk=!self.qOnlyBlk;this.classList.toggle('vp-on-btn',self.qOnlyBlk);self.paintQRows();}},_('Blocked only'));
			this.qBody=E('tbody');this.qCnt=E('span',{'class':'vp-muted vp-sm'});
			this.qBox=E('div',{},[E('div',{'class':'vp-bar'},[this.qIn,this.qBlk,this.qCnt]),
				E('div',{'class':'vp-scroll vp-qscroll'},E('table',{'class':'table vp-qt'},[E('thead',{},E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Time')),E('th',{'class':'th'},_('Device')),E('th',{'class':'th'},_('Name')),E('th',{'class':'th'},_('Result'))])),this.qBody]))]);
		}
		if(this.qEl.firstChild!==this.qBox)dom.content(this.qEl,this.qBox);
		this.paintQRows();
	},
	paintQRows(){
		const self=this,q=(this.qIn.value||'').toLowerCase(),blk=!!this.qOnlyBlk;
		const rows=this.qData.filter(function(r){if(blk&&!r.blocked)return false;if(!q)return true;return (r.name+' '+r.ip+' '+(self.who(r.ip)||'')).toLowerCase().indexOf(q)>=0;});
		dom.content(this.qBody,rows.map(function(r){const n=self.who(r.ip);
			return E('tr',{'class':'tr'+(r.blocked?' vp-qblk':'')},[E('td',{'class':'td vp-sm vp-nowrap'},new Date(r.t).toLocaleTimeString()),
				E('td',{'class':'td vp-sm'},n?[n,E('div',{'class':'vp-muted vp-mono'},r.ip)]:E('span',{'class':'vp-mono'},r.ip)),
				E('td',{'class':'td vp-sm vp-brk'},[r.name,' ',E('span',{'class':'vp-muted'},r.type)]),
				E('td',{'class':'td vp-sm'},r.blocked?[E('span',{'class':'vp-badge vp-b-err'},_('Blocked')),r.rule?E('div',{'class':'vp-muted vp-mono vp-brk'},r.rule):'']:
					[r.cached?_('cache'):(r.upstream||'-').replace(/^tls:\/\//,''),r.ms!=null?E('span',{'class':'vp-muted'},' · '+r.ms+' ms'):''])]);}));
		this.qCnt.textContent=_('%d of the last %d queries').format(rows.length,this.qData.length);
	},

	/* ---------- installed DNS software ---------- */
	software(md){
		const self=this,pr=this.info.providers||[];
		const role=function(p){
			if(p.id=='adguardhome')return md.id=='adguardhome'?_('Answers port 53'):_('Not used');
			if(md.id=='via'&&String(md.port)==String(p.port))return _('Upstream of dnsmasq');
			if(p.running&&p.port=='53')return _('Uses port 53');
			return p.running?_('Running, not used'):_('Not used');};
		const dmOn=(this.info.listen||[]).some(function(l){return l.prog=='dnsmasq';});
		const rows=[E('tr',{'class':'tr'},[E('td',{'class':'td'},[E('b',{},'dnsmasq'),E('div',{'class':'vp-muted vp-sm'},_('built in: DHCP, local names, cache'))]),E('td',{'class':'td'},this.run1(dmOn)),E('td',{'class':'td vp-mono'},String(this.dmPort())),
			E('td',{'class':'td'},md.front=='dnsmasq'?_('Answers port 53'):_('Local names for %s').format(md.front||'-')),E('td',{'class':'td'},E('span',{'class':'vp-muted vp-sm'},_('settings below')))])].concat(pr.map(function(p){
			const web=p.id=='adguardhome'?self.agWeb():null,upd=p.id=='adguardhome'?self.aghUpdate():'';
			return E('tr',{'class':'tr'},[E('td',{'class':'td'},E('b',{},p.name)),
				E('td',{'class':'td'},[self.run1(p.running),p.enabled?'':E('div',{'class':'vp-muted vp-sm'},_('not started at boot'))]),
				E('td',{'class':'td vp-mono'},p.port||'-'),E('td',{'class':'td'},role(p)),
				E('td',{'class':'td'},web?[E('a',{'href':web,'target':'_blank','rel':'noopener'},_('Open web interface')),upd]:p.ui?E('a',{'href':L.url(p.ui)},_('Settings')):E('span',{'class':'vp-muted vp-sm'},_('no LuCI page')))]);}));
		(this.info.blockers||[]).forEach(function(b){
			rows.push(E('tr',{'class':'tr'},[E('td',{'class':'td'},[E('b',{},b.name),E('div',{'class':'vp-muted vp-sm'},_('block lists for %s').format(b.dns||'dnsmasq'))]),
				E('td',{'class':'td'},b.enabled?self.badge(b.domains>0,_('Active'),_('No list')):self.badge(false,'',_('Off'),'vp-b-mut')),
				E('td',{'class':'td vp-mono'},'-'),
				E('td',{'class':'td'},b.enabled?(md.front=='dnsmasq'?_('Filters dnsmasq: %s domains').format(b.domains.toLocaleString()):_('Bypassed: %s answers first').format(md.front||'-')):_('Not used')),
				E('td',{'class':'td'},b.ui?E('a',{'href':L.url(b.ui)},_('Settings')):E('span',{'class':'vp-muted vp-sm'},_('no LuCI page')))]));});
		const ts=this.ts();
		if(ts.installed){const r=this.tsRule(md);
			rows.push(E('tr',{'class':'tr'},[E('td',{'class':'td'},[E('b',{},'Tailscale'),E('div',{'class':'vp-muted vp-sm'},ts.suffix?'MagicDNS *.'+ts.suffix:_('VPN'))]),
				E('td',{'class':'td'},[this.run1(!!ts.running),ts.accept_dns?E('div',{'class':'vp-muted vp-sm'},_('router uses its DNS')):'']),
				E('td',{'class':'td vp-mono'},'100.100.100.100'),
				E('td',{'class':'td'},r.on?_('Answers tailnet names for the LAN'):_('Tailnet names not available in the LAN')),
				E('td',{'class':'td'},ts.suffix?this.tsSwitch(md):'')]));}
		return E('div',{'class':'vp-sum'},[this.h5(_('DNS software on this router')),
			E('table',{'class':'table vp-soft'},[E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Software')),E('th',{'class':'th'},_('State')),E('th',{'class':'th'},_('Port')),E('th',{'class':'th'},_('Role')),E('th',{'class':'th'},'')])].concat(rows)),
			this.tsPlan=this.tsPlan||E('div',{'class':'vp-plan'}),
			E('div',{'class':'vp-muted vp-sm'},_('Recognised: adguardhome, smartdns, mosdns, https-dns-proxy, unbound, stubby, dnscrypt-proxy2 (DNS servers), adblock, adblock-fast (block lists for dnsmasq), tailscale. A newly installed one appears here.'))]);
	},
	/* safe AdGuard Home upgrade (agh-upgrade): dnsmasq answers port 53 meanwhile, the hand-edited init script is put back */
	aghUpdate(){
		const self=this;this.aghOut=this.aghOut||E('div',{'class':'vp-plan'});
		return E('div',{},[E('button',{'class':'btn cbi-button vp-mini vp-mt','click':function(ev){ev.preventDefault();self.aghCheck();}},_('Check for update')),this.aghOut]);
	},
	aghCheck(){
		const self=this,out=this.aghOut;dom.content(out,E('em',{'class':'vp-muted vp-sm'},_('Checking the package lists…')));
		return vpExecJson('/usr/libexec/agh-upgrade',['check']).then(function(r){
			if(!r){dom.content(out,E('div',{'class':'vp-iss vp-err'},_('Could not run agh-upgrade (it needs write access to this page).')));return;}
			if(!r.available){dom.content(out,E('div',{'class':'vp-muted vp-sm'},_('Up to date (%s).').format(r.installed)));return;}
			dom.content(out,[E('div',{'class':'vp-sm'},r.installed+' → '+r.available),
				E('button',{'class':'btn cbi-button cbi-button-apply vp-mini','click':function(ev){ev.preventDefault();
					ui.showModal(_('Upgrade AdGuard Home?'),[E('p',{},_('The package is downloaded first. During the install dnsmasq answers DNS (no ad blocking for a few minutes); afterwards this router\'s own start script is put back and AdGuard Home takes port 53 again. If AdGuard Home does not answer, dnsmasq keeps answering and the log says why.')),
						E('div',{'class':'right'},[E('button',{'class':'btn cbi-button','click':ui.hideModal},_('Cancel')),' ',E('button',{'class':'btn cbi-button cbi-button-apply','click':function(){ui.hideModal();self.aghRun();}},_('Upgrade'))])]);}},_('Upgrade safely…'))]);
		});
	},
	aghRun(){
		const self=this,out=this.aghOut;
		return vpExecJson('/usr/libexec/agh-upgrade',['run']).then(function(r){
			if(!r||!r.ok){dom.content(out,E('div',{'class':'vp-iss vp-err'},r?r.msg:'-'));return;}
			const pre=E('pre',{'class':'vp-log'}),st=E('div',{'class':'vp-sm'});dom.content(out,[st,pre]);
			const tick=function(){vpExecJson('/usr/libexec/agh-upgrade',['status']).then(function(s){
				if(!s)return window.setTimeout(tick,3000);
				st.textContent=_('State: %s').format(s.state);pre.textContent=(s.log||[]).join('\n');
				if(s.state=='running')window.setTimeout(tick,2000);else window.setTimeout(function(){self.refreshInfo();},1500);});};
			tick();
		});
	},
	tsSwitch(md){
		const self=this,ts=this.ts(),on=this.tsRule(md).on,a=['tsdns',on?'off':'on',ts.suffix];
		return E('button',{'class':'btn cbi-button vp-mini','title':on?_('Stop forwarding *.%s to 100.100.100.100').format(ts.suffix):_('Forward *.%s to 100.100.100.100 so LAN devices can use tailnet names').format(ts.suffix),
			'click':function(ev){ev.preventDefault();self.apply(a,self.tsPlan);}},on?_('Turn off for LAN'):_('Use in LAN…'));
	},

	/* ---------- choose the DNS server ---------- */
	choices(){
		const pr=this.info.providers||[],c=[];
		const bl=this.blockers().map(function(b){return b.name;}).join(', ');
		c.push({key:'default',title:_('OpenWrt default'),desc:_('dnsmasq answers and asks the servers below, or the resolvers of the Internet line when empty.')+(bl?' '+_('Ads are blocked by %s.').format(bl):''),servers:true,args:function(s){return ['default'].concat(s);}});
		pr.forEach(function(p){
			if(p.id=='adguardhome')c.push({key:'adguardhome',title:'AdGuard Home',desc:_('Blocks ads and trackers, keeps a query log. It answers port 53; dnsmasq moves to port 54 for local names.'),ok:p.port=='53',why:_('set AdGuard Home to port 53 first'),args:function(){return ['adguardhome'];}});
			else c.push({key:'via:'+p.id,title:p.name,desc:_('dnsmasq answers and forwards every other lookup to %s on port %s.').format(p.name,p.port),ok:!!p.running&&p.port!='53',why:p.port=='53'?_('it uses port 53 itself'):_('start it first'),args:function(){return ['via',p.id,p.port];}});
		});
		c.push({key:'custom',title:_('Other DNS servers'),desc:_('dnsmasq answers and forwards every lookup to servers you name: Pi-hole on the LAN, NextDNS, your provider, or 127.0.0.1#port of a service.'),servers:true,need:true,args:function(s){return ['custom'].concat(s);}});
		return c;
	},
	curKey(md){return md.id=='via'?'via:'+(md.prov?md.prov.id:''):md.id;},
	modePanel(md){
		const self=this,ch=this.choices(),cur=this.curKey(md);
		if(!this.sel||!ch.some(function(c){return c.key==self.sel;}))this.sel=ch.some(function(c){return c.key==cur;})?cur:ch[0].key;
		if(!this.srvIn){this.srvIn=E('textarea',{'class':'cbi-input-textarea vp-srv','rows':3,'spellcheck':'false','placeholder':'1.1.1.1\n9.9.9.9'});this.srvIn.value=this.dmServers().join('\n');}
		this.planEl=this.planEl||E('div',{'class':'vp-plan'});
		const cards=ch.map(function(c){
			const on=self.sel==c.key,dis=c.ok===false;
			return E('label',{'class':'vp-choice'+(on?' vp-sel':'')+(dis?' vp-dis':'')},[
				E('input',{'type':'radio','name':'vp-dnsmode','checked':on?'':null,'disabled':dis?'':null,'change':function(){self.sel=c.key;dom.content(self.planEl,'');self.paint();}}),
				E('div',{},[E('b',{},c.title),c.key==cur?E('span',{'class':'vp-badge vp-b-ok vp-ml'},_('in use')):'',E('div',{'class':'vp-muted vp-sm'},c.desc),dis?E('div',{'class':'vp-iss vp-warn'},_('Not available: %s').format(c.why)):''])]);});
		const c=ch.filter(function(x){return x.key==self.sel;})[0];
		return E('div',{'class':'vp-sum'},[this.h5(_('Choose the DNS server')),
			E('div',{'class':'vp-choices'},cards),
			c&&c.servers?E('div',{'class':'vp-srvbox'},[E('div',{'class':'vp-muted vp-sm'},c.need?_('Servers, one per line (IP or IP#port):'):_('Servers, one per line. Empty = the resolvers of the Internet line (%s).').format((this.info.wan_resolvers||[]).join(', ')||'-')),this.srvIn]):'',
			E('div',{'class':'vp-bar vp-actbar'},[E('button',{'class':'btn cbi-button','click':function(ev){ev.preventDefault();self.preview();}},_('Preview changes')),
				E('button',{'class':'btn cbi-button cbi-button-apply','click':function(ev){ev.preventDefault();self.apply();}},_('Apply')),
				E('span',{'class':'vp-muted vp-sm'},_('Lookups stop for a few seconds. The change is undone by itself after 90 s unless you press Keep.'))]),
			this.planEl]);
	},
	args(){
		const self=this,c=this.choices().filter(function(x){return x.key==self.sel;})[0];if(!c)return null;
		const s=(this.srvIn.value||'').split(/[\s,]+/).filter(function(x){return x;});
		if(c.need&&!s.length){dom.content(this.planEl,E('div',{'class':'vp-iss vp-err'},_('Enter at least one server.')));return null;}
		return c.args(s);
	},
	preview(a,out){
		const self=this;out=out||this.planEl;a=a||this.args();if(!a)return Promise.resolve(null);
		return vpExecJson('/usr/libexec/dns-plus-mode',['plan'].concat(a)).then(function(r){
			if(!r){dom.content(out,E('div',{'class':'vp-iss vp-err'},_('Could not run dns-plus-mode (it needs write access to this page).')));return null;}
			dom.content(out,r.ok?[E('div',{'class':'vp-muted vp-sm'},_('Apply would change:')),E('ul',{'class':'vp-changes'},(r.changes||[]).map(function(x){return E('li',{'class':'vp-mono vp-sm'},x);}))]:E('div',{'class':'vp-iss vp-err'},r.msg));
			return r;});
	},
	apply(a,out){
		const self=this;a=a||this.args();
		return this.preview(a,out).then(function(r){
			if(!r||!r.ok||!a)return;
			if((r.changes||[]).length==1&&r.changes[0]=='nothing changes')return;
			ui.showModal(a[0]=='tsdns'?_('Change Tailscale names?'):_('Change the DNS server?'),[E('p',{},_('These changes will be made:')),E('ul',{'class':'vp-changes'},r.changes.map(function(x){return E('li',{'class':'vp-mono vp-sm'},x);})),
				E('p',{'class':'vp-muted'},_('Name lookups stop for a few seconds while the services restart. Unless you press Keep within 90 seconds, the old setting comes back by itself.')),
				E('div',{'class':'right'},[E('button',{'class':'btn cbi-button','click':ui.hideModal},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-apply','click':function(){ui.hideModal();self.run(['apply'].concat(a));}},_('Apply'))])]);
		});
	},
	run(a){
		const self=this;
		ui.showModal(null,E('p',{'class':'spinning'},_('Working…')));
		return vpExecJson('/usr/libexec/dns-plus-mode',a).then(function(r){
			ui.hideModal();
			if(!r||!r.ok){ui.addNotification(null,E('p',{},_('DNS change failed: %s').format(r?r.msg:'-')),'danger');return;}
			if(a[0]!='apply'){window.location.reload();return;}
			window.setTimeout(function(){self.refreshInfo();},2500);
		});
	},

	/* ---------- stock tabs ---------- */
	autoNames(){
		const d0=uci.sections('dhcp','dnsmasq')[0]||{},dom0=d0.domain||'lan';
		const rows=uci.sections('dhcp','host').filter(function(h){return h.name&&h.ip&&h.ip!='ignore';}).sort(function(a,b){return a.name.localeCompare(b.name);});
		return E('div',{'class':'vp-auto'},[
			E('h4',{},_('Names from static leases (%d)').format(rows.length)),
			E('div',{'class':'vp-muted'},_('dnsmasq answers these by itself. “Always” names resolve even when the device is offline (Forward/reverse DNS is on in the lease); the others only while the device holds its lease. Edit them in DHCP → Static Leases.')),
			E('div',{'class':'vp-scroll'},E('table',{'class':'table vp-names'},[E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Name')),E('th',{'class':'th'},_('Address')),E('th',{'class':'th'},_('Answered'))])].concat(rows.map(function(h){
				return E('tr',{'class':'tr'},[E('td',{'class':'td'},[h.name,E('span',{'class':'vp-muted'},'.'+dom0)]),E('td',{'class':'td vp-mono'},h.ip),E('td',{'class':'td'},h.dns=='1'?_('Always'):E('span',{'class':'vp-muted'},_('While connected')))]);}))))
		]);
	},
	showTab(sec,tab,show){sec.querySelectorAll('.cbi-tabmenu > li[data-tab="'+tab+'"]').forEach(function(li){
		li.style.display=show?'':'none';
		if(!show&&li.classList.contains('cbi-tab')){const g=li.parentNode.querySelector('li:not([style*="none"]) > a');if(g)g.click();}});},
	paintTabs(){
		const self=this,sec=this.mapEl.querySelector('#cbi-dhcp-dnsmasq'),a=this.adv,inst=uci.sections('dhcp','dnsmasq');if(!sec)return;
		this.advBtn.textContent=a?_('Hide advanced tabs'):_('Show advanced tabs');
		this.ADV_TABS.forEach(function(t){self.showTab(sec,t,a);});
		Object.keys(this.REC_TABS).forEach(function(t){self.showTab(sec,t,a||uci.sections('dhcp',self.REC_TABS[t]).length>0);});
		sec.querySelectorAll(':scope > .cbi-section-create').forEach(function(e){e.style.display=a||inst.length>1?'':'none';});
	},
	testBox(){
		const self=this;
		if(!this.tb){
			this.tbIn=E('input',{'type':'text','class':'cbi-input-text','value':'google.com','spellcheck':'false','keydown':function(ev){if(ev.key=='Enter'){ev.preventDefault();self.test();}}});
			this.tbOut=E('div',{'class':'vp-tests'});
			this.tb=E('div',{'class':'vp-test'},[this.h5(_('Try a name')),E('div',{'class':'vp-bar'},[this.tbIn,E('button',{'class':'btn cbi-button cbi-button-action','click':function(ev){ev.preventDefault();self.test();}},_('Resolve'))]),this.tbOut]);
		}
		return this.tb;
	},
	test(){
		const self=this,name=this.tbIn.value.trim(),port=this.dmPort(),md=this.md||{};
		if(!/^[A-Za-z0-9_.-]+$/.test(name))return;
		const srv=[['127.0.0.1',_('Port 53 (what devices get)')]];
		if(port!=53)srv.push(['127.0.0.1:'+port,_('dnsmasq (port %d)').format(port)]);
		if(md.id=='via')srv.push(['127.0.0.1:'+md.port,md.prov?md.prov.name:'127.0.0.1#'+md.port]);
		dom.content(this.tbOut,E('em',{'class':'vp-muted'},_('Resolving…')));
		return Promise.all(srv.map(function(s){return self.look(name,s[0]);})).then(function(res){
			dom.content(self.tbOut,res.map(function(r,i){
				const blocked=r.addrs.length&&r.addrs.every(function(a){return a=='0.0.0.0'||a=='::';});
				const st=blocked?'warn':r.addrs.length?'ok':'err';
				return E('div',{'class':'vp-card vp-'+st},[E('b',{},srv[i][1]),
					E('div',{'class':'vp-mono vp-sm'},blocked?_('blocked (answers %s)').format(r.addrs.join(', ')):r.addrs.length?r.addrs.join(', '):(r.err||_('no answer')))]);
			}));
		});
	}
};
