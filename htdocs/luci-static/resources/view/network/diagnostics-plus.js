'use strict';
'require view';
'require rpc';
'require fs';
'require ui';
'require dom';
'require uci';

// diagnostics-plus: Network → Diagnostics with a one-click internet check (WAN, ISP gateway, internet by IP,
// DNS through port 53 and dnsmasq, a name), one target box for Ping / Traceroute / Nslookup with quick picks
// and LAN device suggestions, readable results (loss and latency, a hop table, the answered addresses),
// the raw output with Copy, and the last 10 runs of this browser session.
// Runs the same busybox tools as the stock page (ping, ping6, traceroute, traceroute6, nslookup).

var DP_CSS = ".vp-diag .cbi-section { padding: 14px 18px; }\n.vp-diag h3 { margin: 0 0 6px; }\n.vp-muted { color: var(--text-3, #888); font-size: .85em; }\n.vp-mono { font-family: var(--v-mono, monospace); }\n.vp-grow { flex: 1; }\n.vp-row { display: flex; align-items: center; gap: 16px; justify-content: space-between; flex-wrap: wrap; }\n.vp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0; }\n.vp-bar select { width: auto; min-width: 0; }\n.vp-target { width: 22em; max-width: 100%; }\n.vp-pick { font-size: .85em; }\n.vp-check { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }\n.vp-check:empty { display: none; }\n.vp-step { display: flex; align-items: baseline; gap: 8px; font-size: .92em; }\n.vp-ico { width: 10px; height: 10px; border-radius: 50%; flex: 0 0 10px; align-self: center; background: var(--text-3, #888); }\n.vp-step.vp-run .vp-ico { animation: vp-pulse 1s infinite; }\n.vp-step.vp-ok .vp-ico { background: var(--ok, #3fb950); }\n.vp-step.vp-warn .vp-ico { background: var(--warn, #d29922); }\n.vp-step.vp-err .vp-ico { background: var(--err, #e5534b); }\n@keyframes vp-pulse { 50% { opacity: .3; } }\n.vp-card { margin-top: 10px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.3)); display: flex; flex-direction: column; gap: 4px; }\n.vp-card.vp-ok { border-color: color-mix(in srgb, var(--ok, #3fb950) 50%, transparent); background: color-mix(in srgb, var(--ok, #3fb950) 8%, transparent); }\n.vp-card.vp-warn { border-color: color-mix(in srgb, var(--warn, #d29922) 50%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.vp-card.vp-err { border-color: color-mix(in srgb, var(--err, #e5534b) 50%, transparent); background: color-mix(in srgb, var(--err, #e5534b) 8%, transparent); }\n.vp-big { font-weight: 600; font-size: 1.05em; }\n.vp-bars { display: flex; align-items: flex-end; gap: 2px; min-height: 40px; margin-top: 4px; flex-wrap: wrap; }\n.vp-b { width: 6px; border-radius: 2px; display: inline-block; }\n.vp-b.vp-ok { background: var(--ok, #3fb950); } .vp-b.vp-warn { background: var(--warn, #d29922); } .vp-b.vp-err { background: var(--err, #e5534b); }\n.vp-t-ok { color: var(--ok, #3fb950); } .vp-t-warn { color: var(--warn, #d29922); } .vp-t-err { color: var(--err, #e5534b); } .vp-t-muted { color: var(--text-3, #888); }\n.vp-hops { margin-top: 10px; }\n.vp-addrs { margin: 4px 0; }\n.vp-result { margin-bottom: 8px; }\n.vp-rawwrap { margin-top: 8px; }\n.vp-rawwrap summary { cursor: pointer; color: var(--text-3, #888); font-size: .9em; }\n.vp-copy { font-size: .8em; margin-left: 8px; padding: 2px 10px; }\n.vp-raw { width: 100% !important; max-width: none !important; box-sizing: border-box; margin-top: 6px; font-family: var(--v-mono, monospace); font-size: 12.5px; white-space: pre; }\n.vp-hlist { display: flex; flex-wrap: wrap; gap: 6px; }\n.vp-hitem { font-size: .85em; }\n.vp-running { color: var(--text-3, #888); margin-top: 8px; }";
var HIST_KEY = 'vp-diag-history';

var callIfDump = rpc.declare({ object: 'network.interface', method: 'dump', expect: { 'interface': [] } });
var callHostHints = rpc.declare({ object: 'luci-rpc', method: 'getHostHints', expect: { '': {} } });

function run(cmd, args, progress) {
	return fs.exec_direct(cmd, args, 'text', false, true, progress ? function(ev) { progress(ev.target.response); } : null)
		.catch(function(e) { return String(e && e.message || e); });
}

/* ---- parsers for busybox output ---- */
function parsePing(t) {
	var r = { replies: [], sent: null, recv: null, loss: null, min: null, avg: null, max: null, err: null };
	String(t || '').split('\n').forEach(function(l) {
		var m;
		if ((m = l.match(/seq=(\d+).*time=([\d.]+) ms/))) r.replies.push({ seq: +m[1], ms: +m[2] });
		else if ((m = l.match(/(\d+) packets transmitted, (\d+) packets received(?:, \+\d+ errors)?, (\d+)% packet loss/))) { r.sent = +m[1]; r.recv = +m[2]; r.loss = +m[3]; }
		else if ((m = l.match(/min\/avg\/max = ([\d.]+)\/([\d.]+)\/([\d.]+)/))) { r.min = +m[1]; r.avg = +m[2]; r.max = +m[3]; }
		else if ((m = l.match(/^ping6?: (.*)$/))) r.err = m[1];
	});
	return r;
}
function parseTrace(t) {
	var hops = [], err = null;
	String(t || '').split('\n').forEach(function(l) {
		var m = l.match(/^\s*(\d+)\s+(.*)$/);
		if (!m) { if (/^traceroute6?: /.test(l)) err = l.replace(/^traceroute6?: /, ''); return; }
		var rest = m[2].trim(), ip = (rest.match(/^([0-9a-fA-F:.]+)\s/) || [])[1] || null, ms = (rest.match(/([\d.]+) ms/) || [])[1];
		hops.push({ n: +m[1], ip: ip, ms: ms != null ? +ms : null });
	});
	return { hops: hops, err: err };
}
function parseLookup(t) {
	var r = { server: null, addrs: [], err: null, answer: false };
	String(t || '').split('\n').forEach(function(l) {
		var m;
		if ((m = l.match(/^Server:\s+(\S+)/))) r.server = m[1];
		else if (/answer:/.test(l)) r.answer = true;
		else if (r.answer && (m = l.match(/^Address(?: \d+)?:\s+(\S+)/))) { if (r.addrs.indexOf(m[1]) < 0) r.addrs.push(m[1]); }
		else if ((m = l.match(/\*\* server can't find [^:]+: (\S+)/))) r.err = m[1];
		else if ((m = l.match(/^nslookup: (.*)$/))) r.err = m[1];
	});
	return r;
}
function lv(ms) { return ms == null ? 'err' : ms < 60 ? 'ok' : ms < 150 ? 'warn' : 'err'; }

return view.extend({
	load: function() {
		return Promise.all([
			L.resolveDefault(callIfDump(), []),
			L.resolveDefault(callHostHints(), {}),
			L.resolveDefault(fs.stat('/bin/ping6'), null).then(function(s) { return s || L.resolveDefault(fs.stat('/usr/bin/ping6'), null); }),
			L.resolveDefault(fs.stat('/bin/traceroute6'), null).then(function(s) { return s || L.resolveDefault(fs.stat('/usr/bin/traceroute6'), null); }),
			L.resolveDefault(uci.load([ 'luci', 'dhcp' ]), null)
		]);
	},

	wan: function(ifs) {
		var w = ifs.filter(function(i) { return i.up && (i.route || []).some(function(r) { return r.target == '0.0.0.0' && r.mask == 0; }); })[0];
		if (!w) return null;
		var r = w.route.filter(function(r) { return r.target == '0.0.0.0' && r.mask == 0; })[0];
		return { name: w.interface, proto: w.proto, dev: w.l3_device || w.device, uptime: w.uptime,
			ip: (w['ipv4-address'] && w['ipv4-address'][0] || {}).address, gw: r.nexthop && r.nexthop != '0.0.0.0' ? r.nexthop : null };
	},

	render: function(data) {
		var self = this, ifs = data[0] || [], hints = data[1] || {};
		this.has6 = { ping: !!data[2], trace: !!data[3] };
		this.ifs = ifs;
		this.wanInfo = this.wan(ifs);
		this.v6up = ifs.some(function(i) { return i.up && (i['ipv6-address'] || []).length; });
		this.dnsPort = +(uci.get_first('dhcp', 'dnsmasq', 'port') || 53);
		this.hist = [];
		try { this.hist = JSON.parse(sessionStorage.getItem(HIST_KEY) || '[]') || []; } catch (e) {}

		/* LAN names for the target box */
		var names = {};
		uci.sections('dhcp', 'host').forEach(function(h) { if (h.ip && h.ip != 'ignore') names[h.ip] = h.name || h.ip; });
		Object.keys(hints).forEach(function(mac) { var h = hints[mac]; L.toArray(h.ipaddrs || h.ipv4).forEach(function(ip) { if (!names[ip]) names[ip] = h.name || mac; }); });
		var list = E('datalist', { 'id': 'vp-diag-hosts' }, Object.keys(names).sort().map(function(ip) { return E('option', { 'value': ip }, names[ip] + ' (' + ip + ')'); })
			.concat(Object.keys(names).filter(function(ip) { return names[ip] && names[ip] != ip; }).map(function(ip) { return E('option', { 'value': names[ip] }, ip); })));

		this.el = {
			target: E('input', { 'type': 'text', 'class': 'cbi-input-text vp-target', 'list': 'vp-diag-hosts', 'spellcheck': 'false',
				'value': uci.get('luci', 'diag', 'ping') || 'openwrt.org', 'placeholder': _('Host name or IP address'),
				'keydown': function(ev) { if (ev.key == 'Enter') self.tool('ping'); } }),
			count: E('select', { 'class': 'cbi-input-select' }, [ 5, 20, 100 ].map(function(n) { return E('option', { 'value': n }, _('%d pings').format(n)); })),
			fam: E('select', { 'class': 'cbi-input-select' }, [ E('option', { 'value': '4' }, 'IPv4'), E('option', { 'value': '6', 'disabled': this.has6.ping ? null : '' }, 'IPv6') ]),
			check: E('div', { 'class': 'vp-check' }),
			result: E('div', { 'class': 'vp-result' }),
			raw: E('textarea', { 'class': 'vp-raw', 'readonly': true, 'wrap': 'off', 'rows': 14 }),
			hist: E('div', { 'class': 'vp-hist' })
		};
		this.el.rawWrap = E('details', { 'class': 'vp-rawwrap' }, [ E('summary', {}, [ _('Raw output'), ' ',
			E('button', { 'class': 'btn cbi-button vp-copy', 'click': function(ev) { ev.preventDefault(); self.copy(ev.currentTarget); } }, _('Copy')) ]), this.el.raw ]);

		var picks = [];
		if (this.wanInfo && this.wanInfo.gw) picks.push([ this.wanInfo.gw, _('ISP gateway') ]);
		picks.push([ '1.1.1.1', 'Cloudflare' ], [ '8.8.8.8', 'Google DNS' ], [ 'google.com', '' ]);

		this.buttons = [];
		var btn = function(label, fn, cls) { var b = E('button', { 'class': 'btn cbi-button ' + (cls || 'cbi-button-action'), 'click': fn }, label); self.buttons.push(b); return b; };

		var node = E('div', { 'class': 'cbi-map vp-diag' }, [
			E('style', {}, DP_CSS), list,
			E('h2', {}, _('Diagnostics')),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'vp-row' }, [ E('div', {}, [ E('h3', {}, _('Internet check')),
					E('div', { 'class': 'vp-muted' }, _('Checks the WAN link, the ISP gateway, the internet by IP, DNS and a name, one after the other, and says where it breaks.')) ]),
					btn(_('Run check'), function() { self.quickCheck(); }, 'cbi-button-positive') ]),
				this.el.check
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('Test a host')),
				E('div', { 'class': 'vp-bar' }, [ this.el.target,
					btn(_('Ping'), function() { self.tool('ping'); }),
					btn(_('Traceroute'), function() { self.tool('trace'); }),
					btn(_('Nslookup'), function() { self.tool('lookup'); }) ]),
				E('div', { 'class': 'vp-bar vp-picks' }, picks.map(function(p) {
					return E('button', { 'class': 'btn cbi-button vp-pick', 'click': function() { self.el.target.value = p[0]; } }, p[1] ? [ p[0], E('span', { 'class': 'vp-muted' }, ' ' + p[1]) ] : p[0]);
				}).concat([ E('span', { 'class': 'vp-grow' }), this.el.count, this.el.fam ])),
				!this.v6up ? E('div', { 'class': 'vp-muted' }, _('IPv6 is not set up on any interface, so IPv6 tests will fail.')) : '',
				this.el.result, this.el.rawWrap
			]),
			E('div', { 'class': 'cbi-section' }, [ E('h3', {}, _('Recent runs')), this.el.hist ]),
			E('div', { 'class': 'vp-muted' }, [ _('The stock page is still at '), E('a', { 'href': L.url('admin/network/diagnostics/classic') }, 'Diagnostics (classic)'), '.' ])
		]);
		this.paintHist();
		return node;
	},

	busy: function(on) { this.buttons.forEach(function(b) { if (on) b.setAttribute('disabled', 'true'); else b.removeAttribute('disabled'); }); },

	copy: function(b) {
		var t = this.el.raw.value || '';
		var done = function() { var o = b.textContent; b.textContent = _('Copied'); setTimeout(function() { b.textContent = o; }, 1200); };
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done);
		else { this.el.raw.select(); try { document.execCommand('copy'); done(); } catch (e) {} }
	},

	/* ---- one tool on the target box ---- */
	tool: function(kind) {
		var self = this, target = this.el.target.value.trim(), v6 = this.el.fam.value == '6', n = this.el.count.value;
		if (!/^[A-Za-z0-9_.:%-]+$/.test(target)) { ui.addNotification(null, E('p', _('Enter a host name or an IP address.')), 'warning'); return; }
		var cmd, args;
		if (kind == 'ping') { cmd = v6 ? 'ping6' : 'ping'; args = v6 ? [ '-6', '-c', n, target ] : [ '-4', '-c', n, '-W', '1', target ]; }
		else if (kind == 'trace') { cmd = v6 ? 'traceroute6' : 'traceroute'; args = v6 ? [ '-q', '1', '-w', '2', '-n', target ] : [ '-4', '-q', '1', '-w', '1', '-n', '-m', String(L.env.rpctimeout || 20), target ]; }
		else { cmd = 'nslookup'; args = [ target ]; }
		this.busy(true);
		this.el.rawWrap.open = false;
		dom.content(this.el.result, E('div', { 'class': 'vp-running' }, [ E('span', { 'class': 'spinning' }, ''), ' ', _('Running %s %s…').format(cmd, target) ]));
		var live = function(t) { self.el.raw.value = t; self.showResult(kind, target, t, true); };
		return run(cmd, args, live).then(function(t) {
			self.el.raw.value = t;
			self.showResult(kind, target, t, false);
			self.hist.unshift({ k: kind, t: target, at: Date.now(), out: t, v6: v6 });
			self.hist = self.hist.slice(0, 10);
			try { sessionStorage.setItem(HIST_KEY, JSON.stringify(self.hist)); } catch (e) {}
			self.paintHist();
		}).finally(function() { self.busy(false); });
	},

	showResult: function(kind, target, t, partial) {
		var el = this.el.result;
		if (kind == 'ping') {
			var p = parsePing(t);
			if (p.err && !p.replies.length) { dom.content(el, this.bad(_('Ping failed: %s').format(p.err))); return; }
			var loss = p.loss != null ? p.loss : null;
			var st = loss == null ? 'run' : loss == 0 ? lv(p.avg) : loss < 100 ? 'warn' : 'err';
			dom.content(el, E('div', { 'class': 'vp-card vp-' + st }, [
				E('div', { 'class': 'vp-big' }, loss == null ? _('%d replies so far').format(p.replies.length)
					: loss == 100 ? _('No reply from %s').format(target) : _('%d%% packet loss').format(loss)),
				p.avg != null ? E('div', {}, _('Latency min %s / avg %s / max %s ms').format(p.min, p.avg, p.max)) : '',
				E('div', { 'class': 'vp-bars' }, p.replies.map(function(r) { return E('span', { 'class': 'vp-b vp-' + lv(r.ms), 'title': 'seq ' + r.seq + ': ' + r.ms + ' ms', 'style': 'height:' + Math.max(8, Math.min(40, r.ms / 4)) + 'px' }); })),
				loss == 100 ? E('div', { 'class': 'vp-muted' }, _('The host is down, blocks ping, or there is no route to it.')) : ''
			]));
		}
		else if (kind == 'trace') {
			var r = parseTrace(t);
			if (r.err && !r.hops.length) { dom.content(el, this.bad(_('Traceroute failed: %s').format(r.err))); return; }
			dom.content(el, E('table', { 'class': 'table vp-hops' }, [ E('tr', { 'class': 'tr table-titles' }, [ E('th', { 'class': 'th' }, _('Hop')), E('th', { 'class': 'th' }, _('Address')), E('th', { 'class': 'th' }, _('Time')), E('th', { 'class': 'th' }, '') ]) ]
				.concat(r.hops.map(function(h, i) {
					var prev = i ? r.hops[i - 1].ms : null, jump = h.ms != null && prev != null && h.ms - prev > 50;
					return E('tr', { 'class': 'tr' }, [ E('td', { 'class': 'td' }, String(h.n)), E('td', { 'class': 'td vp-mono' }, h.ip || E('em', { 'class': 'vp-muted' }, _('no reply'))),
						E('td', { 'class': 'td vp-mono vp-t-' + (h.ms == null ? 'muted' : lv(h.ms)) }, h.ms != null ? h.ms + ' ms' : '*'),
						E('td', { 'class': 'td vp-muted' }, h.ip == null ? _('this hop does not answer traceroute (normal for many routers)') : jump ? _('+%d ms at this hop').format(Math.round(h.ms - prev)) : '') ]);
				})).concat(partial ? [ E('tr', { 'class': 'tr' }, E('td', { 'class': 'td', 'colspan': 4 }, E('em', { 'class': 'vp-muted' }, _('running…')))) ] : [])));
		}
		else {
			var d = parseLookup(t);
			if (partial) return;
			if (d.err || !d.addrs.length) { dom.content(el, this.bad(_('%s could not be resolved%s').format(target, d.err ? ': ' + d.err : ''))); return; }
			dom.content(el, E('div', { 'class': 'vp-card vp-ok' }, [ E('div', { 'class': 'vp-big' }, _('%s resolves to').format(target)),
				E('div', { 'class': 'vp-mono vp-addrs' }, d.addrs.map(function(a) { return E('div', {}, a); })),
				E('div', { 'class': 'vp-muted' }, _('Answered by %s').format(d.server || '?')) ]));
		}
	},
	bad: function(text) { return E('div', { 'class': 'vp-card vp-err' }, E('div', { 'class': 'vp-big' }, text)); },

	paintHist: function() {
		var self = this, names = { ping: _('Ping'), trace: _('Traceroute'), lookup: _('Nslookup'), check: _('Internet check') };
		dom.content(this.el.hist, this.hist.length ? E('div', { 'class': 'vp-hlist' }, this.hist.map(function(h) {
			return E('button', { 'class': 'btn cbi-button vp-hitem', 'click': function() {
				if (h.k == 'check') { self.el.raw.value = h.out; dom.content(self.el.result, ''); self.el.rawWrap.open = true; return; }
				self.el.target.value = h.t; self.el.raw.value = h.out; self.showResult(h.k, h.t, h.out, false); } },
				[ E('b', {}, names[h.k] || h.k), ' ', h.t || '', h.v6 ? ' (IPv6)' : '', E('span', { 'class': 'vp-muted' }, ' · ' + new Date(h.at).toLocaleTimeString()) ]);
		})) : E('em', { 'class': 'vp-muted' }, _('Nothing yet in this browser session.')));
	},

	/* ---- the internet check ---- */
	quickCheck: function() {
		var self = this, w = this.wanInfo, steps = [], log = [];
		var row = function(title) { var s = { title: title, el: E('div', { 'class': 'vp-step vp-run' }, [ E('span', { 'class': 'vp-ico' }), E('b', {}, title), E('span', { 'class': 'vp-muted' }, ' ' + _('running…')) ]) }; steps.push(s); self.el.check.appendChild(s.el); return s; };
		var done = function(s, st, text) { s.ok = st == 'ok'; s.el.className = 'vp-step vp-' + st; dom.content(s.el, [ E('span', { 'class': 'vp-ico' }), E('b', {}, s.title), E('span', {}, ' ' + text) ]); };
		var ping = function(host) { return run('ping', [ '-4', '-c', '3', '-W', '1', host ]).then(function(t) { log.push('$ ping ' + host + '\n' + t); return parsePing(t); }); };
		var pingText = function(p) { return p.recv ? _('%d of %d replies, avg %s ms').format(p.recv, p.sent, p.avg) : (p.err || _('no reply')); };
		var pingSt = function(p) { return !p.recv ? 'err' : p.loss > 0 ? 'warn' : lv(p.avg); };
		var lookup = function(server) { var a = [ 'google.com', server ]; return run('nslookup', a).then(function(t) { log.push('$ nslookup ' + a.join(' ') + '\n' + t); return parseLookup(t); }); };
		dom.content(this.el.check, '');
		this.busy(true);
		var res = {};
		var s1 = row(_('WAN link'));
		var chain;
		if (!w) { done(s1, 'err', _('no interface with a default route is up')); chain = Promise.resolve(); res.wan = false; }
		else {
			done(s1, 'ok', _('%s (%s) up for %s, IP %s').format(w.name, w.proto, '%t'.format(w.uptime || 0), w.ip || '?')); res.wan = true;
			chain = Promise.resolve();
			if (w.gw) chain = chain.then(function() { var s = row(_('ISP gateway %s').format(w.gw)); return ping(w.gw).then(function(p) { res.gw = !!p.recv; done(s, p.recv ? pingSt(p) : 'warn', pingText(p) + (p.recv ? '' : ' · ' + _('some ISP gateways never answer ping'))); }); });
			chain = chain.then(function() { var s = row(_('Internet by IP (1.1.1.1)')); return ping('1.1.1.1').then(function(p) { res.ip = !!p.recv; done(s, pingSt(p), pingText(p)); }); })
				.then(function() { var s = row(_('DNS on port 53 (what devices use)')); return lookup('127.0.0.1').then(function(d) { res.dns53 = d.addrs.length > 0; done(s, res.dns53 ? 'ok' : 'err', res.dns53 ? _('google.com → %s').format(d.addrs.filter(function(x){return x.indexOf(':')<0;})[0]||d.addrs[0]) : (d.err || _('no answer'))); }); })
				.then(function() { if (self.dnsPort == 53 || !self.dnsPort) return; var s = row(_('dnsmasq on port %d').format(self.dnsPort)); return lookup('127.0.0.1:' + self.dnsPort).then(function(d) { res.dnsm = d.addrs.length > 0; done(s, res.dnsm ? 'ok' : 'err', res.dnsm ? _('google.com → %s').format(d.addrs.filter(function(x){return x.indexOf(':')<0;})[0]||d.addrs[0]) : (d.err || _('no answer'))); }); })
				.then(function() { var s = row(_('Internet by name (google.com)')); return ping('google.com').then(function(p) { res.name = !!p.recv; done(s, pingSt(p), pingText(p)); }); });
		}
		return chain.then(function() {
			var verdict, st;
			if (!res.wan) { verdict = _('No internet connection: the WAN is down. Check the cable and the PPPoE login (Network → Interfaces).'); st = 'err'; }
			else if (!res.ip) { verdict = res.gw === false ? _('The ISP gateway does not answer and the internet is not reachable: a line or ISP problem.') : _('The internet is not reachable by IP: an ISP or routing problem.'); st = 'err'; }
			else if (!res.dns53 && res.dnsm) { verdict = _('Internet works, but DNS on port 53 fails while dnsmasq answers: check AdGuard Home.'); st = 'err'; }
			else if (!res.dns53) { verdict = _('Internet works, but DNS fails: names cannot be resolved. Check AdGuard Home and the upstream DNS.'); st = 'err'; }
			else if (!res.name) { verdict = _('DNS works but google.com does not answer ping: possibly blocked; try another site.'); st = 'warn'; }
			else { verdict = _('Internet and DNS work.'); st = 'ok'; }
			self.el.check.appendChild(E('div', { 'class': 'vp-card vp-' + st }, E('div', { 'class': 'vp-big' }, verdict)));
			self.el.raw.value = log.join('\n');
			self.hist.unshift({ k: 'check', t: '', at: Date.now(), out: log.join('\n') + '\n\n' + verdict });
			self.hist = self.hist.slice(0, 10);
			try { sessionStorage.setItem(HIST_KEY, JSON.stringify(self.hist)); } catch (e) {}
			self.paintHist();
		}).finally(function() { self.busy(false); });
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
