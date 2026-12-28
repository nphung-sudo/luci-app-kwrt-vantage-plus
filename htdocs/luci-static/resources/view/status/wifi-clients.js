'use strict';
'require view';
'require poll';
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

/* wifi-clients: readable replacement for Status → Station History (luci-app-wifihistory).
 * Same backend: ubus luci.wifihistory getHistory / clearHistory (ACL luci-app-wifihistory). */

const callGetHistory = rpc.declare({ object: 'luci.wifihistory', method: 'getHistory', expect: { history: {} } });
const callClearHistory = rpc.declare({ object: 'luci.wifihistory', method: 'clearHistory', expect: { result: true } });
/* live link details for the side panel; iwinfo assoclist is already granted by the luci-app-wifihistory ACL */
const callAssoc = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: [ 'device' ], expect: { results: [] } });

function bytes(n) {
	n = +n || 0;
	const u = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	let i = 0;
	while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
	return (i ? n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) : '' + n) + ' ' + u[i];
}

function mbps(kbit) {
	return kbit ? '%s Mbit/s'.format((kbit / 1000).toFixed(kbit < 10000 ? 1 : 0)) : '–';
}

function standard(r) {
	return r.eht ? 'Wi-Fi 7 (802.11be)' : r.he ? 'Wi-Fi 6 (802.11ax)' : r.vht ? 'Wi-Fi 5 (802.11ac)' : r.ht ? 'Wi-Fi 4 (802.11n)' : _('legacy (802.11a/b/g)');
}

function pct(a, b) {
	return b ? (100 * a / b) : 0;
}

function ago(epoch, now) {
	if (!epoch) return '–';
	const s = Math.max(0, now - epoch);
	if (s < 90) return _('just now');
	if (s < 3600) return _('%d min ago').format(Math.round(s / 60));
	if (s < 172800) return _('%d h ago').format(Math.floor(s / 3600));
	return _('%d days ago').format(Math.floor(s / 86400));
}

function dur(sec) {
	sec = Math.max(0, sec);
	const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
	return d ? '%dd %dh'.format(d, h) : h ? '%dh %dm'.format(h, m) : '%dm'.format(m);
}

function quality(sig) {
	if (!sig) return [ 0, _('unknown'), '' ];
	if (sig >= -55) return [ 4, _('Excellent'), 'ok' ];
	if (sig >= -65) return [ 3, _('Good'), 'ok' ];
	if (sig >= -75) return [ 2, _('Fair'), 'warn' ];
	return [ 1, _('Weak'), 'bad' ];
}

function band(ifname, ssid) {
	if (/5g/i.test(ssid || '')) return '5 GHz';
	if (/2\.?4g/i.test(ssid || '')) return '2.4 GHz';
	if (/^phy0/.test(ifname || '')) return '5 GHz';
	if (/^phy1/.test(ifname || '')) return '2.4 GHz';
	return '';
}

return view.extend({
	q: '',
	filter: 'all',

	load() {
		return L.resolveDefault(callGetHistory(), {});
	},

	bars(level, cls) {
		return E('span', { 'class': 'wc-bars ' + cls }, [ 1, 2, 3, 4 ].map(i => E('i', { 'class': i <= level ? 'on' : '' })));
	},

	renderCards(list, now) {
		const on = list.filter(s => s.connected);
		const byBand = {};
		for (const s of on) { const b = band(s.ifname, s.network) || _('other'); byBand[b] = (byBand[b] || 0) + 1; }
		const lastAny = list.reduce((m, s) => Math.max(m, s.last_seen || 0), 0);
		const weak = on.filter(s => s.signal && s.signal < -75).length;
		const cards = [
			[ _('Connected now'), '' + on.length, Object.keys(byBand).map(b => '%s: %d'.format(b, byBand[b])).join(' · ') || _('no client is associated'), on.length ? 'ok' : 'bad' ],
			[ _('Known devices'), '' + list.length, _('seen since the history was last reset'), '' ],
			[ _('Weak signal'), '' + weak, _('connected clients below -75 dBm'), weak ? 'warn' : '' ],
			[ _('Last activity'), lastAny ? ago(lastAny, now) : '–', lastAny ? new Date(lastAny * 1000).toLocaleString() : '', '' ]
		];
		return E('div', { 'class': 'wc-cards' }, cards.map(([ t, v, s, c ]) => E('div', { 'class': 'wc-card ' + c }, [
			E('div', { 'class': 'wc-card-t' }, t), E('div', { 'class': 'wc-card-v' }, v), E('div', { 'class': 'wc-card-s' }, s)
		])));
	},

	renderTable(list, now) {
		const q = this.q.trim().toLowerCase();
		const rows = list.filter(s => (this.filter == 'all' || (this.filter == 'on') == !!s.connected)
			&& (!q || [ s.hostname, s.mac, s.ipv4, s.ipv6, s.network ].join(' ').toLowerCase().indexOf(q) > -1));
		rows.sort((a, b) => (a.connected == b.connected ? 0 : a.connected ? -1 : 1) || (b.connected ? (b.signal || -999) - (a.signal || -999) : (b.last_seen || 0) - (a.last_seen || 0)));
		if (!rows.length)
			return E('div', { 'class': 'wc-empty' }, list.length ? _('Nothing matches the filter') : _('No WiFi client has been recorded yet'));
		return E('div', { 'class': 'wc-wrap' }, E('table', { 'class': 'wc-table' }, [
			E('thead', {}, E('tr', {}, [
				E('th', {}, _('Device')), E('th', {}, _('Network')), E('th', {}, _('Signal')),
				E('th', {}, _('Status')), E('th', { 'title': _('First time this device was seen since the history was reset') }, _('First seen'))
			])),
			E('tbody', {}, rows.map(s => {
				const [ lvl, qtxt, qcls ] = quality(s.signal);
				const b = band(s.ifname, s.network);
				const snr = (s.signal && s.noise) ? s.signal - s.noise : null;
				const tr = E('tr', { 'class': (s.connected ? '' : 'wc-off') + (s.mac == this.sel ? ' wc-sel' : ''), 'tabindex': '0', 'data-mac': s.mac,
					'title': _('Click for connection details') }, [
					E('td', {}, [
						E('div', {}, s.hostname ? E('b', {}, s.hostname) : E('span', { 'class': 'wc-dim' }, _('unknown device'))),
						E('div', { 'class': 'wc-sub' }, [ E('code', {}, s.mac), s.ipv4 ? [ ' · ', s.ipv4 ] : '', s.ipv6 ? [ ' · ', s.ipv6 ] : '' ])
					]),
					E('td', {}, [ E('div', {}, s.network || '–'), b ? E('span', { 'class': 'wc-tag' }, b) : '', s.ifname ? E('span', { 'class': 'wc-sub' }, ' ' + s.ifname) : '' ]),
					E('td', { 'title': s.signal ? _('Signal %d dBm, noise %d dBm, SNR %s dB').format(s.signal, s.noise || 0, snr != null ? snr : '?') : '' },
						s.signal ? [ this.bars(lvl, s.connected ? qcls : ''), ' ', E('span', {}, '%d dBm'.format(s.signal)), E('div', { 'class': 'wc-sub' }, s.connected ? qtxt : _('last value')) ] : E('span', { 'class': 'wc-dim' }, '–')),
					E('td', {}, s.connected
						? [ E('span', { 'class': 'wc-pill ok' }, [ E('i'), _('Online') ]) ]
						: [ E('span', { 'class': 'wc-pill' }, [ E('i'), _('Offline') ]), E('div', { 'class': 'wc-sub', 'title': s.last_seen ? new Date(s.last_seen * 1000).toLocaleString() : '' }, _('last seen %s').format(ago(s.last_seen, now))) ]),
					E('td', { 'class': 'wc-sub', 'title': s.first_seen ? new Date(s.first_seen * 1000).toLocaleString() : '' },
						s.first_seen ? [ ago(s.first_seen, now), s.connected ? E('div', {}, _('in range for %s').format(dur((s.last_seen || now) - s.first_seen))) : '' ] : '–')
				]);
				tr.addEventListener('click', () => this.openPanel(s.mac));
				tr.addEventListener('keydown', ev => { if (ev.key == 'Enter' || ev.key == ' ') { ev.preventDefault(); this.openPanel(s.mac); } });
				return tr;
			}))
		]));
	},

	redraw(history) {
		if (history) this.history = history;
		const list = Object.values(this.history || {});
		const now = Math.floor(Date.now() / 1000);
		const on = list.filter(s => s.connected).length;
		for (const b of this.chips) {
			const k = b.getAttribute('data-k');
			b.classList.toggle('active', k == this.filter);
			b.lastChild.textContent = '' + (k == 'all' ? list.length : k == 'on' ? on : list.length - on);
		}
		this.cardsEl.replaceChildren(this.renderCards(list, now));
		this.tableEl.replaceChildren(this.renderTable(list, now));
		if (this.sel) this.renderPanel();
	},

	/* ---- side panel: details of one client ---- */
	openPanel(mac) {
		if (this.sel != mac) { this.st = null; this.stLoaded = false; }
		this.sel = mac;
		this.panelEl.hidden = false;
		this.backEl.hidden = false;
		requestAnimationFrame(() => { this.panelEl.classList.add('open'); this.backEl.classList.add('open'); });
		this.redraw();
		this.fetchStation();
		if (!this.timer) this.timer = window.setInterval(() => this.fetchStation(), 5000);
		const x = this.panelEl.querySelector('.wc-p-x');
		if (x) x.focus();
	},

	closePanel() {
		if (!this.sel) return;
		const mac = this.sel;
		this.sel = null;
		if (this.timer) { window.clearInterval(this.timer); this.timer = null; }
		this.panelEl.classList.remove('open');
		this.backEl.classList.remove('open');
		window.setTimeout(() => { if (!this.sel) { this.panelEl.hidden = true; this.backEl.hidden = true; } }, 200);
		this.redraw();
		const row = this.tableEl.querySelector('tr[data-mac="%s"]'.format(mac));
		if (row) row.focus();
	},

	fetchStation() {
		const mac = this.sel, s = (this.history || {})[mac];
		if (!s) return;
		if (!s.connected || !s.ifname) { this.st = null; this.stLoaded = true; return this.renderPanel(); }
		return L.resolveDefault(callAssoc(s.ifname), []).then(res => {
			if (this.sel != mac) return;
			this.st = (res || []).find(r => (r.mac || '').toUpperCase() == mac.toUpperCase()) || null;
			this.stLoaded = true;
			this.renderPanel();
		});
	},

	renderPanel() {
		const s = (this.history || {})[this.sel];
		if (!s) return this.closePanel();   // history was cleared
		const now = Math.floor(Date.now() / 1000), st = s.connected ? this.st : null;
		const b = band(s.ifname, s.network);
		const kv = (k, v, t) => [ E('dt', {}, k), E('dd', t ? { 'title': t } : {}, (v == null || v === '') ? '–' : v) ];
		const sec = (t, rows, extra) => E('section', { 'class': 'wc-p-sec' }, [ E('h4', {}, t), rows ? E('dl', {}, rows) : '', extra || '' ]);
		const yes = v => v ? _('yes') : _('no');
		const parts = [];

		/* signal */
		if (st) {
			const [ lvl, qtxt, qcls ] = quality(st.signal);
			const snr = (st.signal && st.noise) ? st.signal - st.noise : null;
			parts.push(sec(_('Signal'), [
				kv(_('Now'), [ this.bars(lvl, qcls), ' ', '%d dBm'.format(st.signal), E('span', { 'class': 'wc-sub' }, ' · ' + qtxt) ]),
				kv(_('Average'), st.signal_avg ? '%d dBm'.format(st.signal_avg) : null),
				kv(_('Noise'), st.noise ? '%d dBm'.format(st.noise) : null),
				kv(_('SNR'), snr != null ? '%d dB'.format(snr) : null, _('Signal minus noise. Above 25 dB is good, below 15 dB is poor.'))
			]));
		}
		else if (s.connected && !this.stLoaded)
			parts.push(sec(_('Signal'), null, E('p', { 'class': 'wc-sub' }, _('Loading…'))));
		else if (s.connected)
			parts.push(sec(_('Signal'), null, E('p', { 'class': 'wc-sub' }, _('The radio does not list this device right now; it may have just left. Details return when it reconnects.'))));
		else if (s.signal)
			parts.push(sec(_('Signal'), [ kv(_('Last value'), '%d dBm'.format(s.signal)), kv(_('Noise'), s.noise ? '%d dBm'.format(s.noise) : null) ]));

		parts.push(sec(_('Network'), [
			kv('SSID', s.network), kv(_('Band'), b), kv(_('Interface'), s.ifname ? E('code', {}, s.ifname) : null)
		]));

		if (st) {
			const tx = st.tx || {}, rx = st.rx || {};
			const both = (f) => [ E('td', {}, f(tx)), E('td', {}, f(rx)) ];
			parts.push(sec(_('Link speed'), null, [
				E('table', { 'class': 'wc-p-tbl' }, [
					E('thead', {}, E('tr', {}, [ E('th', {}, ''), E('th', { 'title': _('Router → device') }, _('Download')), E('th', { 'title': _('Device → router') }, _('Upload')) ])),
					E('tbody', {}, [
						E('tr', {}, [ E('th', { 'title': _('Rate of the most recent frame in each direction. A phone that only sends small acknowledgements shows a low, legacy upload rate; that is normal.') }, _('Link rate')), both(r => E('b', {}, mbps(r.rate))) ]),
						E('tr', {}, [ E('th', {}, _('Standard')), both(r => r.rate ? standard(r).replace(/ \(.*\)/, '') : '–') ]),
						E('tr', {}, [ E('th', {}, _('Channel width')), both(r => r.mhz ? '%d MHz'.format(r.mhz) : '–') ]),
						E('tr', {}, [ E('th', { 'title': _('Modulation and coding scheme: higher means a cleaner, faster link') }, 'MCS'), both(r => r.mcs != null ? '' + r.mcs : '–') ]),
						E('tr', {}, [ E('th', { 'title': _('Spatial streams (antennas used at the same time)') }, _('Streams')), both(r => r.nss ? '' + r.nss : '–') ]),
						E('tr', {}, [ E('th', {}, 'Short GI'), both(r => r.rate ? yes(r.short_gi) : '–') ])
					])
				]),
				E('dl', {}, [
					kv(_('Wi-Fi standard'), tx.rate || rx.rate ? standard(tx.rate ? tx : rx) : null),
					kv(_('Expected throughput'), st.thr ? mbps(st.thr) : null, _('Driver estimate of the real data rate to this device, after Wi-Fi overhead'))
				])
			]));

			const rtry = pct(tx.retries || 0, tx.packets || 0), fail = pct(tx.failed || 0, tx.packets || 0);
			/* driver counters are not always comparable (e.g. frames to a sleeping IoT device count as failed many times):
			   show a percentage only when it is below 100 */
			const share = (n, p, warnAt) => E('span', { 'class': p < 100 && p > warnAt ? 'wc-warn' : '' },
				p < 100 ? '%s (%s%%)'.format(n.toLocaleString(), p.toFixed(p < 1 ? 2 : 1)) : n.toLocaleString());
			parts.push(sec(_('Traffic (this connection)'), [
				kv(_('Downloaded'), '%s · %s pkts'.format(bytes(tx.bytes), (tx.packets || 0).toLocaleString())),
				kv(_('Uploaded'), '%s · %s pkts'.format(bytes(rx.bytes), (rx.packets || 0).toLocaleString())),
				kv(_('Retransmitted'), share(tx.retries || 0, rtry, 10), _('Frames the router had to send again')),
				kv(_('Failed'), share(tx.failed || 0, fail, 2), _('Frames given up after all retries'))
			]));

			parts.push(sec(_('Session'), [
				kv(_('Connected for'), st.connected_time != null ? dur(st.connected_time) : null),
				kv(_('Idle'), st.inactive != null ? (st.inactive < 1000 ? _('active now') : _('%s s').format(Math.round(st.inactive / 1000))) : null, _('Time since the device last sent anything. Phones idle a lot to save power; that is normal.')),
				kv(_('Authorized'), yes(st.authorized)),
				kv(_('Protected management frames (802.11w)'), yes(st.mfp)),
				kv(_('WMM (QoS)'), yes(st.wme))
			]));
		}

		parts.push(sec(_('History'), [
			kv(_('First seen'), s.first_seen ? '%s · %s'.format(ago(s.first_seen, now), new Date(s.first_seen * 1000).toLocaleString()) : null),
			kv(_('Last seen'), s.connected ? _('now') : (s.last_seen ? '%s · %s'.format(ago(s.last_seen, now), new Date(s.last_seen * 1000).toLocaleString()) : null)),
			s.connected && s.first_seen ? kv(_('In range for'), dur((s.last_seen || now) - s.first_seen)) : ''
		]));

		const tips = [];
		if (st && st.signal && st.signal < -75)
			tips.push(_('Weak signal: move the device closer to the router or away from walls and metal.'));
		if (st && st.tx && st.tx.packets > 200 && pct(st.tx.retries || 0, st.tx.packets) > 10 && pct(st.tx.retries || 0, st.tx.packets) < 100)
			tips.push(_('Many retransmissions: interference or distance; real speed is well below the link rate.'));
		if (tips.length)
			parts.unshift(E('div', { 'class': 'wc-p-tips' }, tips.map(t => E('div', {}, t))));

		this.panelEl.replaceChildren(
			E('div', { 'class': 'wc-p-head' }, [
				E('div', { 'class': 'wc-p-title' }, [
					E('div', { 'class': 'wc-p-name' }, s.hostname || _('unknown device')),
					E('div', { 'class': 'wc-sub' }, [ E('code', {}, s.mac), s.ipv4 ? [ ' · ', s.ipv4 ] : '', s.ipv6 ? [ ' · ', s.ipv6 ] : '' ]),
					E('div', {}, s.connected ? E('span', { 'class': 'wc-pill ok' }, [ E('i'), _('Online') ]) : E('span', { 'class': 'wc-pill' }, [ E('i'), _('Offline') ]))
				]),
				E('button', { 'class': 'wc-p-x', 'title': _('Close (Esc)'), 'aria-label': _('Close'), 'click': () => this.closePanel() }, '✕')
			]),
			E('div', { 'class': 'wc-p-body' }, parts),
			s.connected ? E('div', { 'class': 'wc-p-foot wc-sub' }, _('Live from the radio, refreshed every 5 seconds.')) : ''
		);
	},

	handleClear() {
		return ui.showModal(_('Clear WiFi client history'), [
			E('p', _('This forgets every recorded WiFi client (currently connected clients reappear within 30 seconds). Continue?')),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': ui.createHandlerFn(this, () =>
					callClearHistory().then(() => { ui.hideModal(); return callGetHistory().then(h => this.redraw(h)); })) }, _('Clear'))
			])
		]);
	},

	css() {
		return E('style', {}, `
.wc { --wc-ok: var(--ok, #2da44e); --wc-err: var(--err, #e5534b); --wc-warn: var(--warn, #d29922); --wc-info: var(--info, #3b82f6);
	--wc-line: var(--line, rgba(127,127,127,.25)); --wc-surface: var(--s2, rgba(127,127,127,.05)); --wc-head: var(--s1, rgba(127,127,127,.08));
	--wc-muted: var(--text-3, #888); --wc-text2: var(--text-2, inherit); }
.wc-descr { margin: .2em 0 .9em; color: var(--wc-text2); }
.wc-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: .7em; margin-bottom: 1em; }
.wc-card { background: var(--wc-surface); border: 1px solid var(--wc-line); border-radius: 8px; padding: .7em .9em; }
.wc-card.ok { border-left: 3px solid var(--wc-ok); }
.wc-card.bad { border-left: 3px solid var(--wc-err); }
.wc-card.warn { border-left: 3px solid var(--wc-warn); }
.wc-card-t { font-size: .75em; text-transform: uppercase; letter-spacing: .05em; color: var(--wc-muted); font-weight: 600; }
.wc-card-v { font-size: 1.45em; font-weight: 600; margin: .1em 0 .2em; }
.wc-card.bad .wc-card-v { color: var(--wc-err); }
.wc-card-s { font-size: .8em; color: var(--wc-muted); }
.wc-toolbar { position: sticky; top: var(--stick-top, 0); z-index: 30; background: var(--bg, var(--wc-head)); display: flex; flex-wrap: wrap; gap: .6em; align-items: center; padding: .55em 0; border-bottom: 1px solid var(--wc-line); margin-bottom: .8em; }
.wc-seg { display: inline-flex; border: 1px solid var(--line-2, var(--wc-line)); border-radius: 8px; overflow: hidden; }
.wc-seg button { background: transparent; color: var(--text, inherit); border: 0; padding: .4em .95em; cursor: pointer; font: inherit; font-size: .92em; display: inline-flex; gap: .45em; align-items: center; }
.wc-seg button + button { border-left: 1px solid var(--line-2, var(--wc-line)); }
.wc-seg button.active { background: var(--wc-info); color: var(--bg, #fff); font-weight: 600; }
.wc-seg button small { font-size: .78em; padding: 0 .45em; border-radius: 999px; background: color-mix(in srgb, currentColor 18%, transparent); }
.wc-toolbar input[type=search] { flex: 1 1 16em; min-width: 12em; }
.wc-spacer { margin-left: auto; }
.wc-wrap { border: 1px solid var(--wc-line); border-radius: 8px; overflow: auto; background: var(--wc-surface); }
table.wc-table { width: 100%; border-collapse: collapse; margin: 0; }
table.wc-table th { position: static; height: auto; background: var(--wc-head); color: var(--wc-muted); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .5em .8em; border-bottom: 1px solid var(--wc-line); white-space: nowrap; }
table.wc-table td { padding: .5em .8em; border-top: 1px solid var(--wc-line); vertical-align: middle; }
table.wc-table tbody tr:first-child td { border-top: 0; }
table.wc-table tbody tr:hover td { background: color-mix(in srgb, var(--s3, #888) 45%, transparent); }
table.wc-table code { font-family: var(--v-mono, monospace); background: none; padding: 0; }
tr.wc-off td { opacity: .62; }
.wc-sub { font-size: .8em; color: var(--wc-muted); }
.wc-dim { color: var(--wc-muted); }
.wc-tag { display: inline-block; font-size: .75em; padding: .02em .55em; border-radius: 999px; background: color-mix(in srgb, var(--wc-info) 16%, transparent); color: var(--wc-info); }
.wc-pill { display: inline-flex; align-items: center; gap: .4em; font-size: .85em; font-weight: 600; color: var(--wc-muted); }
.wc-pill i { width: .55em; height: .55em; border-radius: 50%; background: var(--wc-muted); }
.wc-pill.ok { color: var(--wc-ok); }
.wc-pill.ok i { background: var(--wc-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--wc-ok) 25%, transparent); }
.wc-bars { display: inline-flex; align-items: flex-end; gap: 2px; height: 14px; vertical-align: -2px; }
.wc-bars i { width: 4px; border-radius: 1px; background: color-mix(in srgb, var(--wc-muted) 35%, transparent); }
.wc-bars i:nth-child(1) { height: 25%; } .wc-bars i:nth-child(2) { height: 50%; } .wc-bars i:nth-child(3) { height: 75%; } .wc-bars i:nth-child(4) { height: 100%; }
.wc-bars i.on { background: var(--wc-muted); }
.wc-bars.ok i.on { background: var(--wc-ok); } .wc-bars.warn i.on { background: var(--wc-warn); } .wc-bars.bad i.on { background: var(--wc-err); }
.wc-empty { padding: 1.5em; text-align: center; color: var(--wc-muted); border: 1px dashed var(--wc-line); border-radius: 8px; }
table.wc-table tbody tr { cursor: pointer; }
table.wc-table tbody tr:focus-visible { outline: 2px solid var(--wc-info); outline-offset: -2px; }
table.wc-table tbody tr.wc-sel td { background: color-mix(in srgb, var(--wc-info) 14%, transparent); opacity: 1; }
table.wc-table tbody tr.wc-sel td:first-child { box-shadow: inset 3px 0 0 var(--wc-info); }
.wc-back { position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.35); opacity: 0; transition: opacity .2s; }
.wc-back.open { opacity: 1; }
.wc-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 1001; width: min(420px, 100vw); display: flex; flex-direction: column;
	background: var(--bg, #fff); color: var(--text, inherit); border-left: 1px solid var(--wc-line); box-shadow: -12px 0 32px rgba(0,0,0,.28);
	transform: translateX(100%); transition: transform .2s ease; }
.wc-panel.open { transform: none; }
.wc-p-head { display: flex; gap: .8em; align-items: flex-start; padding: 1em 1.1em .9em; border-bottom: 1px solid var(--wc-line); background: var(--wc-head); }
.wc-p-title { flex: 1; min-width: 0; display: grid; gap: .3em; }
.wc-p-name { font-size: 1.15em; font-weight: 600; overflow-wrap: anywhere; }
.wc-p-title code { font-family: var(--v-mono, monospace); background: none; padding: 0; }
.wc-p-x { background: transparent; border: 1px solid var(--wc-line); color: inherit; border-radius: 6px; width: 2em; height: 2em; cursor: pointer; font-size: 1em; line-height: 1; }
.wc-p-x:hover, .wc-p-x:focus-visible { border-color: var(--wc-info); outline: none; }
.wc-p-body { flex: 1; overflow: auto; padding: .3em 1.1em 1em; }
.wc-p-sec { padding: .8em 0; border-bottom: 1px solid var(--wc-line); }
.wc-p-sec:last-child { border-bottom: 0; }
.wc-p-sec h4 { margin: 0 0 .55em; font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--wc-muted); }
.wc-p-sec dl { display: grid; grid-template-columns: 11.5em 1fr; gap: .38em 1em; margin: 0; }
.wc-p-sec dt { color: var(--wc-muted); font-size: .9em; }
.wc-p-sec dd { margin: 0; font-variant-numeric: tabular-nums; }
.wc-p-sec dd[title], .wc-p-tbl th[title] { cursor: help; }
.wc-p-sec p { margin: 0; }
.wc-p-tbl { width: 100%; border-collapse: collapse; margin: 0 0 .7em; font-variant-numeric: tabular-nums; }
.wc-p-tbl th, .wc-p-tbl td { font-family: inherit; font-weight: normal; padding: .3em .5em; text-align: left; border-bottom: 1px solid var(--wc-line); position: static; height: auto; background: none; }
.wc-p-tbl thead th { font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--wc-muted); font-weight: 600; }
.wc-p-tbl tbody th { font-weight: normal; color: var(--wc-muted); font-size: .9em; }
.wc-p-tbl tr:last-child th, .wc-p-tbl tr:last-child td { border-bottom: 0; }
.wc-warn { color: var(--wc-warn); font-weight: 600; }
.wc-p-tips { margin: .9em 0 .2em; display: grid; gap: .45em; }
.wc-p-tips div { padding: .5em .7em; border-radius: 6px; border-left: 3px solid var(--wc-warn); background: color-mix(in srgb, var(--wc-warn) 12%, transparent); font-size: .9em; }
.wc-p-foot { padding: .6em 1.1em; border-top: 1px solid var(--wc-line); }
`);
	},

	render(history) {
		this.history = history || {};
		this.cardsEl = E('div');
		this.tableEl = E('div');
		this.backEl = E('div', { 'class': 'wc-back', 'hidden': '' });
		this.backEl.addEventListener('click', () => this.closePanel());
		this.panelEl = E('aside', { 'class': 'wc-panel', 'role': 'dialog', 'aria-label': _('Connection details'), 'hidden': '' });
		document.addEventListener('keydown', ev => { if (ev.key == 'Escape' && this.sel) this.closePanel(); });
		this.chips = [ [ 'all', _('All') ], [ 'on', _('Online') ], [ 'off', _('Offline') ] ].map(([ k, l ]) => {
			const b = E('button', { 'data-k': k }, [ l, ' ', E('small', {}, '') ]);
			b.addEventListener('click', () => { this.filter = k; this.redraw(); });
			return b;
		});
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Filter: name, MAC, IP, SSID…') });
		search.addEventListener('input', () => { this.q = search.value; this.redraw(); });

		const page = E('div', { 'class': 'wc' }, [
			this.css(),
			E('h2', {}, _('WiFi Clients')),
			E('p', { 'class': 'wc-descr' }, _('Phones, laptops and IoT devices connected to the router\'s WiFi now, plus those seen earlier. Updated every 30 seconds. The history lives in RAM and starts over after each reboot.')),
			this.cardsEl,
			E('div', { 'class': 'wc-toolbar' }, [
				E('div', { 'class': 'wc-seg' }, this.chips),
				search,
				E('span', { 'class': 'wc-spacer' }),
				E('button', { 'class': 'btn cbi-button-negative', 'disabled': L.hasViewPermission() ? null : '', 'click': ui.createHandlerFn(this, 'handleClear') }, _('Clear history')),
				E('button', { 'class': 'btn cbi-button', 'click': () => { location.href = L.url('admin/status/wifihistory/classic'); } }, _('Classic view'))
			]),
			this.tableEl,
			this.backEl,
			this.panelEl
		]);
		this.redraw();
		poll.add(() => L.resolveDefault(callGetHistory(), null).then(h => { if (h) this.redraw(h); }), 10);
		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
