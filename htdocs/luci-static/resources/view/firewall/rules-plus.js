'use strict';'require view';'require dom';'require ui';'require rpc';'require uci';'require form';'require firewall as fwmodel';'require tools.firewall as fwtool';'require tools.widgets as widgets';function rule_proto_txt(s,ctHelpers){const f=(uci.get('firewall',s,'family')||'').toLowerCase().replace(/^(?:any|\*)$/,'');const proto=L.toArray(uci.get('firewall',s,'proto')).filter(function(p){return(p!='*'&&p!='any'&&p!='all');}).map(function(p){const pr=fwtool.lookupProto(p);return{num:pr[0],name:pr[1],types:(pr[0]==1||pr[0]==58)?L.toArray(uci.get('firewall',s,'icmp_type')):null};});let m=String(uci.get('firewall',s,'helper')||'').match(/^(!\s*)?(\S+)$/);const h=m?{val:m[0].toUpperCase(),inv:m[1],name:(ctHelpers.filter(function(ctH){return ctH.name.toLowerCase()==m[2].toLowerCase()})[0]||{}).description}:null;m=String(uci.get('firewall',s,'mark')).match(/^(!\s*)?(0x[0-9a-f]{1,8}|[0-9]{1,10})(?:\/(0x[0-9a-f]{1,8}|[0-9]{1,10}))?$/i);const w=m?{val:m[0].toUpperCase().replace(/X/g,'x'),inv:m[1],num:'0x%02X'.format(+m[2]),mask:m[3]?'0x%02X'.format(+m[3]):null}:null;m=String(uci.get('firewall',s,'dscp')).match(/^(!\s*)?(?:(CS[0-7]|BE|AF[1234][123]|EF)|(0x[0-9a-f]{1,2}|[0-9]{1,2}))$/);const d=m?{val:m[0],inv:m[1],name:m[2],num:m[3]?'0x%02X'.format(+m[3]):null}:null;return fwtool.fmt(_('%{src?%{dest?Forwarded:Incoming}:Outgoing} %{ipv6?%{ipv4?<var>IPv4</var> and <var>IPv6</var>:<var>IPv6</var>}:<var>IPv4</var>}%{proto?, protocol %{proto#%{next?, }%{item.types?<var class="cbi-tooltip-container">%{item.name}<span class="cbi-tooltip">ICMP with types %{item.types#%{next?, }<var>%{item}</var>}</span></var>:<var>%{item.name}</var>}}}%{mark?, mark <var%{mark.inv? data-tooltip="Match fwmarks except %{mark.num}%{mark.mask? with mask %{mark.mask}}.":%{mark.mask? data-tooltip="Mask fwmark value with %{mark.mask} before compare."}}>%{mark.val}</var>}%{dscp?, DSCP %{dscp.inv?<var data-tooltip="Match DSCP classifications except %{dscp.num?:%{dscp.name}}">%{dscp.val}</var>:<var>%{dscp.val}</var>}}%{helper?, helper %{helper.inv?<var data-tooltip="Match any helper except &quot;%{helper.name}&quot;">%{helper.val}</var>:<var data-tooltip="%{helper.name}">%{helper.val}</var>}}'),{ipv4:(!f||f=='ipv4'),ipv6:(!f||f=='ipv6'),src:uci.get('firewall',s,'src'),dest:uci.get('firewall',s,'dest'),proto:proto,helper:h,mark:w,dscp:d});}
function rule_src_txt(s,hosts){const z=uci.get('firewall',s,'src');const d=(uci.get('firewall',s,'direction')=='in')?uci.get('firewall',s,'device'):null;return fwtool.fmt(_('From %{src}%{src_device?, interface <var>%{src_device}</var>}%{src_ip?, IP %{src_ip#%{next?, }<var%{item.inv? data-tooltip="Match IP addresses except %{item.val}."}>%{item.ival}</var>}}%{src_port?, port %{src_port#%{next?, }<var%{item.inv? data-tooltip="Match ports except %{item.val}."}>%{item.ival}</var>}}%{src_mac?, MAC %{src_mac#%{next?, }<var%{item.inv? data-tooltip="Match MACs except %{item.val}%{item.hint.name? a.k.a. %{item.hint.name}}.":%{item.hint.name? data-tooltip="%{item.hint.name}"}}>%{item.ival}</var>}}'),{src:E('span',{'class':'zonebadge','style':fwmodel.getZoneColorStyle(z)},[(z=='*')?E('em',_('any zone')):(z?E('strong',z):E('em',_('this device')))]),src_ip:fwtool.map_invert(uci.get('firewall',s,'src_ip'),'toLowerCase'),src_mac:fwtool.map_invert(uci.get('firewall',s,'src_mac'),'toUpperCase').map(function(v){return Object.assign(v,{hint:hosts[v.val]})}),src_port:fwtool.map_invert(uci.get('firewall',s,'src_port')),src_device:d});}
function rule_dest_txt(s){const z=uci.get('firewall',s,'dest');const d=(uci.get('firewall',s,'direction')=='out')?uci.get('firewall',s,'device'):null;return fwtool.fmt(_('To %{dest}%{dest_device?, interface <var>%{dest_device}</var>}%{dest_ip?, IP %{dest_ip#%{next?, }<var%{item.inv? data-tooltip="Match IP addresses except %{item.val}."}>%{item.ival}</var>}}%{dest_port?, port %{dest_port#%{next?, }<var%{item.inv? data-tooltip="Match ports except %{item.val}."}>%{item.ival}</var>}}'),{dest:E('span',{'class':'zonebadge','style':fwmodel.getZoneColorStyle(z)},[(z=='*')?E('em',_('any zone')):(z?E('strong',z):E('em',_('this device')))]),dest_ip:fwtool.map_invert(uci.get('firewall',s,'dest_ip'),'toLowerCase'),dest_port:fwtool.map_invert(uci.get('firewall',s,'dest_port')),dest_device:d});}
function rule_limit_txt(s){const m=String(uci.get('firewall',s,'limit')).match(/^(\d+)\/([smhd])\w*$/i);const l=m?{num:+m[1],unit:({s:_('second'),m:_('minute'),h:_('hour'),d:_('day')})[m[2]],burst:uci.get('firewall',s,'limit_burst')}:null;if(!l)
return'';return fwtool.fmt(_('Limit matching to <var>%{limit.num}</var> packets per <var>%{limit.unit}</var>%{limit.burst? burst <var>%{limit.burst}</var>}'),{limit:l});}
function rule_target_txt(sid,ctHelpers){const t=uci.get('firewall',sid,'target');const h=(uci.get('firewall',sid,'set_helper')||'').toUpperCase();const s={target:t,src:uci.get('firewall',sid,'src'),dest:uci.get('firewall',sid,'dest'),set_helper:h,set_mark:uci.get('firewall',sid,'set_mark'),set_xmark:uci.get('firewall',sid,'set_xmark'),set_dscp:uci.get('firewall',sid,'set_dscp'),helper_name:(ctHelpers.filter(function(ctH){return ctH.name.toUpperCase()==h})[0]||{}).description};switch(t){case'DROP':return fwtool.fmt(_('<var data-tooltip="DROP">Drop</var> %{src?%{dest?forward:input}:output}'),s);case'ACCEPT':return fwtool.fmt(_('<var data-tooltip="ACCEPT">Accept</var> %{src?%{dest?forward:input}:output}'),s);case'REJECT':return fwtool.fmt(_('<var data-tooltip="REJECT">Reject</var> %{src?%{dest?forward:input}:output}'),s);case'NOTRACK':return fwtool.fmt(_('<var data-tooltip="NOTRACK">Do not track</var> %{src?%{dest?forward:input}:output}'),s);case'HELPER':return fwtool.fmt(_('<var data-tooltip="HELPER">Assign conntrack</var> helper <var%{helper_name? data-tooltip="%{helper_name}"}>%{set_helper}</var>'),s);case'MARK':return fwtool.fmt(_('<var data-tooltip="MARK">%{set_mark?Assign:XOR}</var> firewall mark <var>%{set_mark?:%{set_xmark}}</var>'),s);case'DSCP':return fwtool.fmt(_('<var data-tooltip="DSCP">Assign DSCP</var> classification <var>%{set_dscp}</var>'),s);default:return t;}}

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

const vpPlusView=view.extend({callHostHints:rpc.declare({object:'luci-rpc',method:'getHostHints',expect:{'':{}}}),callConntrackHelpers:rpc.declare({object:'luci',method:'getConntrackHelpers',expect:{result:[]}}),load(){return Promise.all([this.callHostHints(),this.callConntrackHelpers(),uci.load('firewall'),vpFw.load()]);},render(data){if(fwtool.checkLegacySNAT())
return fwtool.renderMigration();else
return this.renderRules(data);},renderRules([hosts,ctHelpers]){let m,s,o;m=new form.Map('firewall',_('Firewall - Traffic Rules'),_('Traffic rules define policies for packets travelling between different zones, for example to reject traffic between certain hosts or to open WAN ports on the router.'));s=m.section(form.GridSection,'rule',_('Traffic Rules'));s.addremove=true;s.anonymous=true;s.sortable=true;s.cloneable=true;s.filterrow=true;s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));s.tab('timed',_('Time Restrictions'));s.filter=function(section_id){return(uci.get('firewall',section_id,'target')!='SNAT');};s.sectiontitle=function(section_id){return uci.get('firewall',section_id,'name')||_('Unnamed rule');};s.handleAdd=function(ev){const config_name=this.uciconfig||this.map.config;const section_id=uci.add(config_name,this.sectiontype);uci.set(config_name,section_id,'src','wan');uci.set(config_name,section_id,'dest','lan');m.addedSection=section_id;this.renderMoreOptionsModal(section_id);};o=s.taboption('general',form.Value,'name',_('Name'));o.placeholder=_('Unnamed rule');o.modalonly=true;o=s.option(form.DummyValue,'_match',_('Match'));o.modalonly=false;o.textvalue=function(s){return E('small',[rule_proto_txt(s,ctHelpers),E('br'),rule_src_txt(s,hosts),E('br'),rule_dest_txt(s),E('br'),rule_limit_txt(s)]);};o=s.option(form.ListValue,'_target',_('Action'));o.modalonly=false;o.textvalue=function(s){return rule_target_txt(s,ctHelpers);};o=s.option(form.Flag,'enabled',_('Enable'));o.modalonly=false;o.default=o.enabled;o.editable=true;o.tooltip=function(section_id){const weekdays=uci.get('firewall',section_id,'weekdays');const monthdays=uci.get('firewall',section_id,'monthdays');const start_time=uci.get('firewall',section_id,'start_time');const stop_time=uci.get('firewall',section_id,'stop_time');const start_date=uci.get('firewall',section_id,'start_date');const stop_date=uci.get('firewall',section_id,'stop_date');if(weekdays||monthdays||start_time||stop_time||start_date||stop_date)
return _('Time restrictions are enabled for this rule');return null;};o=s.taboption('advanced',form.ListValue,'direction',_('Match device'));o.modalonly=true;o.value('',_('unspecified'));o.value('in',_('Inbound device'));o.value('out',_('Outbound device'));o.cfgvalue=function(section_id){const val=uci.get('firewall',section_id,'direction');switch(val){case'in':case'ingress':return'in';case'out':case'egress':return'out';}
return null;};o=s.taboption('advanced',widgets.DeviceSelect,'device',_('Device name'),_('Specifies whether to tie this traffic rule to a specific inbound or outbound network device.'));o.modalonly=true;o.noaliases=true;o.rmempty=false;o.depends('direction','in');o.depends('direction','out');o=s.taboption('advanced',form.ListValue,'family',_('Restrict to address family'));o.modalonly=true;o.rmempty=true;o.value('',_('IPv4 and IPv6'));o.value('ipv4',_('IPv4 only'));o.value('ipv6',_('IPv6 only'));o.validate=function(section_id,value){fwtool.updateHostHints(this.map,section_id,'src_ip',value,hosts);fwtool.updateHostHints(this.map,section_id,'dest_ip',value,hosts);return true;};o=s.taboption('general',fwtool.CBIProtocolSelect,'proto',_('Protocol'));o.modalonly=true;o.default='tcp udp';o=s.taboption('advanced',form.MultiValue,'icmp_type',_('Match ICMP type'));o.modalonly=true;o.multiple=true;o.custom=true;o.cast='table';o.placeholder=_('any/all');o.value('address-mask-reply');o.value('address-mask-request');o.value('address-unreachable');o.value('bad-header');o.value('certification-path-solicitation-message');o.value('certification-path-advertisement-message');o.value('communication-prohibited');o.value('destination-unreachable');o.value('duplicate-address-request');o.value('duplicate-address-confirmation');o.value('echo-reply');o.value('echo-request');o.value('extended-echo-request');o.value('extended-echo-reply');o.value('fmipv6-message');o.value('fragmentation-needed');o.value('home-agent-address-discovery-reply-message');o.value('home-agent-address-discovery-request-message');o.value('host-precedence-violation');o.value('host-prohibited');o.value('host-redirect');o.value('host-unknown');o.value('host-unreachable');o.value('ilnpv6-locator-update-message');o.value('inverse-neighbour-discovery-advertisement-message');o.value('inverse-neighbour-discovery-solicitation-message');o.value('ip-header-bad');o.value('mobile-prefix-advertisement');o.value('mobile-prefix-solicitation');o.value('mpl-control-message');o.value('multicast-listener-query');o.value('multicast-listener-report');o.value('multicast-listener-done');o.value('multicast-router-advertisement');o.value('multicast-router-solicitation');o.value('multicast-router-termination');o.value('neighbour-advertisement');o.value('neighbour-solicitation');o.value('network-prohibited');o.value('network-redirect');o.value('network-unknown');o.value('network-unreachable');o.value('no-route');o.value('node-info-query');o.value('node-info-response');o.value('packet-too-big');o.value('parameter-problem');o.value('port-unreachable');o.value('precedence-cutoff');o.value('protocol-unreachable');o.value('redirect');o.value('required-option-missing');o.value('router-advertisement');o.value('router-renumbering');o.value('router-solicitation');o.value('rpl-control-message');o.value('source-quench');o.value('source-route-failed');o.value('time-exceeded');o.value('timestamp-reply');o.value('timestamp-request');o.value('TOS-host-redirect');o.value('TOS-host-unreachable');o.value('TOS-network-redirect');o.value('TOS-network-unreachable');o.value('ttl-zero-during-reassembly');o.value('ttl-zero-during-transit');o.value('v2-multicast-listener-report');o.value('unknown-header-type');o.value('unknown-option');o.depends({proto:'icmp','!contains':true});o.depends({proto:'icmpv6','!contains':true});o=s.taboption('general',widgets.ZoneSelect,'src',_('Source zone'));o.modalonly=true;o.nocreate=true;o.allowany=true;o.allowlocal='src';o=s.taboption('advanced',form.Value,'ipset',_('Use ipset'));uci.sections('firewall','ipset',function(s){if(typeof(s.name)=='string')
o.value(s.name,s.comment?'%s (%s)'.format(s.name,s.comment):s.name);});o.modalonly=true;o.rmempty=true;fwtool.addMACOption(s,'advanced','src_mac',_('Source MAC address'),null,hosts);fwtool.addIPOption(s,'general','src_ip',_('Source address'),null,'',hosts,true);o=s.taboption('general',form.Value,'src_port',_('Source port'));o.modalonly=true;o.datatype='list(neg(portrange))';o.placeholder=_('any');o.depends({proto:'tcp','!contains':true});o.depends({proto:'udp','!contains':true});o=s.taboption('general',widgets.ZoneSelect,'dest',_('Destination zone'));o.modalonly=true;o.nocreate=true;o.allowany=true;o.allowlocal=true;fwtool.addIPOption(s,'general','dest_ip',_('Destination address'),null,'',hosts,true);o=s.taboption('general',form.Value,'dest_port',_('Destination port'));o.modalonly=true;o.datatype='list(neg(portrange))';o.placeholder=_('any');o.depends({proto:'tcp','!contains':true});o.depends({proto:'udp','!contains':true});o=s.taboption('general',form.ListValue,'target',_('Action'));o.modalonly=true;o.default='ACCEPT';o.value('DROP',_('drop'));o.value('ACCEPT',_('accept'));o.value('REJECT',_('reject'));o.value('NOTRACK',_("don't track"));o.value('HELPER',_('assign conntrack helper'));o.value('MARK_SET',_('apply firewall mark'));o.value('MARK_XOR',_('XOR firewall mark'));o.value('DSCP',_('DSCP classification'));o.cfgvalue=function(section_id){const t=uci.get('firewall',section_id,'target');const m=uci.get('firewall',section_id,'set_mark');if(t=='MARK')
return m?'MARK_SET':'MARK_XOR';return t;};o.write=function(section_id,value){return this.super('write',[section_id,(value=='MARK_SET'||value=='MARK_XOR')?'MARK':value]);};fwtool.addMarkOption(s,1);fwtool.addMarkOption(s,2);fwtool.addDSCPOption(s,true);o=s.taboption('general',form.ListValue,'set_helper',_('Tracking helper'),_('Assign the specified connection tracking helper to matched traffic.'));o.modalonly=true;o.placeholder=_('any');o.depends('target','HELPER');for(let cth of ctHelpers)
o.value(cth.name,'%s (%s)'.format(cth.description,cth.name.toUpperCase()));o=s.taboption('advanced',form.Value,'helper',_('Match helper'),_('Match traffic using the specified connection tracking helper.'));o.modalonly=true;o.placeholder=_('any');for(let cth of ctHelpers)
o.value(cth.name,'%s (%s)'.format(cth.description,cth.name.toUpperCase()));o.validate=function(section_id,value){if(value==''||value==null)
return true;value=value.replace(/^!\s*/,'');for(let cth of ctHelpers)
if(value==cth.name)
return true;return _('Unknown or not installed conntrack helper "%s"').format(value);};fwtool.addMarkOption(s,false);fwtool.addDSCPOption(s,false);fwtool.addLimitOption(s);fwtool.addLimitBurstOption(s);o=s.taboption('advanced',form.Flag,'log',_('Enable logging'),_('Log matched packets to syslog.'));o.modalonly=true;o=s.taboption('advanced',form.Value,'log_limit',_('Limit log messages'));o.depends('log','1');o.placeholder='10/minute';o.modalonly=true;if(!L.hasSystemFeature('firewall4')){o=s.taboption('advanced',form.Value,'extra',_('Extra arguments'),_('Passes additional arguments to iptables. Use with care!'));o.modalonly=true;}
o=s.taboption('timed',form.MultiValue,'weekdays',_('Week Days'));o.modalonly=true;o.multiple=true;o.display=5;o.placeholder=_('Any day');o.value('Sun',_('Sunday'));o.value('Mon',_('Monday'));o.value('Tue',_('Tuesday'));o.value('Wed',_('Wednesday'));o.value('Thu',_('Thursday'));o.value('Fri',_('Friday'));o.value('Sat',_('Saturday'));o.write=function(section_id,value){return this.super('write',[section_id,L.toArray(value).join(' ')]);};o=s.taboption('timed',form.MultiValue,'monthdays',_('Month Days'));o.modalonly=true;o.multiple=true;o.display_size=15;o.placeholder=_('Any day');o.write=function(section_id,value){return this.super('write',[section_id,L.toArray(value).join(' ')]);};for(let i=1;i<=31;i++)
o.value(i);o=s.taboption('timed',form.Value,'start_time',_('Start Time (hh:mm:ss)'));o.modalonly=true;o.datatype='timehhmmss';o=s.taboption('timed',form.Value,'stop_time',_('Stop Time (hh:mm:ss)'));o.modalonly=true;o.datatype='timehhmmss';o=s.taboption('timed',form.Value,'start_date',_('Start Date (yyyy-mm-dd)'));o.modalonly=true;o.datatype='dateyyyymmdd';o=s.taboption('timed',form.Value,'stop_date',_('Stop Date (yyyy-mm-dd)'));o.modalonly=true;o.datatype='dateyyyymmdd';o=s.taboption('timed',form.Flag,'utc_time',_('Time in UTC'));o.modalonly=true;o.default=o.disabled;return m.render().then(function(n){vpFw.attachRules(n);return n;});}});
return view.extend({__init__(){return Promise.resolve(L.probeSystemFeatures()).then(function(){return L.hasSystemFeature('firewall4')?new vpPlusView():L.require('view.firewall.rules');});}});
