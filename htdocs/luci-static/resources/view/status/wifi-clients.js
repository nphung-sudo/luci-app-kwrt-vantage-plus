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
				return E('tr', { 'class': s.connected ? '' : 'wc-off' }, [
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
`);
	},

	render(history) {
		this.history = history || {};
		this.cardsEl = E('div');
		this.tableEl = E('div');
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
			this.tableEl
		]);
		this.redraw();
		poll.add(() => L.resolveDefault(callGetHistory(), null).then(h => { if (h) this.redraw(h); }), 10);
		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
