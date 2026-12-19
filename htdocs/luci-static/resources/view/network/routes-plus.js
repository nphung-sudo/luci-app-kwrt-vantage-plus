'use strict';'require view';'require fs';'require uci';'require form';'require network';'require tools.widgets as widgets';'require tools.network as nettools';'require dom';
/* kwrt-vantage-plus: helpers for the Routing page (routes-plus).
   Shows the routes and rules the system already uses (interfaces, Internet, Tailscale), explains when a static
   route is needed, and checks your own static routes. Read-only: edits still go through the stock form. */
const vpRt={
	css:".vp-rt h3 { margin: 0 0 6px; }\n.vp-rt h5, .vp-sysrules h5 { margin: 16px 0 6px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); }\n.vp-ov { padding: 14px 18px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 8px; }\n.vp-muted { color: var(--text-3, #888); }\n.vp-sm { font-size: .85em; }\n.vp-mono { font-family: var(--v-mono, monospace); font-size: .9em; }\n.vp-scroll { overflow-x: auto; }\ntable.vp-tbl { width: 100%; border-collapse: collapse; font-size: .9em; }\ntable.vp-tbl th { text-align: left; font-size: .78em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; padding: 4px 8px; border-bottom: 1px solid var(--line, rgba(127,127,127,.3)); }\ntable.vp-tbl td { padding: 5px 8px; border-bottom: 1px solid var(--line, rgba(127,127,127,.15)); vertical-align: top; }\ntr.vp-def td { font-weight: 600; }\n.vp-badge { padding: 1px 8px; border-radius: 999px; font-size: .78em; font-weight: 600; white-space: nowrap; }\n.vp-o-sys { color: var(--text-2, #aaa); background: color-mix(in srgb, var(--text-3, #888) 14%, transparent); }\n.vp-o-ts { color: #6cb6ff; background: color-mix(in srgb, #6cb6ff 14%, transparent); }\n.vp-o-mine { color: var(--accent, #c6e02a); background: color-mix(in srgb, var(--accent, #c6e02a) 14%, transparent); }\n.vp-note { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; font-size: .88em; border: 1px solid var(--line, rgba(127,127,127,.3)); color: var(--text-2, #aaa); line-height: 1.45; }\n.vp-sysrules { margin: 8px 0 4px; }\n.vp-iss { font-size: .88em; line-height: 1.35; }\n.vp-iss.vp-warn { color: var(--warn, #d29922); }\n.vp-iss.vp-err { color: var(--err, #e5534b); }\ntr.vp-iss-row td { padding: 0 12px 10px !important; border-top: 0 !important; }\ntr.vp-dim > td:not(.cbi-section-actions) { opacity: .5; }",
	r4:[],ru4:[],nets:[],peer:{},v6:false,
	load(){
		const self=this;
		return Promise.all([
			L.resolveDefault(fs.exec('/sbin/ip',['-4','route','show','table','all']),{}),
			L.resolveDefault(fs.exec('/sbin/ip',['-4','rule','show']),{}),
			L.resolveDefault(network.getNetworks(),[]),
			L.resolveDefault(fs.exec_direct('/usr/libexec/luci-peeraddr'),'')
		]).then(function(r){
			self.r4=String((r[0]||{}).stdout||'').split('\n').map(L.bind(self.parseRoute,self)).filter(function(x){return x;});
			self.ru4=String((r[1]||{}).stdout||'').split('\n').map(function(l){const m=l.match(/^(\d+):\s+(.*)$/);return m?{prio:+m[1],text:m[2].trim()}:null;}).filter(function(x){return x;});
			self.nets=r[2]||[];
			try{self.peer=JSON.parse(r[3])||{};}catch(e){self.peer={};}
			self.v6=self.nets.some(function(n){return n.getGateway6Addr&&!!n.getGateway6Addr();});
		});
	},
	parseRoute(l){
		l=l.trim();if(!l)return null;
		const w=l.split(/\s+/);
		if(/^(local|broadcast|multicast|anycast|unreachable|prohibit|blackhole|throw)$/.test(w[0]))return null;
		const o={dest:w[0],via:null,dev:null,table:'main',proto:null,src:null,metric:null};
		for(let i=1;i<w.length;i++){
			if(w[i]=='via')o.via=w[++i];else if(w[i]=='dev')o.dev=w[++i];else if(w[i]=='table')o.table=w[++i];
			else if(w[i]=='proto')o.proto=w[++i];else if(w[i]=='src')o.src=w[++i];else if(w[i]=='metric')o.metric=w[++i];
		}
		if(o.table=='local')return null;
		return o;
	},
	ip2n(ip){const p=String(ip).split('.');if(p.length!=4||p.some(function(x){return !/^\d+$/.test(x)||+x>255;}))return null;return ((+p[0]<<24)>>>0)+(+p[1]<<16)+(+p[2]<<8)+(+p[3]);},
	cidr(s,mask){
		s=String(s||'').trim();if(s=='default')s='0.0.0.0/0';
		let a=s,m=32;const i=s.indexOf('/');
		if(i>=0){a=s.slice(0,i);const mm=s.slice(i+1);m=/^\d+$/.test(mm)?+mm:this.maskLen(mm);}
		else if(mask)m=this.maskLen(mask);
		const n=this.ip2n(a);if(n==null||m==null||m<0||m>32)return null;
		const mk=m?(~0<<(32-m))>>>0:0;return {net:(n&mk)>>>0,len:m,mask:mk};
	},
	maskLen(mk){const n=this.ip2n(mk);if(n==null)return null;let c=0,x=n;while(x&0x80000000){c++;x=(x<<1)>>>0;}return c;},
	overlap(a,b){const m=Math.min(a.len,b.len),mk=m?(~0<<(32-m))>>>0:0;return ((a.net&mk)>>>0)==((b.net&mk)>>>0);},
	contains(c,ip){const n=this.ip2n(ip);return n!=null&&((n&c.mask)>>>0)==c.net;},
	ifOfDev(dev){
		for(const n of this.nets){const d=n.getL3Device()||n.getDevice();if(d&&d.getName()==dev)return n.getName();}
		return null;
	},
	tableName(t){return t=='main'||t=='254'?_('main'):(t=='52'?_('52 (Tailscale)'):t);},
	/* local networks: [{name, cidr}] */
	locals(){
		const self=this,out=[];
		this.nets.forEach(function(n){n.getIPAddrs().forEach(function(a){const c=self.cidr(a);if(c&&c.len<32)out.push({name:n.getName(),c:c});});});
		out.push({name:'Tailscale',c:this.cidr('100.64.0.0/10')});
		return out;
	},
	origin(r){
		const ifn=r.dev?this.ifOfDev(r.dev):null;
		if(r.table=='52'||/^tailscale|^ts/.test(r.dev||''))return _('Tailscale');
		if(r.dest=='default')return _('Internet via %s').format(ifn||r.dev);
		if(r.proto=='kernel')return r.dest.indexOf('/')<0?_('link peer of %s').format(ifn||r.dev):_('network of %s').format(ifn||r.dev);
		if(this.mine(r))return _('your static route');
		return ifn?_('interface %s').format(ifn):(r.proto||'-');
	},
	mine(r){
		const self=this,c=this.cidr(r.dest);
		return uci.sections('network','route').some(function(s){const t=self.cidr(s.target,s.netmask);return s.disabled!='1'&&t&&c&&t.net==c.net&&t.len==c.len;});
	},
	via(){return (this.peer||{}).remote_addr||'';},

	/* ---- top box ---- */
	overview(){
		const self=this,rows=[],ts=this.r4.filter(function(r){return r.table=='52';}),other=this.r4.filter(function(r){return r.table!='52';});
		other.forEach(function(r){
			rows.push(E('tr',{'class':r.dest=='default'?'vp-def':''},[
				E('td',{'class':'vp-mono'},r.dest=='default'?_('everything else (default)'):r.dest),
				E('td',{'class':'vp-mono'},r.via||_('direct')),
				E('td',{},(r.dev&&self.ifOfDev(r.dev))||r.dev||'-'),
				E('td',{},self.tableName(r.table)),
				E('td',{},E('span',{'class':'vp-badge vp-o-'+(self.mine(r)?'mine':(r.table=='52'?'ts':'sys'))},self.origin(r)))
			]));
		});
		if(ts.length)rows.push(E('tr',{},[
			E('td',{'class':'vp-mono','title':ts.map(function(r){return r.dest;}).join('\n')},_('%d Tailscale addresses').format(ts.length)),
			E('td',{'class':'vp-mono'},_('direct')),E('td',{},'tailscale0'),E('td',{},self.tableName('52')),
			E('td',{},E('span',{'class':'vp-badge vp-o-ts'},_('Tailscale')))
		]));
		return E('div',{'class':'cbi-section vp-rt vp-ov'},[
			E('h3',{},_('Routes in use now')),
			E('div',{'class':'vp-muted vp-sm'},_('Created by the system: one for each local network, the Internet route from the Internet interface and Tailscale\'s own table. You do not add these by hand.')),
			E('div',{'class':'vp-scroll'},E('table',{'class':'vp-tbl'},[
				E('tr',{},[_('Destination'),_('Gateway'),_('Interface'),_('Table'),_('Created by')].map(function(h){return E('th',{},h);}))
			].concat(rows))),
			E('div',{'class':'vp-muted vp-sm'},[_('Full live table with IPv6: '),E('a',{'href':L.url('admin/status/routes')},_('Status → Routing')),'.'])
		]);
	},

	/* ---- notes per tab ---- */
	notes(){
		return {
			'#cbi-network-route':_('You only need a static route to reach a network that sits behind another router in your home, e.g. target 192.168.1.0/24, gateway 10.0.0.2 (that router\'s address on lan). Gateway must be an address inside one of your local networks. Metric: lower wins when two routes match. Table: leave empty (main) unless a rule points elsewhere.'),
			'#cbi-network-route6':this.v6?_('IPv6 routes, same idea as IPv4.'):_('IPv6 is off on the Internet side, so IPv6 routes are not used now.'),
			'#cbi-network-rule':_('Rules choose which routing table a packet uses (by source, incoming interface, mark…). Most homes need none. The rules the system already has are listed below; do not add copies.'),
			'#cbi-network-rule6':this.v6?_('IPv6 rules, same idea as IPv4.'):_('IPv6 is off on the Internet side, so IPv6 rules are not used now.')
		};
	},
	ruleInfo(r){
		const t=r.text;
		if(r.prio==0)return _('local addresses of the router (built in)');
		if(r.prio==32766)return _('normal routing table main (built in)');
		if(r.prio==32767)return _('table default, normally empty (built in)');
		if(/lookup 52\b/.test(t)||/0x80000\/0xff0000/.test(t))return _('Tailscale');
		return _('added by configuration or a program');
	},
	sysRules(){
		const self=this;
		return E('div',{'class':'vp-sysrules'},[
			E('h5',{},_('Rules the system uses now (read-only)')),
			E('table',{'class':'vp-tbl'},[E('tr',{},[_('Priority'),_('Rule'),_('From')].map(function(h){return E('th',{},h);}))].concat(this.ru4.map(function(r){
				return E('tr',{},[E('td',{'class':'vp-mono'},String(r.prio)),E('td',{'class':'vp-mono'},r.text),E('td',{},self.ruleInfo(r))]);
			})))
		]);
	},

	/* ---- checks on your own static routes ---- */
	issues(s){
		const self=this,w=[],t=this.cidr(s.target,s.netmask),loc=this.locals();
		if(!t)return w;
		if(t.len==0)w.push(['err',_('Target 0.0.0.0/0 competes with the Internet route: all traffic may go this way.')]);
		else loc.forEach(function(l){if(self.overlap(t,l.c)&&!(s.gateway==null&&s.interface==l.name))w.push(['warn',_('Target overlaps %s (%s): devices there may become unreachable.').format(l.name,self.fmt(l.c))]);});
		if(s.gateway&&s.gateway!='0.0.0.0'){
			const g=s.gateway,inLoc=loc.filter(function(l){return self.contains(l.c,g);})[0];
			if(!inLoc&&s.onlink!='1')w.push(['warn',_('Gateway %s is not inside any local network: the route will not work.').format(g)]);
			else if(inLoc&&s.interface&&inLoc.name!=s.interface&&inLoc.name!='Tailscale')w.push(['warn',_('Gateway %s is on %s, but the route is set on %s.').format(g,inLoc.name,s.interface)]);
		}
		const ra=this.via();
		if(ra&&this.contains(t,ra)&&t.len>0)w.push(['warn',_('Your own address %s is inside this target: saving it may cut this page.').format(ra)]);
		return w;
	},
	fmt(c){return [c.net>>>24,(c.net>>>16)&255,(c.net>>>8)&255,c.net&255].join('.')+'/'+c.len;},
	paint(root){
		const self=this;
		if(!root.querySelector('style.vp-rt-css'))root.insertBefore(E('style',{'class':'vp-rt-css'},[this.css]),root.firstChild);
		if(!root.querySelector('.vp-ov')){
			const tabs=root.querySelector('.cbi-tabmenu')||root.querySelector('.cbi-section');
			if(tabs)tabs.parentNode.insertBefore(this.overview(),tabs);
		}
		const n=this.notes();
		Object.keys(n).forEach(function(sel){
			const s=root.querySelector(sel);
			if(s&&!s.querySelector(':scope > .vp-tabnote'))s.insertBefore(E('div',{'class':'vp-note vp-tabnote'},n[sel]),s.firstChild);
		});
		const rs=root.querySelector('#cbi-network-rule');
		if(rs&&!rs.querySelector('.vp-sysrules'))rs.appendChild(this.sysRules());
		const rt=root.querySelector('#cbi-network-route');
		if(rt){
			rt.querySelectorAll('tr.vp-iss-row').forEach(function(x){x.remove();});
			rt.querySelectorAll('.cbi-section-table-row[data-sid]').forEach(function(row){
				const sid=row.getAttribute('data-sid'),s=uci.get('network',sid);if(!s)return;
				row.classList.toggle('vp-dim',s.disabled=='1');
				const w=s.disabled=='1'?[]:self.issues(s);
				if(w.length)row.parentNode.insertBefore(E('tr',{'class':'vp-iss-row'},E('td',{'colspan':row.children.length},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);}))),row.nextSibling);
			});
		}
	},
	attach(root){
		const self=this;let t=null,busy=false;
		this.paint(root);
		new MutationObserver(function(){
			if(busy)return;
			clearTimeout(t);t=setTimeout(function(){busy=true;self.paint(root);setTimeout(function(){busy=false;},0);},80);
		}).observe(root,{childList:true,subtree:true});
		return root;
	}
};

const vpPlusView=view.extend({load(){return Promise.all([network.getDevices(),fs.lines('/etc/iproute2/rt_tables'),vpRt.load()]);},render([netDevs,rtTables]){let m,s,o;rtTables=rtTables.map(function(l){const m=l.trim().match(/^(\d+)\s+(\S+)$/);return m?[+m[1],m[2]]:null;}).filter(function(e){return e&&e[0]>0;});m=new form.Map('network',_('Routing'),_('Routing defines over which interface and gateway a certain host or network can be reached.')+'<br/>'+_('Routes go in routing tables and define the specific path to reach destinations.')+'<br/>'+_('Rules determine which routing table to use, based on conditions like source address or interface.'));m.tabbed=true;for(let family=4;family<=6;family+=2){s=m.section(form.GridSection,(family==6)?'route6':'route',(family==6)?_('Static IPv6 Routes'):_('Static IPv4 Routes'));s.anonymous=true;s.addremove=true;s.sortable=true;s.cloneable=true;s.nodescriptions=true;s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));o=s.taboption('general',widgets.NetworkSelect,'interface',_('Interface'),_('Specifies the logical interface name of the parent (or master) interface this route belongs to'));o.loopback=true;o.nocreate=true;o.rmempty=true;o=s.taboption('general',form.ListValue,'type',_('Route type'),_('Specifies the route type to be created'));o.modalonly=true;o.value('','unicast');o.value('local');o.value('broadcast');o.value('multicast');o.value('unreachable');o.value('prohibit');o.value('blackhole');o.value('anycast');o.value('throw');o=s.taboption('general',form.Value,'target',_('Target'),_('Network address'));o.rmempty=false;o.datatype=(family==6)?'cidr6':'cidr4';o.placeholder=(family==6)?'::/0':'0.0.0.0/0';o.cfgvalue=function(section_id){const section_type=uci.get('network',section_id,'.type');const target=uci.get('network',section_id,'target');const mask=uci.get('network',section_id,'netmask');const v6=(section_type=='route6')?true:false;const bits=mask?network.maskToPrefix(mask,v6):(v6?128:32);if(target){return target.split('/')[1]?target:target+'/'+bits;}}
o.write=function(section_id,formvalue){uci.set('network',section_id,'target',formvalue);uci.unset('network',section_id,'netmask');}
o=s.taboption('general',form.Value,'gateway',_('Gateway'),_('Specifies the network gateway. If omitted, the gateway from the parent interface is taken if any, otherwise creates a link scope route. If set to 0.0.0.0 no gateway will be specified for the route'));o.datatype=(family==6)?'ip6addr("nomask")':'ip4addr("nomask")';o.placeholder=(family==6)?'fe80::1':'192.168.0.1';o=s.taboption('advanced',form.Value,'metric',_('Metric'),_('Ordinal: routes with the lowest metric match first'));o.datatype='uinteger';o.placeholder=0;o.textvalue=function(section_id){return this.cfgvalue(section_id)||E('em',_('auto'));};o=s.taboption('advanced',form.Value,'mtu',_('MTU'),_('Packets exceeding this value may be fragmented'));o.modalonly=true;o.datatype='and(uinteger,range(64,9000))';o.placeholder=1500;o=s.taboption('advanced',form.Value,'table',_('Table'),_('Routing table into which to insert this rule.')+'<br/>'+
_('A numeric table index, or symbol alias declared in %s. Special aliases local (255), main (254) and default (253) are also valid').format('<code>/etc/iproute2/rt_tables</code>')
+'<br/>'+_('Only interfaces using this table (via override) will use this route.'));o.datatype='or(uinteger, string)';for(let rt of rtTables)
o.value(rt[1],'%s (%d)'.format(rt[1],rt[0]));o.textvalue=function(section_id){return this.cfgvalue(section_id)||E('em',_('auto'));};o=s.taboption('advanced',form.Value,'source',_('Source'),_('Specifies the preferred source address when sending to destinations covered by the target')
+'<br/>'+_('This is only used if no default route matches the destination gateway'));o.modalonly=true;o.datatype=(family==6)?'ip6addr':'ip4addr';for(let nd of netDevs){const addrs=(family==6)?nd.getIP6Addrs():nd.getIPAddrs();for(let a of addrs)
o.value(a.split('/')[0]);}
o=s.taboption('advanced',form.Flag,'onlink',_('On-link'),_('When enabled, gateway is on-link even if the gateway does not match any interface prefix'));o.modalonly=true;o.default=o.disabled;o=s.taboption('advanced',form.Flag,'disabled',_('Disable'));o.modalonly=false;o.editable=true;o.default=o.disabled;}
for(let family=4;family<=6;family+=2){s=m.section(form.GridSection,(family==6)?'rule6':'rule',(family==6)?_('IPv6 Rules'):_('IPv4 Rules'));s.anonymous=true;s.addremove=true;s.sortable=true;s.cloneable=true;s.nodescriptions=true;s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));o=s.taboption('general',form.Value,'priority',_('Priority'),_('Execution order of this IP rule: lower numbers go first'));o.datatype='uinteger';o.placeholder=30000;o.textvalue=function(section_id){return this.cfgvalue(section_id)||E('em',_('auto'));};o=s.taboption('general',form.ListValue,'action',_('Rule type'),_('Specifies the rule target routing action'));o.modalonly=true;o.value('','unicast');o.value('unreachable');o.value('prohibit');o.value('blackhole');o.value('throw');o=s.taboption('general',widgets.NetworkSelect,'in',_('Incoming interface'),_('Match traffic from this interface'));o.loopback=true;o.nocreate=true;o=s.taboption('general',form.Value,'src',_('Source'),_('Match traffic from this source subnet (CIDR notation)'));o.datatype=(family==6)?'cidr6':'cidr4';o.placeholder=(family==6)?'::/0':'0.0.0.0/0';o.textvalue=function(section_id){return this.cfgvalue(section_id)||E('em',_('any'));};o=s.taboption('general',form.Value,'ipproto',_('IP Protocol'),_('Match traffic IP protocol type'));o.datatype='range(0,255)';nettools.protocols.forEach(function(p){o.value(p.i,p.d);});o=s.taboption('general',widgets.NetworkSelect,'out',_('Outgoing interface'),_('Match traffic destined to this interface'));o.loopback=true;o.nocreate=true;o=s.taboption('general',form.Value,'dest',_('Destination'),_('Match traffic destined to this subnet (CIDR notation)'));o.datatype=(family==6)?'cidr6':'cidr4';o.placeholder=(family==6)?'::/0':'0.0.0.0/0';o.textvalue=function(section_id){return this.cfgvalue(section_id)||E('em',_('any'));};o=s.taboption('advanced',form.Value,'lookup',_('Table'),_('Routing table to use for traffic matching this rule.')+'<br/>'+
_('A numeric table index, or symbol alias declared in %s. Special aliases local (255), main (254) and default (253) are also valid').format('<code>/etc/iproute2/rt_tables</code>')
+'<br/>'+_('Matched traffic re-targets to an interface using this table.'));o.datatype='or(uinteger, string)';for(let rt of rtTables)
o.value(rt[1],'%s (%d)'.format(rt[1],rt[0]));o=s.taboption('advanced',form.Value,'goto',_('Jump to rule'),_('Jumps to another rule specified by its priority value'));o.modalonly=true;o.datatype='uinteger';o.placeholder=80000;o=s.taboption('advanced',form.Value,'mark',_('Firewall mark'),_('Specifies the fwmark and optionally its mask to match, e.g. 0xFF to match mark 255 or 0x0/0x1 to match any even mark value'));o.modalonly=true;o.datatype='string';o.placeholder='0x1/0xf';o=s.taboption('advanced',form.Value,'sport',_('Source port'),_('Match traffic from this source port (range)'));o.modalonly=true;o.datatype='portrange';o.placeholder='0-65535';o=s.taboption('advanced',form.Value,'dport',_('Destination port'),_('Match traffic from this destination port (range)'));o.modalonly=true;o.datatype='portrange';o.placeholder='0-65535';o=s.taboption('advanced',form.Value,'tos',_('Type of service'),_('Specifies the TOS value to match in IP headers'));o.modalonly=true;o.datatype='uinteger';o.placeholder=10;o=s.taboption('advanced',form.Value,'uidrange',_('User identifier'),_('Specifies an individual UID or range of UIDs to match, e.g. 1000 to match corresponding UID or 1000-1005 to inclusively match all UIDs within the corresponding range'));o.modalonly=true;o.datatype='string';o.placeholder='1000-1005';o=s.taboption('advanced',form.Value,'suppress_prefixlength',_('Prefix suppressor'),_('Reject routing decisions that have a prefix length less than or equal to the specified value')
+'<br/>'+_('Prevents overly broad routes being considered. Setting 16 would consider /17, /24, /28 or more specific routes yet ignore /16, /8, /0 (default) routes'));o.modalonly=true;o.datatype=(family==6)?'ip6prefix':'ip4prefix';o.placeholder=(family==6)?64:24;o=s.taboption('advanced',form.Flag,'invert',_('Invert match'),_('If set, the meaning of the match options is inverted'));o.modalonly=true;o.default=o.disabled;o=s.taboption('advanced',form.Flag,'disabled',_('Disable'));o.modalonly=false;o.editable=true;o.default=o.disabled;}
return m.render().then(function(n){return vpRt.attach(n);});}});
return view.extend({__init__(){return L.Request.get(L.resource('view/network/routes.js')).then(function(r){return r.ok&&r.text().length==8756;},function(){return false;}).then(function(same){return same?new vpPlusView():L.require('view.network.routes');});}});
