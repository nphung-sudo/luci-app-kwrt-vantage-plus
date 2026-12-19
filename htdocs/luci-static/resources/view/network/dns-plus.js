'use strict';'require view';'require dom';'require poll';'require rpc';'require uci';'require form';'require network';'require validation';'require fs';'require ui';'require tools.widgets as widgets';'require tools.dnsrecordhandlers as drh';
/* kwrt-vantage-plus: DNS page helpers (inserted into the stock dns.js by build.js).
   Overview of whichever DNS server answers the network: detects the DNS software installed on the router
   (/usr/libexec/dns-plus-info), draws the path a lookup takes, runs health checks, shows dnsmasq counters
   and the recent queries of AdGuard Home (/usr/libexec/dns-plus-log), and switches the server on port 53
   with /usr/libexec/dns-plus-mode (preview first, undone by itself after 90 s unless kept).
   Below it: the stock dnsmasq settings, rarely used tabs behind "Show advanced tabs". */
const VP_CSS=".vp-muted { color: var(--text-3, #888); font-size: .85em; }\n.vp-sm { font-size: .82em; }\n.vp-mono { font-family: var(--v-mono, monospace); }\n.vp-grow { flex: 1; }\n.vp-sum { margin: 0 0 14px; padding: 12px 16px; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 12px; }\n.vp-sum-h { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-bottom: 10px; }\n.vp-sum-h strong { font-size: 1.1em; }\n.vp-sum-w { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; }\n.vp-iss { font-size: .88em; line-height: 1.35; }\n.vp-iss.vp-warn { color: var(--warn, #d29922); } .vp-iss.vp-err { color: var(--err, #e5534b); } .vp-iss.vp-info { color: var(--text-3, #888); }\n.vp-path { display: flex; align-items: stretch; gap: 8px; flex-wrap: wrap; }\n.vp-path2 { margin-top: 8px; }\n.vp-node { flex: 1 1 170px; min-width: 0; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.3)); }\n.vp-node.vp-main { border-color: color-mix(in srgb, var(--accent, #c6e84a) 45%, transparent); }\n.vp-node.vp-ghost { border-style: dashed; display: flex; align-items: center; justify-content: center; }\n.vp-node-h { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }\n.vp-node-b { font-size: .9em; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }\n.vp-node-b a { font-size: inherit; }\n.vp-arrow { display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-3, #888); font-size: 1.3em; flex: 0 0 auto; }\n.vp-arrow small { font-size: .55em; max-width: 9em; text-align: center; }\n.vp-badge { padding: 1px 8px; border-radius: 999px; font-size: .75em; font-weight: 600; }\n.vp-b-ok { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.vp-b-err { color: var(--err, #e5534b); background: color-mix(in srgb, var(--err, #e5534b) 12%, transparent); }\n.vp-advbtn { font-size: .85em; }\n.vp-test { margin-top: 12px; }\n.vp-test h5 { margin: 0 0 4px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); }\n.vp-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }\n.vp-bar input { width: 18em; max-width: 100%; }\n.vp-tests { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; margin-top: 8px; }\n.vp-card { padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.3)); }\n.vp-card.vp-ok { border-color: color-mix(in srgb, var(--ok, #3fb950) 50%, transparent); }\n.vp-card.vp-warn { border-color: color-mix(in srgb, var(--warn, #d29922) 50%, transparent); }\n.vp-card.vp-err { border-color: color-mix(in srgb, var(--err, #e5534b) 50%, transparent); }\n.vp-note { margin: 4px 0 12px; padding: 8px 12px; border-radius: 8px; font-size: .88em; border: 1px solid var(--line, rgba(127,127,127,.3)); color: var(--text-2, inherit); }\n.vp-auto { margin-top: 18px; }\n.vp-auto h4 { margin: 0 0 2px; }\n.vp-names { margin-top: 6px; }\n.vp-scroll { max-height: 60vh; overflow: auto; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 10px; margin: 6px 0; }\ndiv.vp-scroll > table.table, .cbi-section div.vp-scroll > table { margin: 0 !important; width: 100% !important; max-width: 100% !important; }\n.vp-scroll thead th, .vp-scroll tr.table-titles > th, .vp-scroll tr.cbi-section-table-titles > th { position: sticky !important; top: 0 !important; z-index: 2; background: var(--s1, #16181b) !important; box-shadow: inset 0 -1px 0 var(--line, rgba(127,127,127,.3)); }\n.vp-scroll .vp-names td:first-child, .vp-scroll .vp-names th:first-child { padding-left: 12px; }\n.vp-dnsroot { display: flex; flex-direction: column; gap: 14px; margin: 0 0 18px; }\n.vp-dnsroot .vp-sum { margin: 0; }\n.vp-big { font-size: 1.25em; }\n.vp-h5 { display: flex; align-items: center; gap: 10px; margin: 14px 0 8px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); }\n.vp-sum > .vp-h5:first-child { margin-top: 0; }\n.vp-mini { font-size: .8em !important; padding: 2px 10px !important; min-height: 0 !important; height: auto !important; text-transform: none; letter-spacing: 0; }\n.vp-pending { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: .85em; color: var(--warn, #d29922); background: color-mix(in srgb, var(--warn, #d29922) 12%, transparent); }\n.vp-grid2 { display: grid; grid-template-columns: minmax(260px, 1fr) minmax(320px, 1.6fr); gap: 4px 28px; }\n@media (max-width: 900px) { .vp-grid2 { grid-template-columns: 1fr; } }\n.vp-hrow { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: .9em; border-bottom: 1px solid color-mix(in srgb, var(--line, rgba(127,127,127,.3)) 60%, transparent); }\n.vp-hnote { margin-top: 6px; }\n.vp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: 0 0 auto; }\n.vp-on { background: var(--ok, #3fb950); }\n.vp-bad { background: var(--err, #e5534b); }\n.vp-errt { color: var(--err, #e5534b); }\n.vp-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }\n.vp-tile { display: flex; flex-direction: column; padding: 8px 12px; border-radius: 10px; background: color-mix(in srgb, var(--text-3, #888) 9%, transparent); }\n.vp-tile b { font-size: 1.35em; }\n.vp-tile span { font-size: .85em; }\n.vp-t-warn b { color: var(--warn, #d29922); }\n.vp-tops { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 18px; margin-top: 12px; }\n@media (max-width: 1100px) { .vp-tops, .vp-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }\n.vp-top-h { font-size: .75em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); margin-bottom: 4px; }\n.vp-top-r { display: flex; gap: 8px; font-size: .85em; padding: 2px 0; }\n.vp-ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }\n.vp-brk { overflow-wrap: anywhere; }\n.vp-nowrap { white-space: nowrap; }\n.vp-dmstat { margin-top: 10px; }\n.vp-qscroll { max-height: 45vh; }\n.vp-qt td { padding-top: 5px !important; padding-bottom: 5px !important; }\n.vp-qt td:first-child, .vp-qt th:first-child { padding-left: 12px; }\ntr.vp-qblk td { background: color-mix(in srgb, var(--err, #e5534b) 7%, transparent); }\n.vp-chk { display: inline-flex; align-items: center; gap: 4px; font-size: .9em; }\n.vp-soft td { vertical-align: middle; }\n.vp-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; }\n.vp-choice { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.3)); cursor: pointer; }\n.vp-choice input { margin-top: 3px; }\n.vp-choice.vp-sel { border-color: color-mix(in srgb, var(--accent, #c6e84a) 60%, transparent); background: color-mix(in srgb, var(--accent, #c6e84a) 6%, transparent); }\n.vp-choice.vp-dis { opacity: .6; cursor: default; }\n.vp-srvbox { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; max-width: 420px; }\n.vp-srv { font-family: var(--v-mono, monospace); width: 100%; }\n.vp-actbar { margin-top: 12px; }\n.vp-plan { margin-top: 8px; }\n.vp-changes { margin: 4px 0 0 18px; }\n.vp-sec-h { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 0 0 10px; }\n.vp-sec-h strong { font-size: 1.05em; }\n.vp-ml { margin-left: 8px; }\n.vp-on-btn { border-color: var(--err, #e5534b) !important; color: var(--err, #e5534b) !important; }\n.vp-blk { color: var(--warn, #d29922); font-size: .85em; }\n.vp-off-node { opacity: .55; border-style: dashed; }\n.vp-b-mut { color: var(--text-3, #888); background: color-mix(in srgb, var(--text-3, #888) 14%, transparent); }\n.vp-off { background: var(--text-3, #888); opacity: .5; }\n.vp-mt { margin-top: 6px; }\n.vp-log { max-height: 220px; overflow: auto; font-size: .78em; margin: 6px 0 0; padding: 6px 8px; border-radius: 8px; background: color-mix(in srgb, var(--text-3, #888) 9%, transparent); white-space: pre-wrap; }";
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

const callHostHints=rpc.declare({object:'luci-rpc',method:'getHostHints',expect:{'':{}}});function validateHostname(sid,s){if(!s)return true;if(s.length>256)
return _('Expecting: %s').format(_('valid hostname'));const labels=s.replace(/^\*?\.?|\.$/g,'').split(/\./);for(const label of labels){if(!label.match(/^[a-z0-9_](?:[a-z0-9-]{0,61}[a-z0-9])?$/i))
return _('Expecting: %s').format(_('valid hostname'));}
return true;}
function validateAddressList(sid,s){if(!s)return true;const m=s.match(/^\/(.+)\/$/);const names=m?m[1].split(/\//):[s];for(const name of names){const res=validateHostname(sid,name);if(res!==true)
return res;}
return true;}
function validateServerSpec(sid,s){if(!s)return true;let m=s.match(/^(\/.*\/)?(.*)$/);if(!m)
return _('Expecting: %s').format(_('valid hostname'));if(m[1]!='//'&&m[1]!='/#/'){const res=validateAddressList(sid,m[1]);if(res!==true)
return res;}
if(m[2]==''||m[2]=='#')
return true;m=m[2].match(/^([0-9a-f:.]+)(?:%[^#@]+)?(?:#(\d+))?(?:@([0-9a-f:.]+)(?:@[^#]+)?(?:#(\d+))?)?$/);if(!m)
return _('Expecting: %s').format(_('valid IP address'));if(validation.parseIPv4(m[1])){if(m[3]!=null&&!validation.parseIPv4(m[3]))
return _('Expecting: %s').format(_('valid IPv4 address'));}
else if(validation.parseIPv6(m[1])){if(m[3]!=null&&!validation.parseIPv6(m[3]))
return _('Expecting: %s').format(_('valid IPv6 address'));}
else{return _('Expecting: %s').format(_('valid IP address'));}
if((m[2]!=null&&+m[2]>65535)||(m[4]!=null&&+m[4]>65535))
return _('Expecting: %s').format(_('valid port value'));return true;}
return view.extend({load(){return Promise.all([callHostHints(),uci.load('firewall'),L.resolveDefault(fs.exec('/usr/libexec/dns-plus-info'),null).then(function(r){try{return JSON.parse(r.stdout);}catch(e){return {};}})]);},render([hosts,vpFw,vpInfo]){let m,s,o,ss,so,dnss;let noi18nstrings={etc_hosts:'<code>/etc/hosts</code>',localhost_v6:'<code>::1</code>',loopback_slash_8_v4:'<code>127.0.0.0/8</code>',not_found:'<code>Not found</code>',nxdomain:'<code>NXDOMAIN</code>',rfc_1918_link:'<a href="https://www.rfc-editor.org/rfc/rfc1918">RFC1918</a>',rfc_4193_link:'<a href="https://www.rfc-editor.org/rfc/rfc4193">RFC4193</a>',rfc_4291_link:'<a href="https://www.rfc-editor.org/rfc/rfc4291">RFC4291</a>',rfc_6303_link:'<a href="https://www.rfc-editor.org/rfc/rfc6303">RFC6303</a>',reverse_arpa:'<code>*.IN-ADDR.ARPA,*.IP6.ARPA</code>',servers_file_entry01:'<code>server=1.2.3.4</code>',servers_file_entry02:'<code>server=/domain/1.2.3.4</code>',};const recordtypes=['ANY','A','AAAA','ALIAS','CAA','CERT','CNAME','DS','HINFO','HIP','HTTPS','KEY','LOC','MX','NAPTR','NS','OPENPGPKEY','PTR','RP','SIG','SOA','SRV','SSHFP','SVCB','TLSA','TXT','URI',]
function customi18n(template,values){if(!values)
values=noi18nstrings;return template.replace(/\{(\w+)\}/g,(match,key)=>values[key]||match);};m=new form.Map('dhcp',_('DNS'));s=m.section(form.TypedSection,'dnsmasq');s.anonymous=false;s.addremove=true;s.addbtntitle=_('Add server instance','Dnsmasq instance');s.renderContents=function(){const renderTask=form.TypedSection.prototype.renderContents.apply(this,arguments);const sections=this.cfgsections();return Promise.resolve(renderTask).then(function(nodes){if(sections.length<2){nodes.querySelector('#cbi-dhcp-dnsmasq > h3').remove();nodes.querySelector('#cbi-dhcp-dnsmasq > .cbi-section-remove').remove();}
else{nodes.querySelectorAll('#cbi-dhcp-dnsmasq > .cbi-section-remove').forEach(function(div,i){const section=uci.get('dhcp',sections[i]);const hline=div.nextElementSibling;const btn=div.firstElementChild;if(!section||section['.anonymous']){hline.innerText=i?_('Unnamed instance #%d','Dnsmasq instance').format(i+1):_('Default instance','Dnsmasq instance');btn.innerText=i?_('Remove instance #%d','Dnsmasq instance').format(i+1):_('Remove default instance','Dnsmasq instance');}
else{hline.innerText=_('Instance "%q"','Dnsmasq instance').format(section['.name']);btn.innerText=_('Remove instance "%q"','Dnsmasq instance').format(section['.name']);}});}
nodes.querySelector('#cbi-dhcp-dnsmasq > .cbi-section-create input').placeholder=_('New instance name…','Dnsmasq instance');return nodes;});};s.tab('general',_('General'));s.tab('dnsrecords',_('Local names'));s.tab('forward',_('Forwards'));s.tab('cache',_('Cache'));s.tab('devices',_('Devices &amp; Ports'));s.tab('dnssecopt',_('DNSSEC'));s.tab('filteropts',_('Filter'));s.tab('limits',_('Limits'));s.tab('logging',_('Log'));s.tab('files',_('Resolv &amp; Hosts Files'));s.tab('ipsets',_('IP Sets'));s.taboption('general',form.Flag,'dns_redirect',_('DNS redirect'),_('Force redirect all local DNS queries to DNSMasq, a.k.a. DNS Hijacking.'));o=s.taboption('general',form.Value,'local',_('Resolve these locally'),_('Never forward these matching domains or subdomains; resolve from DHCP or hosts files only.'));o.placeholder='/internal.example.com/private.example.com/example.org';s.taboption('general',form.Value,'domain',_('Local domain'),_('Local domain suffix appended to DHCP names and hosts file entries.'));s.taboption('general',form.Flag,'expandhosts',_('Expand hosts'),_('Add local domain suffix to names served from hosts files.'));o=s.taboption('general',form.DynamicList,'address',_('Addresses'),_('Resolve specified FQDNs to an IP.')+'<br />'+
customi18n(_('Syntax: {code_syntax}.'),{code_syntax:'<code>/fqdn[/fqdn…]/[ipaddr]</code>'})+'<br />'+
customi18n(_('{example_nx} returns {nxdomain}.','hint: <code>/example.com/</code> returns <code>NXDOMAIN</code>.'),{example_nx:'<code>/example.com/</code>',nxdomain:'<code>NXDOMAIN</code>'})+'<br />'+
customi18n(_('{any_domain} matches any domain (and returns {nxdomain}).','hint: <code>/#/</code> matches any domain (and returns NXDOMAIN).'),{any_domain:'<code>/#/</code>',nxdomain:'<code>NXDOMAIN</code>'})+'<br />'+
customi18n(_('{example_null} returns {null_addr} addresses ({null_ipv4}, {null_ipv6}) for {example_com} and its subdomains.','hint: <code>/example.com/#</code> returns NULL addresses (<code>0.0.0.0</code>, <code>::</code>) for example.com and its subdomains.'),{example_null:'<code>/example.com/#</code>',null_addr:'<code>NULL</code>',null_ipv4:'<code>0.0.0.0</code>',null_ipv6:'<code>::</code>',example_com:'<code>example.com</code>',}));o.optional=true;o.placeholder='/router.local/router.lan/192.168.0.1';o=s.taboption('general',form.Flag,'allservers',_('All servers'),_('Query all available upstream resolvers.')+' '+_('First answer wins.'));o.optional=true;o=s.taboption('cache',form.MultiValue,'cache_rr',_('Cache arbitrary RR'),_('By default, dnsmasq caches A, AAAA, CNAME and SRV DNS record types.')+'<br/>'+
_('This option adds additional record types to the cache.'));o.optional=true;o.create=true;o.multiple=true;o.display_size=5;recordtypes.forEach(r=>{o.value(r);});o=s.taboption('devices',form.Flag,'nonwildcard',_('Non-wildcard'),_('Bind only to configured interface addresses, instead of the wildcard address.'));o.default=o.enabled;o.optional=false;o.rmempty=true;o=s.taboption('devices',widgets.NetworkSelect,'interface',_('Listen interfaces'),_('Listen only on the specified interfaces, and loopback if not excluded explicitly.'));o.multiple=true;o.nocreate=true;o=s.taboption('devices',widgets.IPSelect,'listen_address',_('Listen addresses'),_('Listen only on the specified addresses.'));o.multiple=true;o=s.taboption('devices',widgets.NetworkSelect,'notinterface',_('Exclude interfaces'),_('Do not listen on the specified interfaces.'));o.loopback=true;o.multiple=true;o.nocreate=true;o=s.taboption('devices',form.Value,'port',_('DNS server port'),_('Listening port for inbound DNS queries.'));o.optional=true;o.datatype='port';o.placeholder=53;o=s.taboption('devices',form.Value,'queryport',_('DNS query port'),_('Fixed source port for outbound DNS queries.'));o.optional=true;o.datatype='port';o.placeholder=_('any');o=s.taboption('devices',form.Value,'minport',_('Minimum source port #'),_('Min valid value %s.').format('<code>1024</code>')+' '+_('Useful for systems behind firewalls.'));o.optional=true;o.datatype='port';o.placeholder=1024;o.depends('queryport','');o=s.taboption('devices',form.Value,'maxport',_('Maximum source port #'),_('Max valid value %s.').format('<code>65535</code>')+' '+_('Useful for systems behind firewalls.'));o.optional=true;o.datatype='port';o.placeholder=50000;o.depends('queryport','');o=s.taboption('dnsrecords',form.SectionValue,'__dnsrecords__',form.TypedSection,'__dnsrecords__');dnss=o.subsection;dnss.anonymous=true;dnss.cfgsections=function(){return['__dnsrecords__']};dnss.tab('hosts',_('Hostnames'));dnss.tab('srvhosts',_('SRV'));dnss.tab('mxhosts',_('MX'));dnss.tab('cnamehosts',_('CNAME'));dnss.tab('dnsrr',_('DNS-RR'));o=dnss.taboption('srvhosts',form.SectionValue,'__srvhosts__',form.TableSection,'srvhost',null,_('Bind service records to a domain name: specify the location of services. See <a href="%s">RFC2782</a>.').format('https://datatracker.ietf.org/doc/html/rfc2782')
+'<br />'+_('_service: _sip, _ldap, _imap, _stun, _xmpp-client, … . (Note: while _http is possible, no browsers support SRV records.)')
+'<br />'+_('_proto: _tcp, _udp, _sctp, _quic, … .')
+'<br />'+_('You may add multiple records for the same Target.')
+'<br />'+_('Larger weights (of the same prio) are given a proportionately higher probability of being selected.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;so=ss.option(form.Value,'srv',_('SRV'),_('Syntax:')+' '+'<code>_service._proto.example.com.</code>');so.rmempty=false;so.datatype='hostname';so.placeholder='_sip._tcp.example.com.';so=ss.option(form.Value,'target',_('Target'),_('CNAME or fqdn'));so.rmempty=false;so.datatype='hostname';so.placeholder='sip.example.com.';so=ss.option(form.Value,'port',_('Port'));so.rmempty=false;so.datatype='port';so.placeholder='5060';so=ss.option(form.Value,'class',_('Priority'),_('Ordinal: lower comes first.'));so.rmempty=true;so.datatype='range(0,65535)';so.placeholder='10';so=ss.option(form.Value,'weight',_('Weight'));so.rmempty=true;so.datatype='range(0,65535)';so.placeholder='50';o=dnss.taboption('mxhosts',form.SectionValue,'__mxhosts__',form.TableSection,'mxhost',null,_('Bind service records to a domain name: specify the location of services.')
+'<br />'+_('You may add multiple records for the same domain.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;ss.nodescriptions=true;so=ss.option(form.Value,'domain',_('Domain'));so.rmempty=false;so.datatype='hostname';so.placeholder='example.com.';so=ss.option(form.Value,'relay',_('Relay'));so.rmempty=false;so.datatype='hostname';so.placeholder='relay.example.com.';so=ss.option(form.Value,'pref',_('Priority'),_('Ordinal: lower comes first.'));so.rmempty=true;so.datatype='range(0,65535)';so.placeholder='0';o=dnss.taboption('cnamehosts',form.SectionValue,'__cname__',form.TableSection,'cname',null,_('Set an alias for a hostname.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;ss.nodescriptions=true;so=ss.option(form.Value,'cname',_('Domain'));so.rmempty=false;so.validate=validateHostname;so.placeholder='www.example.com.';so=ss.option(form.Value,'target',_('Target'));so.rmempty=false;so.datatype='hostname';so.placeholder='example.com.';o=dnss.taboption('hosts',form.SectionValue,'__hosts__',form.GridSection,'domain',null,_('Hostnames are used to bind a domain name to an IP address. This setting is redundant for hostnames already configured with static leases, but it can be useful to rebind an FQDN.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;so=ss.option(form.Value,'name',_('Hostname'));so.rmempty=false;so.datatype='hostname';so=ss.option(form.Value,'ip',_('IP address'));so.rmempty=false;so.datatype='ipaddr("nomask")';so=ss.option(form.Value,'comments',_('Comments'));so.rmempty=true;const ipaddrs={};Object.keys(hosts).forEach(function(mac){for(const addr of L.toArray(hosts[mac].ipaddrs||hosts[mac].ipv4))
ipaddrs[addr]=hosts[mac].name||mac;});L.sortedKeys(ipaddrs,null,'addr').forEach(function(ipv4){so.value(ipv4,'%s (%s)'.format(ipv4,ipaddrs[ipv4]));});o=dnss.taboption('dnsrr',form.SectionValue,'__dnsrr__',form.GridSection,'dnsrr',null,_('Set an arbitrary resource record (RR) type.')+'<br/>'+
_('Hexdata is automatically en/decoded on save and load'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;ss.nodescriptions=true;function hexdecodeload(section_id){let value=uci.get('dhcp',section_id,'hexdata')||'';value=value.replace(/[\s:]/g,'');let decodedString='';for(let i=0;i<value.length;i+=2){decodedString+=String.fromCharCode(parseInt(value.substr(i,2),16));}
return decodedString;}
function hexencodesave(section,value){if(!value||value.length===0){uci.unset('dhcp',section,'hexdata');return;}
const encodedArr=value.split('').map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');uci.set('dhcp',section,this.option,encodedArr);}
so=ss.option(form.Value,'rrname',_('Resource Record Name'));so.rmempty=false;so.datatype='hostname';so.placeholder='svcb.example.com.';so=ss.option(form.Value,'rrnumber',_('Resource Record Number'));so.rmempty=false;so.datatype='uinteger';so.placeholder='64';so=ss.option(form.Value,'_hexdata',_('Raw Data'));so.rmempty=true;so.datatype='string';so.placeholder='free-form string';so.load=hexdecodeload;so.write=hexencodesave;so.modalonly=true;so.depends({rrnumber:'65','!reverse':true});so=ss.option(form.DummyValue,'hexdata',_('Hex Data'));so.width='50%';so.rawhtml=true;so.load=function(section_id){let hexdata=uci.get('dhcp',section_id,'hexdata')||'';hexdata=hexdata.replace(/[:]/g,'');return hexdata.replace(/(.{2})/g,'$1 ');};function writetype65(section_id,value){let rrnum=uci.get('dhcp',section_id,'rrnumber');if(rrnum!=='65')return;let priority=parseInt(this.section.formvalue(section_id,'_svc_priority'),10);let target=this.section.formvalue(section_id,'_svc_target')||'.';let params=value.trim().split('\n').map(l=>l.trim()).filter(Boolean);const hex=drh.buildSvcbHex(priority,target,params);uci.set('dhcp',section_id,'hexdata',hex);};function loadtype65(section_id){let rrnum=uci.get('dhcp',section_id,'rrnumber');if(rrnum!=='65')return null;let hexdata=uci.get('dhcp',section_id,'hexdata');return drh.parseSvcbHex(hexdata);};so=ss.option(form.Value,'_svc_priority',_('Svc Priority'));so.placeholder=1;so.datatype='and(uinteger,min(0),max(65535))'
so.modalonly=true;so.depends({rrnumber:'65'});so.write=writetype65;so.load=function(section_id){const parsed=loadtype65(section_id);return parsed?.priority?.toString()||'';};so=ss.option(form.Value,'_svc_target',_('Svc Target'));so.placeholder='svc.example.com.';so.dataype='hostname';so.modalonly=true;so.depends({rrnumber:'65'});so.write=writetype65;so.load=function(section_id){const parsed=loadtype65(section_id);return parsed?.target||'';};so=ss.option(form.TextValue,'_svc_params',_('Svc Parameters'));so.placeholder='alpn=h2,h3\nipv4hint=192.0.2.1,192.0.2.2\nipv6hint=2001:db8::1,2001:db8::2\nport=8000';so.modalonly=true;so.rows=4;so.depends({rrnumber:'65'});so.write=writetype65;so.load=function(section_id){const parsed=loadtype65(section_id);return parsed?.params?.join('\n')||'';};if(L.hasSystemFeature('dnsmasq','dnssec')){o=s.taboption('dnssecopt',form.Flag,'dnssec',_('DNSSEC'),_('Validate DNS replies and cache DNSSEC data, requires upstream to support DNSSEC.'));o.optional=true;o=s.taboption('dnssecopt',form.Flag,'dnsseccheckunsigned',_('DNSSEC check unsigned'),_('Verify unsigned domain responses really come from unsigned domains.'));o.default=o.enabled;o.optional=true;}
s.taboption('filteropts',form.Flag,'domainneeded',_('Domain required'),_('Never forward DNS queries which lack dots or domain parts.')+'<br />'+
customi18n(_('Names not in {etc_hosts} are answered {not_found}.')));o=s.taboption('filteropts',form.Flag,'rebind_protection',_('Rebind protection'),customi18n(_('Discard upstream responses containing {rfc_1918_link} addresses.'))+'<br />'+
customi18n(_('Discard also upstream responses containing {rfc_4193_link}, Link-Local and private IPv4-Mapped {rfc_4291_link} IPv6 Addresses.')));o.rmempty=false;o=s.taboption('filteropts',form.Flag,'rebind_localhost',_('Allow localhost'),customi18n(_('Exempt {loopback_slash_8_v4} and {localhost_v6} from rebinding checks, e.g. for <abbr title="Real-time Block List">RBL</abbr> services.')));o.depends('rebind_protection','1');o=s.taboption('filteropts',form.DynamicList,'rebind_domain',_('Domain whitelist'),customi18n(_('List of domains to allow {rfc_1918_link} responses for.')));o.depends('rebind_protection','1');o.optional=true;o.placeholder='ihost.netflix.com';o.validate=validateAddressList;o=s.taboption('filteropts',form.Flag,'localservice',_('Local service only'),_('Accept DNS queries only from hosts whose address is on a local subnet.'));o.optional=false;o.rmempty=false;o=s.taboption('filteropts',form.Flag,'boguspriv',_('Filter private'),customi18n(_('Reject reverse lookups to {rfc_6303_link} IP ranges ({reverse_arpa}) not in {etc_hosts}.')));o.default=o.enabled;s.taboption('filteropts',form.Flag,'filterwin2k',_('Filter SRV/SOA service discovery'),_('Filters SRV/SOA service discovery, to avoid triggering dial-on-demand links.')+'<br />'+
_('May prevent VoIP or other services from working.'));o=s.taboption('filteropts',form.Flag,'filter_aaaa',_('Filter IPv6 AAAA records'),_('Remove IPv6 addresses from the results and only return IPv4 addresses.')+'<br />'+
_('Can be useful if ISP has IPv6 nameservers but does not provide IPv6 routing.'));o.optional=true;o=s.taboption('filteropts',form.Flag,'filter_a',_('Filter IPv4 A records'),_('Remove IPv4 addresses from the results and only return IPv6 addresses.'));o.optional=true;o=s.taboption('filteropts',form.MultiValue,'filter_rr',_('Filter arbitrary RR'),_('Removes records of the specified type(s) from answers.'));o.optional=true;o.create=true;o.multiple=true;o.display_size=5;recordtypes.forEach(r=>{o.value(r);});s.taboption('filteropts',form.Flag,'localise_queries',_('Localise queries'),customi18n(_('Limit response records (from {etc_hosts}) to those that fall within the subnet of the querying interface.'))+'<br />'+
_('This prevents unreachable IPs in subnets not accessible to you.')+'<br />'+
_('Note: IPv4 only.'));s.taboption('filteropts',form.Flag,'nonegcache',_('No negative cache'),_('Do not cache negative replies, e.g. for non-existent domains.'));o=s.taboption('filteropts',form.DynamicList,'bogusnxdomain',customi18n(_('IPs to override with {nxdomain}')),customi18n(_('Transform replies which contain the specified addresses or subnets into {nxdomain} responses.')));o.optional=true;o.placeholder='64.94.110.11';o=s.taboption('forward',form.DynamicList,'server',_('DNS Forwards'),_('Forward specific domain queries to specific upstream servers.'));o.optional=true;o.placeholder='/*.example.org/10.1.2.3';o.validate=validateServerSpec;o=s.taboption('forward',form.Value,'serversfile',_('Additional servers file'),customi18n(_('File listing upstream resolvers, optionally domain-specific, e.g. {servers_file_entry01}, {servers_file_entry02}.')));o.placeholder='/etc/dnsmasq.servers';o=s.taboption('forward',form.Value,'addmac',_('Add requestor MAC'),_('Add the MAC address of the requestor to DNS queries which are forwarded upstream.')+' '+'<br />'+
_('%s uses the default MAC address format encoding').format('<code>enabled</code>')+' '+'<br />'+
_('%s uses an alternative encoding of the MAC as base64').format('<code>base64</code>')+' '+'<br />'+
_('%s uses a human-readable encoding of hex-and-colons').format('<code>text</code>'));o.optional=true;o.value('',_('off'));o.value('1',_('enabled (default)'));o.value('base64');o.value('text');s.taboption('forward',form.Flag,'stripmac',_('Remove MAC address before forwarding query'),_('Remove any MAC address information already in downstream queries before forwarding upstream.'));o=s.taboption('forward',form.Value,'addsubnet',_('Add subnet address to forwards'),_('Add a subnet address to the DNS queries which are forwarded upstream, leaving this value empty disables the feature.')+' '+
_('If an address is specified in the flag, it will be used, otherwise, the address of the requestor will be used.')+' '+
_('The amount of the address forwarded depends on the prefix length parameter: 32 (128 for IPv6) forwards the whole address, zero forwards none of it but still marks the request so that no upstream nameserver will add client address information either.')+' '+'<br />'+
_('The default (%s) is zero for both IPv4 and IPv6.').format('<code>0,0</code>')+' '+'<br />'+
_('%s adds the /24 and /96 subnets of the requestor for IPv4 and IPv6 requestors, respectively.').format('<code>24,96</code>')+' '+'<br />'+
_('%s adds 1.2.3.0/24 for IPv4 requestors and ::/0 for IPv6 requestors.').format('<code>1.2.3.4/24</code>')+' '+'<br />'+
_('%s adds 1.2.3.0/24 for both IPv4 and IPv6 requestors.').format('<code>1.2.3.4/24,1.2.3.4/24</code>'));o.optional=true;s.taboption('forward',form.Flag,'stripsubnet',_('Remove subnet address before forwarding query'),_('Remove any subnet address already present in a downstream query before forwarding it upstream.'));o=s.taboption('limits',form.Value,'ednspacket_max',_('Max. EDNS0 packet size'),_('Maximum allowed size of EDNS0 UDP packets.'));o.optional=true;o.datatype='uinteger';o.placeholder=1280;o=s.taboption('limits',form.Value,'dnsforwardmax',_('Max. concurrent queries'),_('Maximum allowed number of concurrent DNS queries.'));o.optional=true;o.datatype='uinteger';o.placeholder=150;o=s.taboption('limits',form.Value,'cachesize',_('Size of DNS query cache'),_('Number of cached DNS entries, 10000 is maximum, 0 is no caching.'));o.optional=true;o.datatype='range(0,10000)';o.placeholder=150;o=s.taboption('limits',form.Value,'min_cache_ttl',_('Min cache TTL'),_('Extend short TTL values to the seconds value given when caching them. Use with caution.')+
_(' (Max 1h == 3600)'));o.optional=true;o.placeholder=60;o=s.taboption('limits',form.Value,'max_cache_ttl',_('Max cache TTL'),_('Set a maximum seconds TTL value for entries in the cache.'));o.optional=true;o.placeholder=3600;o=s.taboption('logging',form.Flag,'logqueries',_('Log queries'),_('Write received DNS queries to syslog.')+' '+_('Dump cache on SIGUSR1, include requesting IP.'));o.optional=true;o=s.taboption('logging',form.Value,'logfacility',_('Log facility'),_('Set log class/facility for syslog entries.'));o.optional=true;o.value('KERN');o.value('USER');o.value('MAIL');o.value('DAEMON');o.value('AUTH');o.value('LPR');o.value('NEWS');o.value('UUCP');o.value('CRON');o.value('LOCAL0');o.value('LOCAL1');o.value('LOCAL2');o.value('LOCAL3');o.value('LOCAL4');o.value('LOCAL5');o.value('LOCAL6');o.value('LOCAL7');o.value('-',_('stderr'));o=s.taboption('files',form.Flag,'noresolv',_('Ignore resolv file'));o.optional=true;o=s.taboption('files',form.Value,'resolvfile',_('Resolv file'),_('File with upstream resolvers.'));o.depends('noresolv','0');o.placeholder='/tmp/resolv.conf.d/resolv.conf.auto';o.optional=true;o=s.taboption('files',form.Flag,'strictorder',_('Strict order'),_('Query upstream resolvers in the order they appear in the resolv file.'));o.optional=true;o=s.taboption('files',form.Flag,'ignore_hosts_dir',_('Ignore hosts files directory'),_('On: use instance specific hosts file only')+'<br/>'+
_('Off: use all files in the directory including the instance specific hosts file'));o.optional=true;o=s.taboption('files',form.Flag,'nohosts',customi18n(_('Ignore {etc_hosts} file')));o.optional=true;o=s.taboption('files',form.DynamicList,'addnhosts',_('Additional hosts files'));o.optional=true;o.placeholder='/etc/dnsmasq.hosts';o=s.taboption('ipsets',form.SectionValue,'__ipsets__',form.GridSection,'ipset',null,_('List of IP sets to populate with the IPs of DNS lookup results of the FQDNs also specified here.')+'<br />'+
_('The netfilter components below are only regarded when running fw4.'));ss=o.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;ss.rowcolors=true;ss.nodescriptions=true;ss.modaltitle=_('Edit IP set');so=ss.option(form.DynamicList,'name',_('Name of the set'));uci.sections('firewall','ipset',function(s){if(typeof(s.name)=='string')
so.value(s.name,s.comment?'%s (%s)'.format(s.name,s.comment):s.name);});so.rmempty=false;so.editable=false;so.datatype='string';so=ss.option(form.DynamicList,'domain',_('FQDN'));so.rmempty=false;so.editable=false;so.datatype='hostname';so=ss.option(form.Value,'table',_('Netfilter table name'),_('Defaults to fw4.'));so.editable=false;so.placeholder='fw4';so.rmempty=true;so=ss.option(form.ListValue,'table_family',_('Table IP family'),_('Defaults to IPv4+6.')+' '+_('Can be hinted by adding 4 or 6 to the name.')+'<br />'+
_('Adding an IPv6 to an IPv4 set and vice-versa silently fails.'));so.editable=false;so.rmempty=true;so.value('inet',_('IPv4+6'));so.value('ip',_('IPv4'));so.value('ip6',_('IPv6'));return m.render().then(function(n){vpDns.attach(n,vpInfo,hosts);return n;});}});