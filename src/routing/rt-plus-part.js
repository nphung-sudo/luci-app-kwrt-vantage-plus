/* kwrt-vantage-plus: helpers for the Routing page (routes-plus).
   Shows the routes and rules the system already uses (interfaces, Internet, Tailscale), explains when a static
   route is needed, and checks your own static routes. Read-only: edits still go through the stock form. */
const vpRt={
	css:'@@CSS@@',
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
