// node src/dashboard/build.js -> root/usr/share/kwrt-vantage-plus/overview.js + insight.js + layout.js  (patches the Vantage dashboard shown as Home)
// Inputs (luci-app-vantage 1.0.3-r9):
//   overview.orig.js = /www/luci-static/resources/view/vantage/overview.js
//   insight.orig.js  = /www/luci-static/resources/vantage/insight.js
// 1. "Clients" counted only Wi-Fi stations: relabelled "Wi-Fi clients", plus all devices online (luci getOnlineUsers)
// 2. memory warning only under real pressure: RAM >= 90 % used AND swap already in use (or no swap)
// 3. weak signal threshold -75 -> -80 dBm (a phone in the next room is not a fault)
// 4. Wireless networks tile hidden by default (same data as the radio cards; Layout can show it again)
// 5. radio cards titled by their SSIDs (the 2.4 GHz card said "radio1"), generation as a small suffix
// 6. no Noise row / note when the driver does not report noise (ath11k never does)
// 7. wide layout: Top talkers under Wi-Fi clients instead of below System, so the two columns end closer
//   layout.orig.js = /www/luci-static/resources/vantage/layout.js
const fs = require('fs'), path = require('path'), d = __dirname;
const OUT = process.argv[2] || path.join(d, '../../root/usr/share/kwrt-vantage-plus');

function patch(name, edits) {
	let t = fs.readFileSync(path.join(d, name + '.orig.js'), 'utf8');
	for (const [a, b] of edits) {
		const n = t.split(a).length - 1;
		if (n != 1) throw new Error(name + ': expected 1 match, got ' + n + ': ' + a.slice(0, 80));
		t = t.replace(a, () => b);
	}
	new Function(t.replace(/'(use strict|require [^']+)';/g, ''));
	fs.writeFileSync(path.join(OUT, name + '.js'), t);
	console.log('built', name + '.js', t.length);
}

patch('overview', [
	// rpc for the number of devices online (same call as Quick Setup → Overview)
	["var callAccess = rpc.declare(",
	 "var callOnline = rpc.declare({ object: 'luci', method: 'getOnlineUsers', expect: { '': {} } });\t/* kwrt-vantage-plus */\nvar callAccess = rpc.declare("],
	// refresh the online count alongside each poll; paint picks it up
	["\treturn this.fetch().then(function(raw) {\n\t\t\tself.ingest(raw);",
	 "\tL.resolveDefault(callOnline(), {}).then(function(r) { if (typeof r.onlineusers === 'number') self.vpOnline = r.onlineusers; });\n\t\treturn this.fetch().then(function(raw) {\n\t\t\tself.ingest(raw);"],
	["\t\tpoll.add(L.bind(this.refresh, this), POLL_S);\n",
	 "\t\tpoll.add(L.bind(this.refresh, this), POLL_S);\n\t\tL.resolveDefault(callOnline(), {}).then(function(r) { if (typeof r.onlineusers === 'number') { self.vpOnline = r.onlineusers; self.paintHead(); self.paintLive(); } });\n"],
	// headline: "7 devices online · 2 on Wi-Fi"
	["\t\t\tthis.m.wired ? null : clients === 1 ? _('1 client') : _('%d clients').format(clients) ].filter(Boolean).join('  ·  '));",
	 "\t\t\tthis.vpOnline != null ? (this.vpOnline === 1 ? _('1 device online') : _('%d devices online').format(this.vpOnline)) : null,\n\t\t\tthis.m.wired ? null : _('%d on Wi-Fi').format(clients) ].filter(Boolean).join('  ·  '));"],
	// KPI under the network path
	["\t\t\tkpi(_('Clients'), String(m.clients.length), bandText || _('none connected'), 'plain',",
	 "\t\t\tkpi(_('Wi-Fi clients'), String(m.clients.length), (bandText || _('none connected')) + (this.vpOnline != null ? ' · ' + _('%d devices online').format(this.vpOnline) : ''), 'plain',"],
	// tile titles
	["\t\t\ttileHead('users', _('Clients'), [ el.count ]),", "\t\t\ttileHead('users', _('Wi-Fi clients'), [ el.count ]),"],
	["clients: _('Clients'),", "clients: _('Wi-Fi clients'),"],
	["\t\t\t\t\tE('span', { 'class': 'vt-radio-name' }, [ r.gen || r.id ]),",
	 "\t\t\t\t\tE('span', { 'class': 'vt-radio-name' }, [ (m.ssids || []).filter(function(s) { return s.radio === r.id && s.ssid; }).map(function(s) { return s.ssid; }).join(', ') || r.gen || r.id,\n\t\t\t\t\t\tr.gen ? E('span', { 'class': 'vt-muted', 'style': 'font-weight:400;font-size:.8em;margin-left:6px' }, [ r.gen ]) : '' ]),"],
	["\t\t\t\t\tkv(_('Noise'), r.noise != null ? E('span', { 'class': 'vt-tn' }, [ fmt.dbm(r.noise) ]) : E('span', { 'class': 'vt-muted', 'title': _('The driver reports a placeholder value, so no noise floor or SNR is shown') }, [ _('not reported') ])),",
	 "\t\t\t\t\tr.noise != null ? kv(_('Noise'), E('span', { 'class': 'vt-tn' }, [ fmt.dbm(r.noise) ])) : '',"]
]);

patch('insight', [
	["\t\t\tif (r.noise == null && r.noiseRaw != null) notes.push({ level: 'muted', text: _('Noise floor not reported by the driver') });",
	 "\t\t\t/* kwrt-vantage-plus: no note for a missing noise floor (ath11k never reports it) */"],
	["var WEAK_DBM = -75;", "var WEAK_DBM = -80;\t/* kwrt-vantage-plus: was -75 */"],
	["\t\t\tout.push({ id: 'memory', level: mem.usedPct >= 90 ? 'err' : mem.usedPct >= 80 ? 'warn' : 'ok', title: _('Memory'),",
	 "\t\t\t/* kwrt-vantage-plus: Linux keeps RAM full of cache; it is a problem only when swap starts to fill too */\n\t\t\tvar sw = dev.swap, swapPct = sw && sw.total ? num(sw.usedPct) : null;\n\t\t\tvar memLevel = swapPct == null ? (mem.usedPct >= 95 ? 'err' : mem.usedPct >= 90 ? 'warn' : 'ok')\n\t\t\t\t: (mem.usedPct >= 90 && swapPct >= 60 ? 'err' : mem.usedPct >= 90 && swapPct >= 25 ? 'warn' : 'ok');\n\t\t\tout.push({ id: 'memory', level: memLevel, title: _('Memory'),"]
]);

patch('layout', [
	["\t\treturn src.map(function(d) { return self.fit({ id: d[0], c: d[1], w: d[2] }, tier); });",
	 "\t\treturn src.map(function(d) { return self.fit({ id: d[0], c: d[1], w: d[2], hide: d[3] === true }, tier); });\t/* kwrt-vantage-plus: [ id, column, width, hidden ] */"],
	["[ 'clients', 0, 3 ], [ 'sys', 3, 1 ], [ 'talk', 3, 1 ], [ 'ssids', 3, 1 ] ],", "[ 'clients', 0, 3 ], [ 'sys', 3, 1 ], [ 'talk', 0, 3 ], [ 'ssids', 3, 1, true ] ],"],
	["[ 'talk', 1, 1 ], [ 'ssids', 1, 1 ] ],", "[ 'talk', 1, 1 ], [ 'ssids', 1, 1, true ] ],"],
	["[ 'hero', 0, 1 ], [ 'ssids', 0, 1 ], [ 'chart', 0, 1 ]", "[ 'hero', 0, 1 ], [ 'ssids', 0, 1, true ], [ 'chart', 0, 1 ]"]
]);
