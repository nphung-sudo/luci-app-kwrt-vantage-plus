'use strict';
'require view';
'require rpc';
'require uci';
'require poll';
'require dom';

// Quick Setup → Overview: one screen with Internet, devices, Wi-Fi and router health, each linking to where it is changed.

var callIfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { 'interface': [] } });
var callNetDevs = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices', expect: { '': {} } });
var callWifi = rpc.declare({ object: 'luci-rpc', method: 'getWirelessDevices', expect: { '': {} } });
var callLeases = rpc.declare({ object: 'luci-rpc', method: 'getDHCPLeases', params: ['family'], expect: { 'dhcp_leases': [] } });
var callAssoc = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: ['device'], expect: { results: [] } });
var callSysInfo = rpc.declare({ object: 'system', method: 'info' });
var callBoard = rpc.declare({ object: 'system', method: 'board' });
var callCpu = rpc.declare({ object: 'luci', method: 'getCPUUsage', expect: { cpuusage: '' } });
var callTemp = rpc.declare({ object: 'luci', method: 'getTempInfo', expect: { tempinfo: '' } });
var callOnline = rpc.declare({ object: 'luci', method: 'getOnlineUsers', expect: { '': {} } });

var QS_CSS = ".qs-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.qs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; margin-top: 14px; }\n.qs-card { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 12px; padding: 14px 16px; background: var(--s1, transparent); }\n.qs-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }\n.qs-title { font-weight: 600; }\n.qs-link { font-size: .85em; }\n.qs-sub { color: var(--text-3, #888); font-size: .82em; }\n.qs-k { color: var(--text-2, #999); }\n.qs-kv { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: .9em; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-kv .qs-v { text-align: right; overflow-wrap: anywhere; }\n.qs-state { display: flex; align-items: center; gap: 8px; font-size: 1.25em; font-weight: 600; }\n.qs-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--err, #e5534b); }\n.qs-state.ok .qs-dot { background: var(--ok, #3fb950); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok, #3fb950) 20%, transparent); }\n.qs-state.bad { color: var(--err, #e5534b); }\n.qs-rates { display: flex; gap: 32px; margin: 12px 0; }\n.qs-rates > div { display: flex; flex-direction: column; }\n.qs-rates b { font-size: 1.4em; font-variant-numeric: tabular-nums; }\n.qs-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); column-gap: 28px; }\n.qs-big { font-size: 2em; font-weight: 600; margin-bottom: 6px; }\n.qs-ap { padding: 6px 0; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-ap:first-child { border-top: 0; }\n.qs-off { opacity: .55; }\n.qs-section { padding: 12px 16px; }\n.qs-bad { color: var(--err, #e5534b); }\n.qs-warn { color: var(--warn, #d29922); }\n.qs-note { margin: 10px 0; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.qs-qr { display: inline-block; background: #fff; padding: 10px; border-radius: 8px; }\n.qs-qr svg { display: block; width: 180px; height: 180px; }\n.qs-pw { display: flex; gap: 6px; }\n.qs-pw input { flex: 1; min-width: 0; }\n.qs-actions { margin-top: 10px; display: flex; justify-content: flex-end; }\n.qs-card .cbi-value { padding-left: 0; padding-right: 0; }";

function fmtDur(s) {
	s = Math.max(0, Math.floor(s || 0));
	var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return d ? _('%dd %dh').format(d, h) : h ? _('%dh %dm').format(h, m) : _('%dm').format(m);
}
function fmtRate(bps) {
	if (bps == null) return '…';
	var b = bps * 8;
	return b >= 1e6 ? (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) + ' Mbit/s' : b >= 1e3 ? (b / 1e3).toFixed(0) + ' kbit/s' : b.toFixed(0) + ' bit/s';
}
function fmtBytes(n) {
	var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
	while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
	return n.toFixed(i > 1 ? 1 : 0) + ' ' + u[i];
}
function ip2n(ip) { return ip.split('.').reduce(function(a, b) { return a * 256 + (+b); }, 0); }
function inNet(ip, a) { if (!ip || !a) return false; var m = a.mask; var size = Math.pow(2, 32 - m); return Math.floor(ip2n(ip) / size) == Math.floor(ip2n(a.address) / size); }
function band(radio) {
	var b = radio && radio.config && radio.config.band;
	return b == '2g' ? '2.4 GHz' : b == '5g' ? '5 GHz' : b == '6g' ? '6 GHz' : '';
}

return view.extend({
	load: function() {
		return Promise.all([
			L.resolveDefault(callIfaces(), []),
			L.resolveDefault(callWifi(), {}),
			L.resolveDefault(callLeases(4), []),
			L.resolveDefault(callBoard(), {}),
			L.resolveDefault(uci.load('wireless'), null)
		]);
	},

	qsUplink: function(ifs) {
		var up = null;
		ifs.forEach(function(i) {
			if (up || !i.up) return;
			(i.route || []).forEach(function(r) { if (r.target == '0.0.0.0' && r.mask == 0) up = i; });
		});
		return up;
	},

	card: function(title, icon, body, link, linkText) {
		return E('div', { 'class': 'qs-card' }, [
			E('div', { 'class': 'qs-head' }, [E('span', { 'class': 'qs-title' }, title), link ? E('a', { 'class': 'qs-link', 'href': L.url(link) }, linkText + ' ›') : '']),
			E('div', { 'class': 'qs-body' }, body)
		]);
	},
	kv: function(k, v) { return E('div', { 'class': 'qs-kv' }, [E('span', { 'class': 'qs-k' }, k), E('span', { 'class': 'qs-v' }, v)]); },

	render: function(data) {
		var self = this;
		if (!document.getElementById('quick-setup-style')) document.head.appendChild(E('style', { 'id': 'quick-setup-style' }, QS_CSS));
		this.board = data[3] || {};
		this.hosts = {
			inet: E('div', { 'class': 'qs-card qs-wide' }),
			dev: E('div', {}), wifi: E('div', {}), sys: E('div', {})
		};
		this.prev = null;
		this.qsDraw(data[0], data[1], data[2], {}, {}, null, '', '', null);
		poll.add(function() { return self.qsRefresh(); }, 3);
		return E('div', { 'class': 'qs-root' }, [
			E('h2', {}, _('Overview')),
			E('p', { 'class': 'qs-intro' }, _('The router at a glance. Each box links to the page where that part is set up.')),
			this.hosts.inet,
			E('div', { 'class': 'qs-grid' }, [this.hosts.dev, this.hosts.wifi, this.hosts.sys])
		]);
	},

	qsRefresh: function() {
		var self = this;
		return Promise.all([
			L.resolveDefault(callIfaces(), []),
			L.resolveDefault(callWifi(), {}),
			L.resolveDefault(callLeases(4), []),
			L.resolveDefault(callNetDevs(), {}),
			L.resolveDefault(callSysInfo(), {}),
			L.resolveDefault(callOnline().then(function(r) { return r.onlineusers; }), null),
			L.resolveDefault(callCpu(), ''),
			L.resolveDefault(callTemp(), '')
		]).then(function(r) {
			var aps = [];
			Object.keys(r[1] || {}).forEach(function(k) { (r[1][k].interfaces || []).forEach(function(i) { if (i.ifname) aps.push(i.ifname); }); });
			return Promise.all(aps.map(function(a) { return L.resolveDefault(callAssoc(a), []); })).then(function(lists) {
				var assoc = {};
				aps.forEach(function(a, i) { assoc[a] = lists[i].length; });
				self.qsDraw(r[0], r[1], r[2], r[3], assoc, r[4], r[6], r[7], r[5]);
			});
		});
	},

	qsDraw: function(ifs, wifi, leases, devs, assoc, sys, cpu, temp, online) {
		var self = this, up = this.qsUplink(ifs || []), now = Date.now() / 1000;
		var lanIf = (ifs || []).filter(function(i) { return i.interface == 'lan'; })[0];
		var lanA = lanIf && (lanIf['ipv4-address'] || [])[0];

		// Internet
		var rx = null, tx = null;
		if (up && devs[up.l3_device] && devs[up.l3_device].stats) {
			var st = devs[up.l3_device].stats;
			if (this.prev && this.prev.dev == up.l3_device && now > this.prev.t) {
				rx = Math.max(0, (st.rx_bytes - this.prev.rx) / (now - this.prev.t));
				tx = Math.max(0, (st.tx_bytes - this.prev.tx) / (now - this.prev.t));
			}
			this.prev = { dev: up.l3_device, t: now, rx: st.rx_bytes, tx: st.tx_bytes };
			this.totals = st;
		}
		var v4 = up && (up['ipv4-address'] || [])[0], v6 = up && ((up['ipv6-address'] || [])[0] || (up['ipv6-prefix'] || [])[0]);
		var proto = { pppoe: 'PPPoE', dhcp: 'DHCP', 'static': _('static IP'), dhcpv6: 'DHCPv6' };
		dom.content(this.hosts.inet, [
			E('div', { 'class': 'qs-head' }, [E('span', { 'class': 'qs-title' }, _('Internet')), E('a', { 'class': 'qs-link', 'href': L.url('admin/quick/internet') }, _('Internet settings') + ' ›')]),
			E('div', { 'class': 'qs-inet' }, [
				E('div', { 'class': 'qs-state ' + (up ? 'ok' : 'bad') }, [E('span', { 'class': 'qs-dot' }), up ? _('Connected') : _('Not connected')]),
				up ? E('div', { 'class': 'qs-sub' }, _('via %s (%s) · for %s').format(up.interface, proto[up.proto] || up.proto, fmtDur(up.uptime))) : E('div', { 'class': 'qs-sub' }, _('No default route.')),
				E('div', { 'class': 'qs-rates' }, [
					E('div', {}, [E('span', { 'class': 'qs-k' }, '↓ ' + _('Download')), E('b', {}, up ? fmtRate(rx) : '—')]),
					E('div', {}, [E('span', { 'class': 'qs-k' }, '↑ ' + _('Upload')), E('b', {}, up ? fmtRate(tx) : '—')])
				]),
				E('div', { 'class': 'qs-cols' }, [
					this.kv(_('Public IPv4'), v4 ? v4.address : '—'),
					this.kv('IPv6', v6 ? v6.address + '/' + v6.mask : _('none')),
					this.kv(_('DNS'), up && (up['dns-server'] || []).length ? up['dns-server'].join(', ') : '—'),
					this.kv(_('Since connect'), this.totals ? '↓ ' + fmtBytes(this.totals.rx_bytes) + ' · ↑ ' + fmtBytes(this.totals.tx_bytes) : '…')
				])
			])
		]);

		// Devices
		var nets = (ifs || []).filter(function(i) { return i.up && i.interface != 'loopback' && (i['ipv4-address'] || [])[0] && i != up && !/^(tailscale|wg)/.test(i.interface); });
		var byNet = nets.map(function(i) {
			var a = i['ipv4-address'][0];
			return [i.interface, a, (leases || []).filter(function(l) { return inNet(l.ipaddr, a); }).length];
		}).filter(function(x) { return x[2] > 0 || x[0] == 'lan'; });
		var wifiTotal = Object.keys(assoc).reduce(function(s, k) { return s + assoc[k]; }, 0);
		dom.content(this.hosts.dev, this.card(_('Devices'), '', [
			E('div', { 'class': 'qs-big' }, [online != null ? String(online) : '…', E('span', { 'class': 'qs-sub' }, ' ' + _('online now'))]),
			this.kv(_('On Wi-Fi'), Object.keys(assoc).length ? String(wifiTotal) : '…')
		].concat(byNet.map(function(x) {
			return self.kv(_('Addresses given (%s)').format(x[0]), _('%d · %s/%d').format(x[2], x[1].address, x[1].mask));
		})), 'admin/status/wifihistory', _('Wi-Fi clients')));

		// Wi-Fi
		var rows = [];
		Object.keys(wifi || {}).sort().forEach(function(rk) {
			var radio = wifi[rk];
			(radio.interfaces || []).forEach(function(i) {
				var c = i.config || {}, iw = i.iwinfo || {}, off = radio.disabled || c.disabled || !radio.up;
				rows.push(E('div', { 'class': 'qs-ap' + (off ? ' qs-off' : '') }, [
					E('div', {}, [E('b', {}, c.ssid || iw.ssid || '?'), ' ', E('span', { 'class': 'qs-sub' }, band(radio) + (iw.channel ? ' · ' + _('ch %d').format(iw.channel) : ''))]),
					E('div', { 'class': 'qs-sub' }, off ? _('off') : _('%d connected').format(assoc[i.ifname] || 0) + (c.encryption == 'none' ? ' · ' + _('open, no password') : ''))
				]));
			});
		});
		dom.content(this.hosts.wifi, this.card(_('Wi-Fi'), '', rows.length ? rows : [E('em', {}, _('No Wi-Fi radio.'))], 'admin/quick/wifi', _('Wi-Fi settings')));

		// Router
		if (sys) {
			var mem = sys.memory || {}, used = mem.total ? 1 - ((mem.available || (mem.free + (mem.buffered || 0) + (mem.cached || 0))) / mem.total) : null;
			var cpuPct = /CPU:\s*(\d+)%/.exec(cpu || ''), cpuT = /CPU:\s*([\d.]+)/.exec(temp || '');
			dom.content(this.hosts.sys, this.card(_('Router'), '', [
				this.kv(_('Model'), this.board.model || '?'),
				this.kv(_('Firmware'), (this.board.release && this.board.release.description) || '?'),
				this.kv(_('Running for'), fmtDur(sys.uptime)),
				this.kv(_('CPU'), (cpuPct ? cpuPct[1] + '%' : '?') + (cpuT ? ' · ' + cpuT[1] + ' °C' : '') + ' · ' + _('load %s').format(((sys.load || [0])[0] / 65536).toFixed(2))),
				this.kv(_('Memory'), used != null ? _('%d%% used of %s').format(Math.round(used * 100), fmtBytes(mem.total)) : '?')
			], 'admin/status/overview', _('Status')));
		}
		else
			dom.content(this.hosts.sys, this.card(_('Router'), '', [E('em', {}, _('Loading…'))]));
		if (!Object.keys(devs).length && !this.hosts.dev.firstChild) dom.content(this.hosts.dev, this.card(_('Devices'), '', [E('em', {}, _('Loading…'))]));
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
