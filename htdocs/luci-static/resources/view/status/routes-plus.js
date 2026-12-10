'use strict';
'require view';
'require fs';
'require rpc';
'require ui';

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

/* routes-plus: readable replacement for Status → Routing (stock view: status/routesj).
 * Data: `ip -j` (same ACL as the stock view), network.interface dump, luci-rpc getHostHints (device names). */

const callIfaceDump = rpc.declare({ object: 'network.interface', method: 'dump', expect: { interface: [] } });
const callHostHints = rpc.declare({ object: 'luci-rpc', method: 'getHostHints', expect: { '': {} } });

function ipj(args) {
	return L.resolveDefault(fs.exec('/sbin/ip', args), {}).then(r => {
		try { return JSON.parse(r.stdout || '[]'); } catch (e) { return []; }
	});
}

function ipKey(a) {
	if (!a) return '';
	if (a.indexOf(':') < 0)
		return a.split(/[./]/).map((x, i) => i < 4 ? ('00' + x).slice(-3) : x).join('.');
	return a;
}

const TABLES = {
	main: [ _('main'), _('Normal routing table') ],
	local: [ _('local'), _('Addresses that belong to the router itself (kernel managed)') ],
	default: [ _('default'), _('Fallback table (normally empty)') ],
	'52': [ _('52 · Tailscale'), _('Routes to Tailscale peers, used via policy rule 5270') ]
};

const PROTOS = {
	kernel: [ _('connected'), _('Added automatically because the router has an address in this network') ],
	static: [ _('static'), _('Configured route (netifd: interface gateway or static route)') ],
	boot: [ _('boot'), _('Added at boot / by a script') ],
	dhcp: [ _('DHCP'), _('Learned from a DHCP server') ],
	ra: [ _('RA'), _('Learned from an IPv6 router advertisement') ],
	redirect: [ _('redirect'), _('ICMP redirect') ]
};

const NUD = {
	REACHABLE: [ 'ok', _('Confirmed reachable recently') ],
	STALE: [ 'idle', _('Known, not confirmed recently (normal for idle devices)') ],
	DELAY: [ 'idle', _('Being re-checked') ],
	PROBE: [ 'idle', _('Being re-checked') ],
	PERMANENT: [ 'ok', _('Static entry') ],
	NOARP: [ 'idle', _('No ARP needed') ],
	INCOMPLETE: [ 'bad', _('Lookup in progress / no answer yet') ],
	FAILED: [ 'bad', _('No device answered at this address') ]
};

return view.extend({
	tab: 'routes',
	fam: 4,
	q: '',
	showLocal: false,
	showFailed: false,

	load() {
		return Promise.all([
			callIfaceDump(),
			L.resolveDefault(callHostHints(), {}),
			ipj([ '-4', '-j', 'route', 'show', 'table', 'all' ]),
			ipj([ '-6', '-j', 'route', 'show', 'table', 'all' ]),
			ipj([ '-4', '-j', 'rule', 'show' ]),
			ipj([ '-6', '-j', 'rule', 'show' ]),
			ipj([ '-4', '-j', 'neigh', 'show' ]),
			ipj([ '-6', '-j', 'neigh', 'show' ])
		]);
	},

	/* --- helpers ----------------------------------------------------------- */

	ifaceOf(dev) {
		return this.l3map[dev] || this.devmap[dev] || null;
	},

	ifBadge(dev) {
		const n = this.ifaceOf(dev);
		return E('span', { 'class': 'rp-if', 'title': _('Linux device: %s').format(dev || '?') }, [
			E('b', {}, n || dev || '?'), n && n != dev ? E('small', {}, ' ' + dev) : ''
		]);
	},

	tag(text, cls, title) {
		return E('span', { 'class': 'rp-tag ' + (cls || ''), 'title': title || '' }, text);
	},

	hostName(mac, ip) {
		const h = mac ? this.hints[mac.toUpperCase()] : null;
		if (h && h.name) return h.name;
		for (const m in this.hints) {
			const x = this.hints[m];
			if ((x.ipaddrs || []).includes(ip) || (x.ip6addrs || []).includes(ip)) return x.name || null;
		}
		return null;
	},

	match(row) {
		const q = this.q.trim().toLowerCase();
		return !q || row.toLowerCase().indexOf(q) > -1;
	},

	/* --- summary ----------------------------------------------------------- */

	card(title, main, sub, cls) {
		return E('div', { 'class': 'rp-card ' + (cls || '') }, [
			E('div', { 'class': 'rp-card-t' }, title),
			E('div', { 'class': 'rp-card-v' }, main),
			E('div', { 'class': 'rp-card-s' }, sub)
		]);
	},

	renderCards() {
		const d4 = this.r4.find(r => r.dst == 'default' && !r.table);
		const d6 = this.r6.find(r => r.dst == 'default' && !r.table);
		const wanIf = d4 ? this.ifaceOf(d4.dev) : null;
		const wanNet = this.nets.find(n => n.interface == wanIf);
		const pub = wanNet && (wanNet['ipv4-address'] || [])[0];
		const lans = this.r4.filter(r => !r.table && r.protocol == 'kernel' && r.dst.indexOf('/') > 0);
		const nb = this.n4.concat(this.n6).filter(n => !(n.state || []).some(s => s == 'FAILED' || s == 'INCOMPLETE'));
		const reach = nb.filter(n => (n.state || []).includes('REACHABLE')).length;

		return E('div', { 'class': 'rp-cards' }, [
			this.card(_('IPv4 internet'),
				d4 ? [ E('span', { 'class': 'rp-dot ok' }), wanIf || d4.dev ] : [ E('span', { 'class': 'rp-dot bad' }), _('No default route') ],
				d4 ? [ _('via %s').format(d4.gateway || _('direct')), pub ? [ ' · ', _('public IP %s').format(pub.address) ] : '' ] : _('Devices cannot reach the internet over IPv4')),
			this.card(_('IPv6 internet'),
				d6 ? [ E('span', { 'class': 'rp-dot ok' }), this.ifaceOf(d6.dev) || d6.dev ] : [ E('span', { 'class': 'rp-dot off' }), _('Not configured') ],
				d6 ? _('via %s').format(d6.gateway || _('direct')) : _('No IPv6 default route – the ISP link carries IPv4 only')),
			this.card(_('Local networks'), '' + lans.length,
				lans.map(r => '%s %s'.format(this.ifaceOf(r.dev) || r.dev, r.dst)).join(' · ') || '-'),
			this.card(_('Devices seen'), '' + nb.length, _('%d reachable right now · from the ARP/neighbour table').format(reach))
		]);
	},

	/* --- routes ------------------------------------------------------------ */

	renderRoutes() {
		const list = (this.fam == 4 ? this.r4 : this.r6).filter(r => !(r.dst == 'fe80::/64' || r.dst == 'ff00::/8' || r.type == 'multicast' || r.type == 'anycast'));
		const groups = {};
		for (const r of list) {
			const t = r.table || 'main';
			if (t == 'local' && !this.showLocal) continue;
			(groups[t] = groups[t] || []).push(r);
		}
		const order = t => ({ main: 0, '52': 1, default: 2, local: 9 })[t] ?? 5;
		const nLocal = list.filter(r => r.table == 'local').length;
		const out = [];
		let shown = 0;

		for (const t of Object.keys(groups).sort((a, b) => order(a) - order(b))) {
			const rows = groups[t].slice().sort((a, b) => (a.dst == 'default' ? -1 : b.dst == 'default' ? 1 : 0) || (ipKey(a.dst) < ipKey(b.dst) ? -1 : 1)).map(r => {
				const isDef = r.dst == 'default';
				const dst = isDef ? (this.fam == 4 ? '0.0.0.0/0' : '::/0') : r.dst;
				const net = this.ifaceOf(r.dev);
				let what = '';
				if (isDef) what = _('Internet (everything else)');
				else if (t == '52') what = _('Tailscale peer');
				else if (r.type == 'local') what = _('address of this router');
				else if (r.type == 'broadcast') what = _('broadcast');
				else if (r.protocol == 'kernel' && r.dst.indexOf('/') > 0) what = _('network "%s"').format(net || r.dev);
				else if (r.protocol == 'kernel') what = _('ISP gateway (point-to-point)');
				const pr = PROTOS[r.protocol] || [ r.protocol || '-', '' ];
				const text = [ dst, what, r.gateway, r.dev, net, r.prefsrc, r.protocol, t ].join(' ');
				if (!this.match(text)) return null;
				shown++;
				return E('tr', { 'class': isDef ? 'rp-default' : '' }, [
					E('td', {}, [ E('code', {}, dst), what ? E('div', { 'class': 'rp-sub' }, what) : '' ]),
					E('td', {}, r.gateway ? [ E('code', {}, r.gateway) ] : E('span', { 'class': 'rp-dim', 'title': _('The destination is on a directly attached link') }, _('direct'))),
					E('td', {}, this.ifBadge(r.dev)),
					E('td', {}, r.prefsrc ? E('code', {}, r.prefsrc) : E('span', { 'class': 'rp-dim' }, '–')),
					E('td', { 'class': 'rp-num' }, r.metric != null ? '' + r.metric : E('span', { 'class': 'rp-dim' }, '–')),
					E('td', {}, r.protocol ? this.tag(pr[0], r.protocol == 'kernel' ? '' : 'info', pr[1]) : E('span', { 'class': 'rp-dim', 'title': _('Added by a program (e.g. Tailscale) without a protocol tag') }, '–'))
				]);
			}).filter(Boolean);
			if (!rows.length) continue;
			const ti = TABLES[t] || [ _('table %s').format(t), '' ];
			out.push(E('div', { 'class': 'rp-group' }, [
				E('div', { 'class': 'rp-group-h' }, [ E('b', {}, _('Table %s').format(ti[0])), E('span', {}, ti[1]), E('span', { 'class': 'rp-count' }, _('%d routes').format(rows.length)) ]),
				E('table', { 'class': 'rp-table' }, [
					E('thead', {}, E('tr', {}, [
						E('th', {}, _('Destination')), E('th', {}, _('Next hop')), E('th', {}, _('Interface')),
						E('th', { 'title': _('Source address the router uses for traffic on this route') }, _('Source')),
						E('th', { 'class': 'rp-num', 'title': _('Lower metric wins when several routes match') }, _('Metric')),
						E('th', {}, _('Origin'))
					])),
					E('tbody', {}, rows)
				])
			]));
		}
		const opts = E('label', { 'class': 'rp-opt' }, [
			E('input', { 'type': 'checkbox', 'checked': this.showLocal ? '' : null, 'change': ev => { this.showLocal = ev.target.checked; this.redraw(); } }),
			' ', _('Show the router\'s own addresses (table local, %d)').format(nLocal)
		]);
		return [ opts, out.length ? out : this.empty() ];
	},

	/* --- neighbours ---------------------------------------------------------- */

	renderNeigh() {
		const list = (this.fam == 4 ? this.n4 : this.n6).filter(n => !/^fe[89a-f][0-9a-f]:/.test(n.dst));
		const bad = n => (n.state || []).some(s => s == 'FAILED' || s == 'INCOMPLETE');
		const nFailed = list.filter(bad).length;
		const groups = {};
		for (const n of list) {
			if (bad(n) && !this.showFailed) continue;
			const ifn = this.ifaceOf(n.dev) || n.dev;
			(groups[ifn] = groups[ifn] || []).push(n);
		}
		const out = [];
		for (const ifn of Object.keys(groups).sort((a, b) => (a == 'lan' ? -1 : b == 'lan' ? 1 : a < b ? -1 : 1))) {
			const rows = groups[ifn].slice().sort((a, b) => ipKey(a.dst) < ipKey(b.dst) ? -1 : 1).map(n => {
				const st = (n.state || [ '?' ])[0];
				const sm = NUD[st] || [ 'idle', '' ];
				const name = this.hostName(n.lladdr, n.dst);
				const text = [ n.dst, n.lladdr, name, st, ifn, n.dev ].join(' ');
				if (!this.match(text)) return null;
				return E('tr', { 'class': sm[0] == 'bad' ? 'rp-failed' : '' }, [
					E('td', {}, name ? E('b', {}, name) : E('span', { 'class': 'rp-dim' }, _('unknown'))),
					E('td', {}, E('code', {}, n.dst)),
					E('td', {}, n.lladdr ? E('code', { 'class': 'rp-mac' }, n.lladdr.toUpperCase()) : E('span', { 'class': 'rp-dim' }, '–')),
					E('td', {}, this.tag(st.charAt(0) + st.slice(1).toLowerCase(), sm[0], sm[1]))
				]);
			}).filter(Boolean);
			if (!rows.length) continue;
			out.push(E('div', { 'class': 'rp-group' }, [
				E('div', { 'class': 'rp-group-h' }, [ E('b', {}, ifn), E('span', {}, groups[ifn][0].dev != ifn ? groups[ifn][0].dev : ''), E('span', { 'class': 'rp-count' }, _('%d devices').format(rows.length)) ]),
				E('table', { 'class': 'rp-table' }, [
					E('thead', {}, E('tr', {}, [ E('th', {}, _('Name')), E('th', {}, _('IP address')), E('th', {}, _('MAC address')), E('th', {}, _('State')) ])),
					E('tbody', {}, rows)
				])
			]));
		}
		const opts = E('label', { 'class': 'rp-opt' }, [
			E('input', { 'type': 'checkbox', 'checked': this.showFailed ? '' : null, 'change': ev => { this.showFailed = ev.target.checked; this.redraw(); } }),
			' ', _('Show failed lookups (%d) – addresses that were asked for but nobody answered').format(nFailed)
		]);
		return [ E('p', { 'class': 'rp-help' }, _('Devices the router has exchanged packets with recently (ARP / NDP cache). Names come from DHCP leases and static hosts.')), opts, out.length ? out : this.empty() ];
	},

	/* --- policy rules ------------------------------------------------------ */

	explainRule(r) {
		const tsMark = r.fwmark == '0x80000' && r.fwmask == '0xff0000';
		if (r.table == 'local' && r.priority == 0) return _('Packets for the router\'s own addresses');
		if (tsMark && r.table == 'main') return _('Tailscale\'s own encrypted packets: route them normally, never into the tunnel (avoids loops)');
		if (tsMark && r.table == 'default') return _('… or via the fallback table');
		if (tsMark) return _('… otherwise drop them instead of leaking them into the tunnel');
		if (r.table == '52') return _('Send traffic for Tailscale peers into the tunnel');
		if (r.table == 'main' && r.priority == 32766) return _('Everything else: normal routing');
		if (r.table == 'default' && r.priority == 32767) return _('Last resort (table normally empty)');
		return '';
	},

	renderRules() {
		const list = this.fam == 4 ? this.ru4 : this.ru6;
		const rows = list.map(r => {
			const cond = [];
			if (r.not === null) cond.push('not');
			cond.push(r.src && r.src != 'all' ? _('from %s').format(r.srclen ? r.src + '/' + r.srclen : r.src) : _('from any'));
			if (r.dst) cond.push(_('to %s').format(r.dstlen ? r.dst + '/' + r.dstlen : r.dst));
			if (r.iif) cond.push(_('in %s').format(r.iif));
			if (r.oif) cond.push(_('out %s').format(r.oif));
			if (r.fwmark) cond.push(_('mark %s').format(r.fwmark + (r.fwmask ? '/' + r.fwmask : '')));
			if (r.ipproto) cond.push(r.ipproto);
			if (r.dport) cond.push(_('port %s').format(r.dport));
			if (r.uidrange) cond.push(_('uid %s').format(r.uidrange));
			const act = r.action && r.action != 'to_tbl'
				? this.tag(r.action, r.action == 'unreachable' || r.action == 'blackhole' || r.action == 'prohibit' ? 'bad' : '')
				: [ _('use table'), ' ', this.tag((TABLES[r.table] || [ r.table ])[0], 'info', (TABLES[r.table] || [ '', '' ])[1]) ];
			const why = this.explainRule(r);
			const text = [ r.priority, cond.join(' '), r.table, r.action, why ].join(' ');
			if (!this.match(text)) return null;
			return E('tr', {}, [
				E('td', { 'class': 'rp-num rp-dim' }, '' + r.priority),
				E('td', {}, E('code', {}, cond.join(' '))),
				E('td', {}, act),
				E('td', { 'class': 'rp-sub' }, why)
			]);
		}).filter(Boolean);
		return [
			E('p', { 'class': 'rp-help' }, _('For every packet the kernel walks these rules from the lowest number up; the first rule that matches decides which routing table is used.')),
			rows.length ? E('div', { 'class': 'rp-group' }, E('table', { 'class': 'rp-table' }, [
				E('thead', {}, E('tr', {}, [ E('th', { 'class': 'rp-num' }, _('Prio')), E('th', {}, _('When')), E('th', {}, _('Then')), E('th', {}, _('Meaning')) ])),
				E('tbody', {}, rows)
			])) : this.empty()
		];
	},

	empty() {
		return E('div', { 'class': 'rp-empty' }, this.q ? _('Nothing matches the filter') : _('No entries'));
	},

	/* --- page -------------------------------------------------------------- */

	redraw() {
		const counts = {
			routes: (this.fam == 4 ? this.r4 : this.r6).filter(r => r.table != 'local' && r.type != 'multicast' && r.type != 'anycast' && r.dst != 'fe80::/64').length,
			neigh: (this.fam == 4 ? this.n4 : this.n6).filter(n => !(n.state || []).some(s => s == 'FAILED' || s == 'INCOMPLETE') && !/^fe[89a-f][0-9a-f]:/.test(n.dst)).length,
			rules: (this.fam == 4 ? this.ru4 : this.ru6).length
		};
		for (const b of this.tabBtns) {
			const k = b.getAttribute('data-k');
			b.classList.toggle('active', k == this.tab);
			b.lastChild.textContent = '' + counts[k];
		}
		for (const b of this.famBtns)
			b.classList.toggle('active', +b.getAttribute('data-f') == this.fam);
		const body = this.tab == 'routes' ? this.renderRoutes() : this.tab == 'neigh' ? this.renderNeigh() : this.renderRules();
		this.body.replaceChildren(...[].concat(body).flat());
	},

	css() {
		return E('style', {}, `
.rp { --rp-ok: var(--ok, #2da44e); --rp-err: var(--err, #e5534b); --rp-info: var(--info, #3b82f6); --rp-warn: var(--warn, #d29922);
	--rp-line: var(--line, rgba(127,127,127,.25)); --rp-surface: var(--s2, rgba(127,127,127,.05)); --rp-head: var(--s1, rgba(127,127,127,.08));
	--rp-muted: var(--text-3, #888); --rp-text2: var(--text-2, inherit); }
.rp-descr { margin: .2em 0 .9em; color: var(--rp-text2); }
.rp-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .7em; margin-bottom: 1em; }
.rp-card { background: var(--rp-surface); border: 1px solid var(--rp-line); border-radius: 8px; padding: .7em .9em; min-width: 0; }
.rp-card-t { font-size: .75em; text-transform: uppercase; letter-spacing: .05em; color: var(--rp-muted); font-weight: 600; }
.rp-card-v { font-size: 1.3em; font-weight: 600; margin: .15em 0 .25em; display: flex; align-items: center; gap: .45em; }
.rp-card-s { font-size: .8em; color: var(--rp-muted); overflow-wrap: anywhere; }
.rp-dot { width: .6em; height: .6em; border-radius: 50%; display: inline-block; background: var(--rp-muted); flex: none; }
.rp-dot.ok { background: var(--rp-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--rp-ok) 25%, transparent); }
.rp-dot.bad { background: var(--rp-err); }
.rp-toolbar { position: sticky; top: var(--stick-top, 0); z-index: 30; background: var(--bg, var(--rp-head)); display: flex; flex-wrap: wrap; gap: .6em; align-items: center; padding: .55em 0; border-bottom: 1px solid var(--rp-line); margin-bottom: .8em; }
.rp-seg { display: inline-flex; border: 1px solid var(--line-2, var(--rp-line)); border-radius: 8px; overflow: hidden; }
.rp-seg button { background: transparent; color: var(--text, inherit); border: 0; padding: .4em .95em; cursor: pointer; font: inherit; font-size: .92em; display: inline-flex; gap: .45em; align-items: center; }
.rp-seg button + button { border-left: 1px solid var(--line-2, var(--rp-line)); }
.rp-seg button:hover { background: var(--s3, rgba(127,127,127,.1)); }
.rp-seg button.active { background: var(--rp-info); color: var(--bg, #fff); font-weight: 600; }
.rp-seg button small { font-size: .78em; padding: 0 .45em; border-radius: 999px; background: color-mix(in srgb, currentColor 18%, transparent); }
.rp-toolbar input[type=search] { flex: 1 1 16em; min-width: 12em; }
.rp-opt { display: inline-flex; gap: .35em; align-items: center; font-size: .88em; color: var(--rp-text2); margin: 0 0 .6em; cursor: pointer; }
.rp-help { color: var(--rp-muted); font-size: .88em; margin: 0 0 .5em; }
.rp-group { border: 1px solid var(--rp-line); border-radius: 8px; overflow: auto; background: var(--rp-surface); margin-bottom: .9em; }
.rp-group-h { display: flex; flex-wrap: wrap; gap: .7em; align-items: baseline; padding: .55em .8em; border-bottom: 1px solid var(--rp-line); }
.rp-group-h span { color: var(--rp-muted); font-size: .85em; }
.rp-group-h .rp-count { margin-left: auto; }
table.rp-table { width: 100%; border-collapse: collapse; margin: 0; }
table.rp-table th { position: static; height: auto; background: var(--rp-head); color: var(--rp-muted); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .5em .8em; border-bottom: 1px solid var(--rp-line); white-space: nowrap; }
table.rp-table td { padding: .45em .8em; border-top: 1px solid var(--rp-line); vertical-align: middle; }
table.rp-table tbody tr:first-child td { border-top: 0; }
table.rp-table tbody tr:hover td { background: color-mix(in srgb, var(--s3, #888) 45%, transparent); }
table.rp-table code { font-family: var(--v-mono, monospace); font-size: .9em; background: none; padding: 0; }
.rp-mac { color: var(--rp-text2); }
.rp-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; width: 1%; }
.rp-sub { font-size: .8em; color: var(--rp-muted); }
.rp-dim { color: var(--rp-muted); }
tr.rp-default td { background: color-mix(in srgb, var(--rp-ok) 8%, transparent); }
tr.rp-default td:first-child { box-shadow: inset 3px 0 0 var(--rp-ok); }
tr.rp-failed td { opacity: .6; }
.rp-if b { font-weight: 600; }
.rp-if small { color: var(--rp-muted); font-family: var(--v-mono, monospace); }
.rp-tag { display: inline-block; font-size: .78em; padding: .05em .6em; border-radius: 999px; background: color-mix(in srgb, var(--rp-muted) 18%, transparent); color: var(--rp-text2); white-space: nowrap; cursor: default; }
.rp-tag[title]:not([title='']) { cursor: help; }
.rp-tag.ok { background: color-mix(in srgb, var(--rp-ok) 16%, transparent); color: var(--rp-ok); }
.rp-tag.bad { background: color-mix(in srgb, var(--rp-err) 16%, transparent); color: var(--rp-err); }
.rp-tag.info { background: color-mix(in srgb, var(--rp-info) 16%, transparent); color: var(--rp-info); }
.rp-empty { padding: 1.5em; text-align: center; color: var(--rp-muted); border: 1px dashed var(--rp-line); border-radius: 8px; }
`);
	},

	render([ nets, hints, r4, r6, ru4, ru6, n4, n6 ]) {
		this.nets = nets || [];
		this.hints = hints || {};
		this.r4 = r4; this.r6 = r6; this.ru4 = ru4; this.ru6 = ru6; this.n4 = n4; this.n6 = n6;
		this.l3map = {}; this.devmap = {};
		for (const n of this.nets) {
			if (n.l3_device && n.up !== false) this.l3map[n.l3_device] = this.l3map[n.l3_device] || n.interface;
			if (n.device && !this.devmap[n.device]) this.devmap[n.device] = n.interface;
		}

		const seg = (items, cls, onclick) => items.map(([ k, label ]) => {
			const b = E('button', { 'data-k': k, 'data-f': k }, [ label, ' ', E('small', {}, '') ]);
			b.addEventListener('click', () => onclick(k));
			return b;
		});
		this.tabBtns = seg([ [ 'routes', _('Routes') ], [ 'neigh', _('Devices') ], [ 'rules', _('Policy rules') ] ], '', k => { this.tab = k; this.redraw(); });
		this.famBtns = [ [ 4, 'IPv4' ], [ 6, 'IPv6' ] ].map(([ f, l ]) => {
			const b = E('button', { 'data-f': f }, l);
			b.addEventListener('click', () => { this.fam = f; this.redraw(); });
			return b;
		});
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Filter: IP, network, device name, MAC…') });
		search.addEventListener('input', () => { this.q = search.value; this.redraw(); });

		this.body = E('div');
		const page = E('div', { 'class': 'rp' }, [
			this.css(),
			E('h2', {}, _('Routing')),
			E('p', { 'class': 'rp-descr' }, _('Where the router sends packets: routes (which way to each network), devices it currently talks to on each network, and policy rules that pick a routing table.')),
			this.renderCards(),
			E('div', { 'class': 'rp-toolbar' }, [
				E('div', { 'class': 'rp-seg' }, this.tabBtns),
				E('div', { 'class': 'rp-seg' }, this.famBtns),
				search,
				E('button', { 'class': 'btn cbi-button', 'click': () => { location.href = L.url('admin/status/routesj/classic'); } }, _('Classic view'))
			]),
			this.body
		]);
		this.redraw();
		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
