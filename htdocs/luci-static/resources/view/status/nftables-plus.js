'use strict';'require view';'require poll';'require fs';'require ui';'require dom';const expr_translations={'meta.iifname':_('Ingress device name','nft meta iifname'),'meta.oifname':_('Egress device name','nft meta oifname'),'meta.iif':_('Ingress device id','nft meta iif'),'meta.oif':_('Egress device id','nft meta oif'),'meta.l4proto':_('IP protocol','nft meta l4proto'),'meta.l4proto.tcp':'TCP','meta.l4proto.udp':'UDP','meta.l4proto.icmp':'ICMP','meta.l4proto.icmpv6':'ICMPv6','meta.l4proto.ipv6-icmp':'ICMPv6','meta.nfproto':_('Address family','nft meta nfproto'),'meta.nfproto.ipv4':'IPv4','meta.nfproto.ipv6':'IPv6','meta.mark':_('Packet mark','nft meta mark'),'meta.time':_('Packet receive time','nft meta time'),'meta.hour':_('Current time','nft meta hour'),'meta.day':_('Current weekday','nft meta day'),'ct.state':_('Conntrack state','nft ct state'),'ct.status':_('Conntrack status','nft ct status'),'ct.status.dnat':'DNAT','ip.dscp':'DSCP','ip6.dscp':'DSCP','ether.saddr':_('Source MAC address','nft ether saddr'),'ether.daddr':_('Destination MAC address','nft ether daddr'),'ip.protocol':_('IP protocol','nft ip protocol'),'ip.protocol.tcp':'TCP','ip.protocol.udp':'UDP','ip.protocol.icmp':'ICMP','ip.protocol.icmpv6':'ICMPv6','ip.protocol.ipv6-icmp':'ICMPv6','ip.saddr':_('Source IP','nft ip saddr'),'ip.daddr':_('Destination IP','nft ip daddr'),'ip.sport':_('Source port','nft ip sport'),'ip.dport':_('Destination port','nft ip dport'),'ip6.saddr':_('Source IPv6','nft ip6 saddr'),'ip6.daddr':_('Destination IPv6','nft ip6 daddr'),'icmp.code':_('ICMP code','nft icmp code'),'icmp.type':_('ICMP type','nft icmp type'),'icmpv6.code':_('ICMPv6 code','nft icmpv6 code'),'icmpv6.type':_('ICMPv6 type','nft icmpv6 type'),'tcp.sport':_('TCP source port','nft tcp sport'),'tcp.dport':_('TCP destination port','nft tcp dport'),'udp.sport':_('UDP source port','nft udp sport'),'udp.dport':_('UDP destination port','nft udp dport'),'tcp.flags':_('TCP flags','nft tcp flags'),'th.sport':_('Transport header source port','nft th sport'),'th.dport':_('Transport header destination port','nft th dport'),'natflag.random':_('Randomize source port mapping','nft nat flag random'),'natflag.fully-random':_('Full port randomization','nft nat flag fully-random'),'natflag.persistent':_('Use same source and destination for each connection','nft nat flag persistent'),'rt.mtu':_('Effective route MTU','nft rt mtu'),'tcpoption.maxseg.size':_('TCP MSS','nft tcp option maxseg size'),'unit.packets':_('packets','nft unit'),'unit.mbytes':_('MiB','nft unit'),'unit.kbytes':_('KiB','nft unit'),'unit.week':_('week','nft unit'),'unit.day':_('day','nft unit'),'unit.hour':_('hour','nft unit'),'unit.minute':_('minute','nft unit'),'payload.ll':_('Link layer header bits %d-%d','nft @ll,off,len'),'payload.nh':_('Network header bits %d-%d','nft @nh,off,len'),'payload.th':_('Transport header bits %d-%d','nft @th,off,len')};const op_translations={'==':_('<var>%s</var> is <strong>%s</strong>','nft relational "==" operator expression'),'!=':_('<var>%s</var> not <strong>%s</strong>','nft relational "!=" operator expression'),'>=':_('<var>%s</var> greater than or equal to <strong>%s</strong>','nft relational ">=" operator expression'),'<=':_('<var>%s</var> lower than or equal to <strong>%s</strong>','nft relational "<=" operator expression'),'>':_('<var>%s</var> greater than <strong>%s</strong>','nft relational ">" operator expression'),'<':_('<var>%s</var> lower than <strong>%s</strong>','nft relational "<" operator expression'),'in':_('<var>%s</var> is one of <strong>%s</strong>','nft relational "in" operator expression'),'in_set':_('<var>%s</var> in set <strong>%s</strong>','nft set match expression'),'not_in_set':_('<var>%s</var> not in set <strong>%s</strong>','nft not in set match expression'),};const action_translations={'accept':_('Accept packet','nft accept action'),'notrack':_('Do not track','nft notrack action'),'drop':_('Drop packet','nft drop action'),'jump':_('Continue in <strong><a href="#%q.%q">%h</a></strong>','nft jump action'),'goto':_('Goto chain <strong><a href="#%q.%q">%h</a></strong>','nft goto action'),'continue':_('Continue to next rule','nft continue action'),'log':_('Log event','nft log action'),'log.prefix':_('Log event "<strong>%h</strong>…"','nft log action'),'reject.tcp reset':_('Reject packet with <strong>TCP reset</strong>','nft reject with tcp reset'),'reject.icmp':_('Reject IPv4 packet with <strong>ICMP type %h</strong>','nft reject with icmp type'),'reject.icmpv6':_('Reject packet with <strong>ICMPv6 type %h</strong>','nft reject with icmpv6 type'),'reject.icmpx':_('Reject packet with <strong>ICMP type %h</strong>','nft reject with icmpx type'),'snat.ip.addr':_('Rewrite source to <strong>%h</strong>','nft snat ip to addr'),'snat.ip.addr.port':_('Rewrite source to <strong>%h</strong>, port <strong>%h</strong>','nft snat ip to addr:port'),'snat.ip6.addr':_('Rewrite source to <strong>%h</strong>','nft snat ip6 to addr'),'snat.ip6.addr.port':_('Rewrite source to <strong>%h</strong>, port <strong>%h</strong>','nft snat ip6 to addr:port'),'dnat.ip.addr':_('Rewrite destination to <strong>%h</strong>','nft dnat ip to addr'),'dnat.ip.addr.port':_('Rewrite destination to <strong>%h</strong>, port <strong>%h</strong>','nft dnat ip to addr:port'),'dnat.ip6.addr':_('Rewrite destination to <strong>%h</strong>','nft dnat ip6 to addr'),'dnat.ip6.addr.port':_('Rewrite destination to <strong>%h</strong>, port <strong>%h</strong>','nft dnat ip6 to addr:port'),'redirect':_('Redirect to local system','nft redirect'),'redirect.port':_('Redirect to local port <strong>%h</strong>','nft redirect to port'),'masquerade':_('Rewrite to egress device address'),'mangle':_('Set header field <var>%s</var> to <strong>%s</strong>','nft mangle'),'limit':_('At most <strong>%h</strong> per <strong>%h</strong>, burst of <strong>%h</strong>'),'limit.burst':_('At most <strong>%h</strong> per <strong>%h</strong>, burst of <strong>%h</strong>'),'limit.inv':_('At least <strong>%h</strong> per <strong>%h</strong>, burst of <strong>%h</strong>'),'limit.inv.burst':_('At least <strong>%h</strong> per <strong>%h</strong>, burst of <strong>%h</strong>'),'return':_('Continue in calling chain'),'ct helper':_('Utilise <strong>%h</strong> conntrack helper'),'flow':_('Utilize flow table <strong>%h</strong>')};return view.extend({load(){return Promise.all([L.resolveDefault(fs.exec_direct('/usr/sbin/nft',['--terse','--json','list','ruleset'],'json'),{}),fs.stat('/usr/sbin/iptables-legacy-save').then(function(){return L.resolveDefault(fs.exec_direct('/usr/sbin/iptables-legacy-save'),'');}).catch(function(){return L.resolveDefault(fs.exec_direct('/usr/sbin/iptables-save'),'');}),fs.stat('/usr/sbin/ip6tables-legacy-save').then(function(){return L.resolveDefault(fs.exec_direct('/usr/sbin/ip6tables-legacy-save'),'');}).catch(function(){return L.resolveDefault(fs.exec_direct('/usr/sbin/ip6tables-save'),'');})]);},isActionExpression(expr){for(let k in expr){if(expr.hasOwnProperty(k)){switch(k){case'accept':case'notrack':case'reject':case'drop':case'jump':case'goto':case'continue':case'snat':case'dnat':case'redirect':case'mangle':case'masquerade':case'return':case'flow':case'ct helper':case'log':return true;}}}
return false;},exprToKey(expr){let kind,spec;if(!Array.isArray(expr)&&typeof(expr)=='object'){for(let k in expr){if(expr.hasOwnProperty(k)){kind=k;spec=expr[k];break;}}}
switch(kind||'-'){case'meta':case'ct':case'rt':return'%h.%h'.format(kind,spec.key);case'tcp option':return'tcpoption.%h.%h'.format(spec.name,spec.field);case'reject':return'reject.%h'.format(spec.type);}
return null;},exprToString(expr,hint){let kind,spec;if(typeof(expr)!='object'){let s;if(hint)
s=expr_translations['%s.%h'.format(hint,expr)];return s||'%h'.format(expr);}
if(Array.isArray(expr)){kind='list';spec=expr;}
else{for(let k in expr){if(expr.hasOwnProperty(k)){kind=k;spec=expr[k];}}}
if(!kind)
return'';const items=[];const lis=[];let tpl,k;switch(kind){case'prefix':return'%h/%d'.format(spec.addr,spec.len);case'set':case'list':for(var i=0;i<spec.length;i++){items.push('<span class="nft-set-item">%s</span>'.format(this.exprToString(spec[i])));lis.push('<span class="ifacebadge">%s</span>'.format(this.exprToString(spec[i])));}
if(kind=='set')
tpl='<div class="nft-set cbi-tooltip-container">{ <span class="nft-set-items">%s</span> }<div class="cbi-tooltip">%s</div></div>';else
tpl='<div class="nft-list cbi-tooltip-container"><span class="nft-list-items">%s</span><div class="cbi-tooltip">%s</div></div>';return tpl.format(items.join(', '),lis.join('<br />'));case'concat':for(let s of spec)
items.push(this.exprToString(s));return items.join('+');case'range':return'%s-%s'.format(this.exprToString(spec[0],hint),this.exprToString(spec[1],hint));case'payload':if(spec.protocol&&spec.field){k='%h.%h'.format(spec.protocol,spec.field);return expr_translations[k]||'<em>%s</em>'.format(k);}
else if(spec.base&&spec.offset!=null&&spec.len!=null){k='payload.%h'.format(spec.base);return(expr_translations[k]||'<em>@%s,%%d,%%d</em>'.format(spec.base)).format(spec.offset+1,spec.offset+spec.len+1);}
return'payload: %s'.format(kind,JSON.stringify(spec));case'&':case'|':case'^':return'%s %h %s'.format(this.exprToString(spec[0],hint),kind,Array.isArray(spec[1])?'(%h)'.format(spec[1].join('|')):this.exprToString(spec[1],hint));default:k=this.exprToKey(expr);if(k)
return expr_translations[k]||'<em>%s</em>'.format(k);return'%s: %s'.format(kind,JSON.stringify(spec));}},renderVMap(spec,table){const matchElem=E('span',{'class':'ifacebadge'},_('Verdict map: <var>%h</var> is').format(this.exprToString(spec.key)));const actions=[];const keys=[];if(spec&&spec.data&&Array.isArray(spec.data.set)){for(var i=0;i<spec.data.set.length;i++){const entry=spec.data.set[i];const mapKey=entry[0];const actionSpec=entry[1];if(typeof(actionSpec)=='object'&&this.isActionExpression(actionSpec)){const renderedAction=this.renderExpr(actionSpec,table);actions.push(E('div',{},[E('span',[this.exprToString(mapKey)+':']),' ',renderedAction]));keys.push('<strong>%s</strong>'.format(this.exprToString(mapKey)));}else{actions.push(E('span',{'class':'ifacebadge','data-tooltip':JSON.stringify(actionSpec)},this.exprToString(mapKey)+':'+this.exprToString(actionSpec)));keys.push('<strong>%s</strong>'.format(this.exprToString(mapKey)));}}
dom.append(matchElem,[' ',E('span',{},keys.join(_(' or ')))]);}
return{match:matchElem,actions:actions};},renderMatchExpr(spec){switch(spec.op){case'==':case'!=':if((typeof(spec.right)=='object'&&spec.right.set)||(typeof(spec.right)=='string'&&spec.right.charAt(0)=='@'))
spec.op=(spec.op=='==')?'in_set':'not_in_set';break;case'in':if(typeof(spec.right)!='object')
spec.op='==';break;}
return E('span',{'class':'ifacebadge'},(op_translations[spec.op]||'<var>%%s</var> %h <strong>%%s</strong>'.format(spec.op)).format(this.exprToString(spec.left),this.exprToString(spec.right,this.exprToKey(spec.left))));},renderNatFlags(spec){const f=[];if(spec&&Array.isArray(spec.flags)){for(let sf of spec.flags)
f.push(expr_translations['natflag.%h'.format(sf)]||sf);}
return f.length?E('small',{'class':'cbi-tooltip-container'},[' (',N_(f.length,'1 flag','%d flags','nft amount of flags').format(f.length),')',E('span',{'class':'cbi-tooltip'},f.join('<br />'))]):E([]);},renderRateUnit(value,unit){if(!unit)
unit='packets';return'%d\xa0%s'.format(value,expr_translations['unit.%h'.format(unit)]||unit);},renderExpr(expr,table){let kind,spec;for(let k in expr){if(expr.hasOwnProperty(k)){kind=k;spec=expr[k];}}
if(!kind)
return E([]);let k;let a=[];switch(kind){case'match':return this.renderMatchExpr(spec);case'ct helper':return E('span',{'class':'ifacebadge'},action_translations[kind].format(spec));case'reject':k='reject.%s'.format(spec.type);return E('span',{'class':'ifacebadge'},(action_translations[k]||k).format(this.exprToString(spec.expr)));case'accept':case'notrack':case'drop':return E('span',{'class':'ifacebadge'},action_translations[kind]||'<em>%h</em>'.format(kind));case'jump':return E('span',{'class':'ifacebadge'},action_translations.jump.format(table,spec.target,spec.target));case'goto':return E('span',{'class':'ifacebadge'},action_translations.goto.format(table,spec.target,spec.target));case'continue':return E('span',{'class':'ifacebadge'},action_translations.continue);case'return':return E('span',{'class':'ifacebadge'},action_translations.return);case'snat':case'dnat':k='%h.%h'.format(kind,spec.family);if(spec.addr){k+='.addr';a.push(this.exprToString(spec.addr));}
if(spec.port){k+='.port';a.push(this.exprToString(spec.port));}
return E('span',{'class':'ifacebadge'},[E('span',''.format.apply(action_translations[k]||k,a)),this.renderNatFlags(spec)]);case'redirect':k='redirect';if(spec&&spec.port){k+='.port';a.push(this.exprToString(spec.port));}
return E('span',{'class':'ifacebadge'},[E('span',''.format.apply(action_translations[k]||k,a)),this.renderNatFlags(spec)]);case'masquerade':return E('span',{'class':'ifacebadge'},[E('span',action_translations.masquerade),this.renderNatFlags(spec)]);case'mangle':return E('span',{'class':'ifacebadge'},action_translations.mangle.format(this.exprToString(spec.key),this.exprToString(spec.value)));case'limit':k='limit';a=[this.renderRateUnit(spec.rate,spec.rate_unit),expr_translations['unit.%h'.format(spec.per)]||spec.per];if(spec.inv)
k+='.inv';if(spec.burst){k+='.burst';a.push(this.renderRateUnit(spec.burst,spec.burst_unit));}
return E('span',{'class':'ifacebadge','cbi-tooltip':JSON.stringify(spec)},''.format.apply(action_translations[k]||k,a));case'flow':return E('span',{'class':'ifacebadge'},action_translations.flow.format(spec.flowtable.replace(/^@/,'')));case'log':return E('span',{'class':'ifacebadge'},spec?.prefix?''.format.apply(action_translations['log.prefix'],[spec?.prefix]):action_translations.log);default:return E('span',{'class':'ifacebadge','data-tooltip':JSON.stringify(spec)},['{ ',E('strong',{},[kind]),' }']);}},
/* ===== nftables-plus: readable layout (helpers above are the stock LuCI ones) ===== */
fmtNum(n) {
	n = +n || 0;
	if (n >= 1e9) return (n / 1e9).toFixed(1) + 'G';
	if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
	if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k';
	return '' + n;
},
fmtBytes(n) {
	n = +n || 0;
	const u = ['B', 'KB', 'MB', 'GB', 'TB'];
	let i = 0;
	while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
	return (i ? n.toFixed(1) : n) + ' ' + u[i];
},
ruleCounter(spec) {
	let c = null;
	for (let se of (Array.isArray(spec.expr) ? spec.expr : []))
		if (se && typeof(se) == 'object') {
			if (se.counter) c = se.counter;
			else if (se.vmap && se.vmap.counter) c = se.vmap.counter;
		}
	return c;
},
ruleVerdict(spec) {
	for (let se of (Array.isArray(spec.expr) ? spec.expr : [])) {
		if (!se || typeof(se) != 'object') continue;
		for (let k of ['accept', 'drop', 'reject', 'jump', 'goto', 'return', 'dnat', 'snat', 'masquerade', 'redirect', 'queue', 'notrack', 'mangle', 'flow', 'log'])
			if (se.hasOwnProperty(k))
				return k;
		if (se.vmap) return 'vmap';
	}
	return '';
},
verdictClass(v) {
	switch (v) {
	case 'accept': return 'ok';
	case 'drop': case 'reject': return 'bad';
	case 'jump': case 'goto': case 'vmap': case 'return': return 'flow';
	case 'dnat': case 'snat': case 'masquerade': case 'redirect': return 'nat';
	case 'queue': case 'mangle': case 'notrack': case 'flow': case 'log': return 'misc';
	}
	return '';
},
renderCounter(data) {
	if (!data)
		return E('span', { 'class': 'nftp-hits none', 'title': _('This rule has no counter') }, '–');
	const p = +data.packets || 0;
	return E('span', {
		'class': 'nftp-hits' + (p > 0 ? ' hit' : ' zero'),
		'title': _('%d packets, %d bytes').format(p, +data.bytes || 0)
	}, [ E('b', {}, this.fmtNum(p)), E('small', {}, this.fmtBytes(data.bytes)) ]);
},
renderComment(comment) {
	return E('div', { 'class': 'nftp-comment' }, comment.replace(/^!fw4: /, ''));
},
renderRule(data, spec, idx) {
	const match = E('td', { 'class': 'nftp-match' }), action = E('td', { 'class': 'nftp-action' });
	let empty = true;
	if (Array.isArray(spec.expr)) {
		for (let se of spec.expr) {
			if (typeof(se) == 'string' && se.match(/^flow add (@\S+)$/))
				se = { flow: { op: 'add', flowtable: RegExp.$1 } };
			if (se && se.vmap) {
				const vm = this.renderVMap(se.vmap, spec.table);
				dom.append(match, [ vm.match ]);
				empty = false;
				for (let vma of vm.actions)
					dom.append(action, [ vma ]);
				continue;
			}
			if (typeof(se) == 'object' && se.counter)
				continue;
			const res = this.renderExpr(se, spec.table);
			if (this.isActionExpression(se))
				dom.append(action, [ res ]);
			else {
				dom.append(match, [ res ]);
				empty = false;
			}
		}
	}
	if (empty)
		dom.append(match, E('span', { 'class': 'ifacebadge' }, '<em>%h</em>'.format(_('Any packet', 'nft match any traffic'))));
	if (spec.comment)
		match.insertBefore(this.renderComment(spec.comment), match.firstChild);

	const ctr = this.ruleCounter(spec), v = this.ruleVerdict(spec);
	const row = E('tr', {
		'class': 'nftp-rule nftp-v-' + this.verdictClass(v) + ((ctr && !(+ctr.packets > 0)) ? ' nftp-cold' : ''),
		'data-hits': ctr ? (+ctr.packets || 0) : -1
	}, [
		E('td', { 'class': 'nftp-idx' }, '' + idx),
		E('td', { 'class': 'nftp-ctr' }, [ this.renderCounter(ctr) ]),
		match,
		action
	]);
	row.setAttribute('data-text', (row.textContent + ' ' + spec.chain).toLowerCase());
	return row;
},
hookInfo(hook) {
	switch (hook) {
	case 'ingress': return _('right after the NIC received the packet');
	case 'prerouting': return _('incoming, before routing');
	case 'input': return _('incoming, to the router itself');
	case 'forward': return _('passing through the router');
	case 'output': return _('outgoing, from the router itself');
	case 'postrouting': return _('outgoing, after routing');
	}
	return hook;
},
renderChain(data, spec) {
	const rules = data.filter(d => typeof(d.rule) == 'object' && d.rule.table == spec.table && d.rule.chain == spec.name && d.rule.family == spec.family);
	let pk = 0, by = 0, nctr = 0;
	for (let d of rules) { const c = this.ruleCounter(d.rule); if (c) { nctr++; pk += +c.packets || 0; by += +c.bytes || 0; } }

	const badges = [];
	if (spec.hook) {
		badges.push(E('span', { 'class': 'nftp-badge hook', 'title': _('Hook priority %d (lower runs first)').format(spec.prio) }, [ spec.hook, E('small', {}, ' prio ' + spec.prio) ]));
		badges.push(E('span', { 'class': 'nftp-badge ' + (spec.policy == 'drop' ? 'bad' : 'ok'), 'title': _('What happens to packets no rule decided on') },
			_('policy: %s').format(spec.policy || 'accept')));
	}
	if (spec.type && spec.type != 'filter')
		badges.push(E('span', { 'class': 'nftp-badge nat' }, spec.type));
	if (spec.hook)
		badges.push(E('span', { 'class': 'nftp-hookdesc' }, this.hookInfo(spec.hook)));

	const id = '%s.%s'.format(spec.table, spec.name);
	if (!rules.length)
		return E('div', { 'class': 'nftp-chain empty' + (spec.hook ? ' base' : ''), 'id': id, 'data-table': spec.family + ' ' + spec.table, 'data-rules': 0 }, [
			E('div', { 'class': 'nftp-summary' }, [
				E('span', { 'class': 'nftp-cname' }, spec.name),
				E('span', { 'class': 'nftp-badges' }, badges),
				E('span', { 'class': 'nftp-csum' }, _('empty chain'))
			])
		]);
	const tbody = E('tbody', {}, rules.map((d, i) => this.renderRule(data, d.rule, i + 1)));
	const det = E('details', {
		'class': 'nftp-chain' + (spec.hook ? ' base' : ''),
		'id': id,
		'data-table': spec.family + ' ' + spec.table,
		'data-rules': rules.length
	}, [
		E('summary', {}, [
			E('span', { 'class': 'nftp-cname' }, spec.name),
			E('span', { 'class': 'nftp-badges' }, badges),
			E('span', { 'class': 'nftp-csum' }, [
				E('span', {}, (rules.length == 1 ? _('1 rule') : _('%d rules').format(rules.length))),
				nctr ? E('span', { 'class': pk > 0 ? 'hit' : '', 'title': _('Sum of the %d rule counters in this chain').format(nctr) }, _('%s pkts · %s').format(this.fmtNum(pk), this.fmtBytes(by)))
				     : E('span', { 'title': _('No rule in this chain has a counter (typical for dispatch chains that only jump)') }, _('no counters'))
			])
		]),
		E('table', { 'class': 'nftp-rules' }, [
			E('thead', {}, E('tr', {}, [
				E('th', { 'class': 'nftp-idx' }, '#'),
				E('th', { 'class': 'nftp-ctr' }, _('Hits')),
				E('th', {}, _('Matches')),
				E('th', {}, _('Action'))
			])),
			tbody
		])
	]);
	if (this.openState && this.openState[id])
		det.open = true;
	return det;
},
tableTitle(spec) {
	switch (spec.family) {
	case 'ip': return _('IPv4 table');
	case 'ip6': return _('IPv6 table');
	case 'inet': return _('IPv4/IPv6 table');
	case 'arp': return _('ARP table');
	case 'bridge': return _('Bridge table');
	case 'netdev': return _('Network device table');
	}
	return spec.family + ' table';
},
tableOwner(name) {
	return ({ fw4: _('OpenWrt firewall (Network → Firewall)'), zapret: _('Zapret DPI bypass'), filter: _('iptables-nft compatibility'), nat: _('iptables-nft compatibility'), mangle: _('iptables-nft compatibility') })[name] || '';
},
renderTable(data, spec) {
	const chains = data.filter(d => typeof(d.chain) == 'object' && d.chain.table == spec.name && d.chain.family == spec.family).map(d => d.chain);
	const flow = { ingress: 0, prerouting: 1, input: 2, forward: 3, output: 4, postrouting: 5 };
	chains.sort((a, b) => (a.hook ? 0 : 1) - (b.hook ? 0 : 1)
		|| (a.hook && b.hook ? ((flow[a.hook] ?? 9) - (flow[b.hook] ?? 9) || a.prio - b.prio) : 0)
		|| (a.name < b.name ? -1 : 1));
	const nrules = data.filter(d => typeof(d.rule) == 'object' && d.rule.table == spec.name && d.rule.family == spec.family).length;
	const key = spec.family + ' ' + spec.name;
	return E('div', { 'class': 'nftp-table', 'data-table': key }, [
		E('h3', {}, [
			E('span', {}, '%s "%s"'.format(this.tableTitle(spec), spec.name)),
			E('small', {}, [ this.tableOwner(spec.name), ' · ', _('%d chains, %d rules').format(chains.length, nrules) ])
		]),
		E('div', { 'class': 'nftp-chains' }, chains.map(c => this.renderChain(data, c)))
	]);
},
checkLegacyRules(ipt4save, ipt6save) {
	if (ipt4save.match(/\n-A /) || ipt6save.match(/\n-A /))
		ui.addNotification(_('Legacy rules detected'), [
			E('button', { 'class': 'btn cbi-button', 'click': function() { location.href = L.url('admin/status/nftables/iptables'); } }, _('Open iptables rules overview…'))
		], 'warning');
},
applyFilter() {
	const root = this.root;
	if (!root) return;
	const q = (this.q || '').trim().toLowerCase();
	const onlyHits = this.onlyHits, hideEmpty = this.hideEmpty, tsel = this.tsel || '';
	root.querySelectorAll('.nftp-table').forEach(t => {
		const tshow = !tsel || t.getAttribute('data-table') == tsel;
		t.style.display = tshow ? '' : 'none';
		if (!tshow) return;
		let anyChain = false;
		t.querySelectorAll('.nftp-chain').forEach(c => {
			let vis = 0;
			const cname = c.id.toLowerCase();
			c.querySelectorAll('tr.nftp-rule').forEach(r => {
				const ok = (!onlyHits || +r.getAttribute('data-hits') > 0) && (!q || r.getAttribute('data-text').indexOf(q) > -1 || cname.indexOf(q) > -1);
				r.style.display = ok ? '' : 'none';
				if (ok) vis++;
			});
			const filtering = q || onlyHits;
			const show = filtering ? vis > 0 : !(hideEmpty && +c.getAttribute('data-rules') == 0);
			c.style.display = show ? '' : 'none';
			if (filtering && vis > 0) c.open = true;
			if (show) anyChain = true;
		});
		t.style.display = anyChain ? '' : 'none';
	});
},
openTarget() {
	const id = decodeURIComponent((location.hash || '').substr(1));
	const el = id ? document.getElementById(id) : null;
	if (el && el.tagName == 'DETAILS') { el.open = true; el.scrollIntoView({ block: 'start' }); }
},
toolbar(tables) {
	const self = this;
	const chips = [ E('button', { 'class': 'nftp-chip' + (!this.tsel ? ' active' : ''), 'data-t': '' }, _('All tables')) ]
		.concat(tables.map(t => E('button', { 'class': 'nftp-chip' + (this.tsel == t.family + ' ' + t.name ? ' active' : ''), 'data-t': t.family + ' ' + t.name }, t.name)));
	chips.forEach(b => b.addEventListener('click', function() {
		self.tsel = this.getAttribute('data-t');
		chips.forEach(x => x.classList.toggle('active', x === this));
		self.applyFilter();
	}));
	const search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Filter rules: IP, port, interface, chain…'), 'value': this.q || '' });
	search.addEventListener('input', function() { self.q = this.value; self.applyFilter(); });
	const cb = (label, prop, title) => {
		const i = E('input', { 'type': 'checkbox' });
		i.checked = !!self[prop];
		i.addEventListener('change', function() { self[prop] = this.checked; self.applyFilter(); });
		return E('label', { 'class': 'nftp-cb', 'title': title || '' }, [ i, ' ', label ]);
	};
	const setAll = open => () => self.root.querySelectorAll('details.nftp-chain').forEach(d => { if (d.style.display != 'none') d.open = open; });
	return E('div', { 'class': 'nftp-toolbar' }, [
		E('div', { 'class': 'nftp-chips' }, chips),
		E('div', { 'class': 'nftp-tools' }, [
			search,
			cb(_('Only rules with hits'), 'onlyHits', _('Hide rules whose counter is still 0')),
			cb(_('Hide empty chains'), 'hideEmpty'),
			E('button', { 'class': 'btn cbi-button', 'click': setAll(true) }, _('Expand all')),
			E('button', { 'class': 'btn cbi-button', 'click': setAll(false) }, _('Collapse all')),
			E('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, 'refresh') }, _('Refresh counters')),
			E('button', { 'class': 'btn cbi-button', 'title': _('Original LuCI layout'), 'click': function() { location.href = L.url('admin/status/nftables/classic'); } }, _('Classic view'))
		])
	]);
},
refresh() {
	this.openState = {};
	this.root.querySelectorAll('details.nftp-chain').forEach(d => { if (d.open) this.openState[d.id] = true; });
	return this.load().then(data => {
		const fresh = this.render(data);
		const y = window.scrollY;
		this.page.parentNode.replaceChild(fresh, this.page);
		window.scrollTo(0, y);
	});
},
css() {
	return E('style', { 'type': 'text/css' }, [ `
.nftp { --nftp-ok: var(--ok, #2da44e); --nftp-err: var(--err, #e5534b); --nftp-info: var(--info, #3b82f6); --nftp-nat: #a371f7;
	--nftp-line: var(--line, rgba(127,127,127,.25)); --nftp-surface: var(--s2, rgba(127,127,127,.05)); --nftp-head: var(--s1, rgba(127,127,127,.08));
	--nftp-muted: var(--text-3, #888); --nftp-text2: var(--text-2, inherit); }
.nftp-descr { margin: .2em 0 .6em; color: var(--nftp-text2); max-width: 70em; }
.nftp-legend { font-size: .82em; color: var(--nftp-muted); margin: 0 0 .6em; display: flex; gap: 1.2em; flex-wrap: wrap; }
.nftp-legend i { display: inline-block; width: .75em; height: .75em; border-radius: 2px; margin-right: .35em; vertical-align: -1px; }
.nftp-toolbar { position: sticky; top: var(--stick-top, 0); z-index: 30; background: var(--bg, var(--nftp-head)); padding: .6em 0; margin-bottom: .9em; border-bottom: 1px solid var(--nftp-line); }
.nftp-chips { display: flex; flex-wrap: wrap; gap: .35em; margin-bottom: .5em; }
.nftp-chip { border: 1px solid var(--line-2, var(--nftp-line)); background: var(--nftp-surface); color: var(--text, inherit); border-radius: 999px; padding: .2em 1em; cursor: pointer; font: inherit; font-size: .9em; line-height: 1.5; }
.nftp-chip:hover { border-color: var(--nftp-info); }
.nftp-chip.active { background: var(--nftp-info); border-color: var(--nftp-info); color: var(--bg, #fff); font-weight: 600; }
.nftp-tools { display: flex; flex-wrap: wrap; gap: .5em; align-items: center; }
.nftp-tools input[type=search] { min-width: 16em; flex: 1 1 20em; }
.nftp-cb { white-space: nowrap; cursor: pointer; font-size: .92em; color: var(--text, inherit); display: inline-flex; align-items: center; gap: .35em; margin: 0 .3em; }
.nftp-table { margin-bottom: 1.6em; }
.nftp-table > h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: .6em; margin: .3em 0 .5em; }
.nftp-table > h3 small { font-weight: normal; color: var(--nftp-muted); font-size: .72em; }
.nftp-chain { border: 1px solid var(--nftp-line); border-radius: 8px; margin: .4em 0; overflow: hidden; background: var(--nftp-surface); }
.nftp-chain.base { border-left: 3px solid var(--nftp-info); }
.nftp-chain > summary, .nftp-chain > .nftp-summary { display: flex; flex-wrap: wrap; align-items: center; gap: .6em; padding: .5em .9em; list-style: none; }
.nftp-chain > summary { cursor: pointer; }
.nftp-chain > summary:hover { background: var(--s3, rgba(127,127,127,.08)); }
.nftp-chain > summary::-webkit-details-marker { display: none; }
.nftp-chain > summary::before { content: '›'; display: inline-block; width: .7em; font-weight: 700; color: var(--nftp-muted); transition: transform .15s; }
.nftp-chain[open] > summary::before { transform: rotate(90deg); }
.nftp-chain[open] > summary { border-bottom: 1px solid var(--nftp-line); }
.nftp-chain.empty > .nftp-summary { opacity: .6; padding-left: 2.05em; }
.nftp-cname { font-family: var(--v-mono, monospace); font-weight: 600; }
.nftp-badges { display: inline-flex; gap: .3em; flex-wrap: wrap; }
.nftp-badge { font-size: .78em; padding: .08em .6em; border-radius: 999px; white-space: nowrap; background: color-mix(in srgb, var(--nftp-muted) 18%, transparent); }
.nftp-badge small { opacity: .75; }
.nftp-badge.hook { background: color-mix(in srgb, var(--nftp-info) 18%, transparent); color: var(--nftp-info); }
.nftp-badge.ok { background: color-mix(in srgb, var(--nftp-ok) 16%, transparent); color: var(--nftp-ok); }
.nftp-badge.bad { background: color-mix(in srgb, var(--nftp-err) 16%, transparent); color: var(--nftp-err); }
.nftp-badge.nat { background: color-mix(in srgb, var(--nftp-nat) 18%, transparent); color: var(--nftp-nat); }
.nftp-csum { margin-left: auto; display: inline-flex; gap: 1.2em; font-size: .85em; color: var(--nftp-muted); font-variant-numeric: tabular-nums; }
.nftp-csum .hit { color: var(--nftp-ok); font-weight: 600; }
table.nftp-rules { width: 100%; margin: 0; border-collapse: collapse; table-layout: auto; }
table.nftp-rules th { position: static; height: auto; background: var(--nftp-head); color: var(--nftp-muted); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; padding: .45em .7em; text-align: left; border-bottom: 1px solid var(--nftp-line); }
table.nftp-rules td { padding: .45em .7em; vertical-align: top; border-top: 1px solid var(--nftp-line); }
table.nftp-rules tbody tr:first-child td { border-top: 0; }
table.nftp-rules tbody tr:hover td { background: color-mix(in srgb, var(--s3, #888) 45%, transparent); }
table.nftp-rules .nftp-idx { width: 2.4em; text-align: right; color: var(--nftp-muted); font-size: .85em; }
table.nftp-rules .nftp-ctr { width: 6.5em; white-space: nowrap; }
table.nftp-rules td.nftp-action { width: 30%; }
tr.nftp-v-ok > td:first-child { box-shadow: inset 3px 0 0 var(--nftp-ok); }
tr.nftp-v-bad > td:first-child { box-shadow: inset 3px 0 0 var(--nftp-err); }
tr.nftp-v-flow > td:first-child { box-shadow: inset 3px 0 0 var(--nftp-info); }
tr.nftp-v-nat > td:first-child { box-shadow: inset 3px 0 0 var(--nftp-nat); }
tr.nftp-v-ok td.nftp-action { color: var(--nftp-ok); }
tr.nftp-v-bad td.nftp-action { color: var(--nftp-err); }
tr.nftp-v-flow td.nftp-action { color: var(--nftp-info); }
tr.nftp-v-nat td.nftp-action { color: var(--nftp-nat); }
tr.nftp-cold td.nftp-match, tr.nftp-cold td.nftp-action { opacity: .55; }
.nftp-hits { display: inline-flex; flex-direction: column; line-height: 1.2; font-variant-numeric: tabular-nums; }
.nftp-hits small { color: var(--nftp-muted); font-size: .76em; }
.nftp-hits.hit b { color: var(--nftp-ok); }
.nftp-hits.zero, .nftp-hits.none { color: var(--nftp-muted); }
.nftp-comment { font-size: .85em; font-style: italic; color: var(--nftp-text2); margin-bottom: .2em; }
.nftp-rules .ifacebadge { margin: .1em .15em .1em 0; }
.nftp-rules .nft-set, .nftp-rules .nft-list { display: inline-block; vertical-align: middle; }
.nftp-rules .nft-set-items, .nftp-rules .nft-list-items { display: inline-block; vertical-align: middle; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.nftp-rules a { color: var(--nftp-info); }
.nftp-hookdesc { font-size: .8em; color: var(--nftp-muted); font-style: italic; }
` ]);
},
render([nft, ipt, ipt6]) {
	let has_tables = false;
	if (this.hideEmpty === undefined) this.hideEmpty = true;
	if (this.openState == null) this.checkLegacyRules(ipt, ipt6);
	if (Array.isArray(nft.nftables))
		for (let t of nft.nftables)
			if (t.hasOwnProperty('table'))
				has_tables = true;
	if (!has_tables) {
		window.location.replace(L.url('admin/status/nftables/iptables'));
		return E('em', _('Redirecting to iptables rules overview...'));
	}
	const tables = nft.nftables.filter(t => t.hasOwnProperty('table')).map(t => t.table);
	const order = { fw4: 0, zapret: 1 };
	tables.sort((a, b) => ((order[a.name] ?? 9) - (order[b.name] ?? 9)) || (a.name < b.name ? -1 : 1));

	this.root = E('div', { 'class': 'nftp-body' }, tables.map(t => this.renderTable(nft.nftables, t)));
	this.page = E('div', { 'class': 'nftp' }, [
		this.css(),
		E('h2', {}, _('Firewall rules (nftables)')),
		E('p', { 'class': 'nftp-descr' }, _('Read-only view of the rules currently loaded in the kernel. Base chains (blue edge) are where packets enter; other chains are reached by jump/goto. Click a jump target to open it.')),
		E('div', { 'class': 'nftp-legend' }, [
			E('span', {}, [ E('i', { 'style': 'background:var(--nftp-ok)' }), _('accept') ]),
			E('span', {}, [ E('i', { 'style': 'background:var(--nftp-err)' }), _('drop / reject') ]),
			E('span', {}, [ E('i', { 'style': 'background:var(--nftp-info)' }), _('jump / goto / return') ]),
			E('span', {}, [ E('i', { 'style': 'background:var(--nftp-nat)' }), _('NAT') ]),
			E('span', {}, _('faded rows = counter still 0 · “–” = rule has no counter'))
		]),
		this.toolbar(tables),
		this.root
	]);
	if (!this._hashBound) {
		this._hashBound = true;
		window.addEventListener('hashchange', () => this.openTarget());
		window.setTimeout(() => this.openTarget(), 50);
	}
	this.applyFilter();
	return this.page;
},
handleSaveApply: null,
handleSave: null,
handleReset: null
});
