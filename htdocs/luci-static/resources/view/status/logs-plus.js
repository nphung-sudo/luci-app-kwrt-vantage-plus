'use strict';
'require view';
'require fs';
'require poll';
'require ui';

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

/* logs-plus: readable System Log / Kernel Log (replaces status/syslog and status/dmesg).
 * Mode follows the menu path: .../logs/dmesg → kernel log, otherwise system log.
 * Data: /usr/libexec/syslog-wrapper and /bin/dmesg -r (stock ACL luci-mod-status-logs), /proc/uptime for kernel timestamps. */

const LEVELS = [
	[ 0, 'emerg', _('Emergency') ], [ 1, 'alert', _('Alert') ], [ 2, 'crit', _('Critical') ], [ 3, 'err', _('Error') ],
	[ 4, 'warn', _('Warning') ], [ 5, 'notice', _('Notice') ], [ 6, 'info', _('Info') ], [ 7, 'debug', _('Debug') ]
];
const LV = {}; LEVELS.forEach(([ n, k ]) => LV[k] = n); LV.warning = 4; LV.error = 3;
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const RE_SYS = /^\w{3} (\w{3}) +(\d+) (\d\d):(\d\d):(\d\d) (\d{4}) (\w+)\.(\w+) ([^:]*?)(?:\[(\d+)\])?: ?(.*)$/;

function pad(n) { return (n < 10 ? '0' : '') + n; }

return view.extend({
	q: '',
	level: 7,
	src: '',
	hideSsh: true,
	newestFirst: true,
	live: true,
	limit: 500,

	isKernel() {
		return /dmesg/.test(location.pathname + location.search) || (L.env.requestpath || []).includes('dmesg');
	},

	load() {
		this.kernel = this.isKernel();
		return this.fetch();
	},

	fetch() {
		if (this.kernel)
			return Promise.all([
				fs.exec_direct('/bin/dmesg', [ '-r' ]),
				L.resolveDefault(fs.read('/proc/uptime'), '')
			]).then(([ txt, up ]) => this.parseKernel(txt, parseFloat(up)));
		return fs.exec_direct('/usr/libexec/syslog-wrapper').then(txt => this.parseSys(txt));
	},

	parseSys(txt) {
		const out = [];
		for (const line of (txt || '').split('\n')) {
			if (!line) continue;
			const m = line.match(RE_SYS);
			if (!m) { if (out.length) out[out.length - 1].msg += '\n' + line; continue; }
			let [ , mon, d, hh, mm, ss, y, fac, lvl, prog, pid, msg ] = m;
			let src = prog.trim();
			if (src == 'kernel') {
				msg = msg.replace(/^\[\s*\d+\.\d+\]\s*/, '');
				const k = msg.match(/^([\w-]+)[ :]/);
				if (k && msg.indexOf(':') > 0 && msg.indexOf(':') < 40) src = 'kernel/' + k[1];
			}
			let lv = LV[lvl] ?? 6, demoted = false;
			/* uWSGI and tailscaled write their normal status chatter to stderr, which procd logs as daemon.err */
			if (/^(uwsgi|tailscaled)/.test(src) && lv == 3 && !/error|fail|denied|cannot|unable|timeout|timed out/i.test(msg)) { lv = 6; demoted = true; }
			out.push({ t: new Date(+y, MON[mon], +d, +hh, +mm, +ss), lvl: lv, demoted: demoted, fac: fac, src: src, pid: pid, msg: msg, raw: line });
		}
		return out;
	},

	parseKernel(txt, uptime) {
		const out = [], boot = uptime ? Date.now() - uptime * 1000 : null;
		let last = 6;
		for (const line of (txt || '').split('\n')) {
			const m = line.match(/^<(\w+)>(?:\[\s*(\d+\.\d+)\]\s?)?(.*)$/);
			if (!m) continue;
			if (m[1] == 'c' && out.length) { out[out.length - 1].msg += m[3]; continue; }
			const lvl = parseInt(m[1], 10) & 7;
			last = lvl;
			const sec = m[2] ? parseFloat(m[2]) : null, msg = m[3];
			const k = msg.match(/^([\w.-]+)[ :]/);
			const src = (k && msg.indexOf(':') > 0 && msg.indexOf(':') < 40) ? k[1] : 'kernel';
			out.push({ t: (boot && sec != null) ? new Date(boot + sec * 1000) : null, sec: sec, lvl: isNaN(lvl) ? last : lvl, src: src, msg: msg, raw: line });
		}
		return out;
	},

	/* --- filtering / rendering ------------------------------------------------ */

	visible() {
		const q = this.q.trim().toLowerCase();
		return this.entries.filter(e => e.lvl <= this.level
			&& (!this.src || e.src == this.src)
			&& !(this.hideSsh && !this.kernel && e.src == 'dropbear')
			&& (!q || (e.src + ' ' + e.msg).toLowerCase().indexOf(q) > -1));
	},

	fmtTime(e) {
		if (!e.t) return e.sec != null ? e.sec.toFixed(3) : '';
		return pad(e.t.getHours()) + ':' + pad(e.t.getMinutes()) + ':' + pad(e.t.getSeconds());
	},

	fmtDay(t) {
		return t ? t.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
	},

	highlight(text) {
		const q = this.q.trim();
		if (!q) return text;
		const parts = [], lo = text.toLowerCase(), ql = q.toLowerCase();
		let i = 0, j;
		while ((j = lo.indexOf(ql, i)) > -1) {
			if (j > i) parts.push(text.slice(i, j));
			parts.push(E('mark', {}, text.slice(j, j + q.length)));
			i = j + q.length;
		}
		parts.push(text.slice(i));
		return parts;
	},

	renderSummary() {
		const base = this.entries.filter(e => !(this.hideSsh && !this.kernel && e.src == 'dropbear'));
		const nErr = base.filter(e => e.lvl <= 3).length, nWarn = base.filter(e => e.lvl == 4).length;
		const counts = {};
		for (const e of base) counts[e.src] = (counts[e.src] || 0) + 1;
		const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 12);
		const first = this.entries.find(e => e.t), last = this.entries.slice().reverse().find(e => e.t);
		const lvlChip = (n, cls, label, lv) => E('button', {
			'class': 'lp-chip ' + cls + (this.level == lv ? ' active' : ''),
			'title': _('Show only this level and worse'),
			'click': () => { this.level = (this.level == lv ? 7 : lv); this.sync(); }
		}, [ E('b', {}, '' + n), ' ', label ]);
		return E('div', { 'class': 'lp-summary' }, [
			E('div', { 'class': 'lp-range' }, first && last
				? _('%d lines · %s → %s').format(this.entries.length, this.fmtDay(first.t) + ' ' + this.fmtTime(first), this.fmtDay(last.t) + ' ' + this.fmtTime(last))
				: _('%d lines').format(this.entries.length)),
			E('div', { 'class': 'lp-chips' }, [
				lvlChip(nErr, 'err', _('errors'), 3),
				lvlChip(nWarn, 'warn', _('warnings'), 4),
				E('span', { 'class': 'lp-sep' }),
				...top.map(s => E('button', {
					'class': 'lp-chip src' + (this.src == s ? ' active' : ''),
					'title': _('Show only messages from %s').format(s),
					'click': () => { this.src = (this.src == s ? '' : s); this.sync(); }
				}, [ s, ' ', E('small', {}, '' + counts[s]) ]))
			])
		]);
	},

	renderRows() {
		let list = this.visible();
		const total = list.length;
		if (this.newestFirst) list = list.slice().reverse();
		const more = list.length > this.limit;
		if (more) list = list.slice(0, this.limit);
		const rows = [];
		let day = null;
		for (const e of list) {
			const dk = e.t ? e.t.toDateString() : null;
			if (dk && dk != day) {
				day = dk;
				rows.push(E('div', { 'class': 'lp-day' }, this.fmtDay(e.t)));
			}
			const lv = LEVELS[e.lvl] || LEVELS[6];
			rows.push(E('div', { 'class': 'lp-row l' + e.lvl, 'title': e.raw }, [
				E('span', { 'class': 'lp-time' }, this.fmtTime(e)),
				E('span', { 'class': 'lp-lvl', 'title': lv[2] + (e.fac ? ' · ' + e.fac : '') + (e.demoted ? ' · ' + _('logged as "err" because this program writes all its messages to stderr – not a real error') : '') }, lv[1] + (e.demoted ? '*' : '')),
				E('span', { 'class': 'lp-src', 'title': e.pid ? 'PID ' + e.pid : '' }, e.src),
				E('span', { 'class': 'lp-msg' }, this.highlight(e.msg))
			]));
		}
		this.countEl.textContent = _('%d of %d lines').format(total, this.entries.length);
		if (!rows.length)
			return E('div', { 'class': 'lp-empty' }, _('No log line matches the current filter'));
		return E('div', { 'class': 'lp-log' }, [
			...rows,
			more ? E('button', { 'class': 'btn cbi-button lp-more', 'click': () => { this.limit += 1000; this.sync(); } },
				_('Show %d more (older) lines').format(Math.min(1000, total - this.limit))) : ''
		]);
	},

	sync() {
		this.levelSel.value = '' + this.level;
		this.summaryEl.replaceChildren(this.renderSummary());
		this.logEl.replaceChildren(this.renderRows());
	},

	refresh() {
		return this.fetch().then(entries => {
			const changed = !this.entries || entries.length != this.entries.length || (entries.length && entries[entries.length - 1].raw != this.entries[this.entries.length - 1].raw);
			this.entries = entries;
			if (changed) this.sync();
		}).catch(() => {});
	},

	handleExport() {
		const text = this.visible().map(e => e.raw).join('\n') + '\n';
		const a = E('a', { 'href': URL.createObjectURL(new Blob([ text ], { type: 'text/plain' })), 'download': (this.kernel ? 'kernel-log' : 'system-log') + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '') + '.txt' });
		document.body.appendChild(a); a.click(); a.remove();
	},

	css() {
		return E('style', {}, `
.lp { --lp-ok: var(--ok, #2da44e); --lp-err: var(--err, #e5534b); --lp-warn: var(--warn, #d29922); --lp-info: var(--info, #3b82f6);
	--lp-line: var(--line, rgba(127,127,127,.25)); --lp-surface: var(--s2, rgba(127,127,127,.05)); --lp-head: var(--s1, rgba(127,127,127,.08));
	--lp-muted: var(--text-3, #888); --lp-text2: var(--text-2, inherit); }
.lp-descr { margin: .2em 0 .8em; color: var(--lp-text2); }
.lp-summary { background: var(--lp-surface); border: 1px solid var(--lp-line); border-radius: 8px; padding: .6em .8em; margin-bottom: .8em; }
.lp-range { font-size: .82em; color: var(--lp-muted); margin-bottom: .45em; }
.lp-chips { display: flex; flex-wrap: wrap; gap: .35em; align-items: center; }
.lp-sep { width: 1px; height: 1.4em; background: var(--lp-line); margin: 0 .3em; }
.lp-chip { border: 1px solid var(--line-2, var(--lp-line)); background: transparent; color: var(--text, inherit); border-radius: 999px; padding: .15em .8em; cursor: pointer; font: inherit; font-size: .85em; }
.lp-chip small { color: var(--lp-muted); }
.lp-chip:hover { border-color: var(--lp-info); }
.lp-chip.active { background: var(--lp-info); border-color: var(--lp-info); color: var(--bg, #fff); }
.lp-chip.active small { color: inherit; opacity: .8; }
.lp-chip.err b { color: var(--lp-err); } .lp-chip.warn b { color: var(--lp-warn); }
.lp-chip.err.active { background: var(--lp-err); border-color: var(--lp-err); } .lp-chip.warn.active { background: var(--lp-warn); border-color: var(--lp-warn); }
.lp-chip.active b { color: inherit; }
.lp-toolbar { position: sticky; top: var(--stick-top, 0); z-index: 30; background: var(--bg, var(--lp-head)); display: flex; flex-wrap: wrap; gap: .6em; align-items: center; padding: .55em 0; border-bottom: 1px solid var(--lp-line); margin-bottom: .6em; }
.lp-toolbar input[type=search] { flex: 1 1 16em; min-width: 12em; }
.lp-toolbar select { width: auto; }
.lp-toolbar label { display: inline-flex; gap: .35em; align-items: center; white-space: nowrap; cursor: pointer; font-size: .9em; }
.lp-count { margin-left: auto; color: var(--lp-muted); font-size: .85em; }
.lp-log { border: 1px solid var(--lp-line); border-radius: 8px; background: var(--lp-surface); font-family: var(--v-mono, monospace); font-size: 12.5px; line-height: 1.5; overflow: hidden; }
.lp-day { background: var(--lp-head); color: var(--lp-muted); font-family: var(--font, sans-serif); font-size: .8em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; padding: .35em .8em; border-bottom: 1px solid var(--lp-line); border-top: 1px solid var(--lp-line); }
.lp-day:first-child { border-top: 0; }
.lp-row { display: grid; grid-template-columns: 5.6em 4.2em minmax(6em, 11em) 1fr; gap: .8em; padding: .12em .8em; border-left: 3px solid transparent; }
.lp-row:hover { background: color-mix(in srgb, var(--s3, #888) 45%, transparent); }
.lp-time { color: var(--lp-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.lp-lvl { font-size: .85em; text-transform: uppercase; color: var(--lp-muted); white-space: nowrap; }
.lp-src { color: var(--lp-info); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lp-msg { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
.lp-row.l0, .lp-row.l1, .lp-row.l2, .lp-row.l3 { border-left-color: var(--lp-err); background: color-mix(in srgb, var(--lp-err) 7%, transparent); }
.lp-row.l0 .lp-lvl, .lp-row.l1 .lp-lvl, .lp-row.l2 .lp-lvl, .lp-row.l3 .lp-lvl { color: var(--lp-err); font-weight: 700; }
.lp-row.l4 { border-left-color: var(--lp-warn); }
.lp-row.l4 .lp-lvl { color: var(--lp-warn); font-weight: 700; }
.lp-row.l7 { opacity: .7; }
.lp-msg mark { background: color-mix(in srgb, var(--lp-warn) 45%, transparent); color: inherit; border-radius: 2px; padding: 0 1px; }
.lp-more { display: block; margin: .6em auto; }
.lp-empty { padding: 1.5em; text-align: center; color: var(--lp-muted); border: 1px dashed var(--lp-line); border-radius: 8px; }
@media (max-width: 800px) { .lp-row { grid-template-columns: 5.6em 1fr; } .lp-lvl { display: none; } .lp-msg { grid-column: 1 / -1; } }
`);
	},

	render(entries) {
		this.entries = entries || [];
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Search the log…') });
		let deb;
		search.addEventListener('input', () => { window.clearTimeout(deb); deb = window.setTimeout(() => { this.q = search.value; this.limit = 500; this.sync(); }, 150); });
		this.levelSel = E('select', { 'class': 'cbi-input-select', 'title': _('Minimum importance') }, [
			[ 7, _('All levels') ], [ 6, _('Info and above') ], [ 5, _('Notice and above') ], [ 4, _('Warnings and errors') ], [ 3, _('Errors only') ]
		].map(([ v, l ]) => E('option', { 'value': v }, l)));
		this.levelSel.addEventListener('change', () => { this.level = +this.levelSel.value; this.sync(); });
		const cb = (label, prop, title, after) => {
			const i = E('input', { 'type': 'checkbox' });
			i.checked = !!this[prop];
			i.addEventListener('change', () => { this[prop] = i.checked; if (after) after(); this.sync(); });
			return E('label', { 'title': title || '' }, [ i, label ]);
		};
		this.countEl = E('span', { 'class': 'lp-count' });
		this.summaryEl = E('div');
		this.logEl = E('div');

		const tools = [
			search, this.levelSel,
			cb(_('Newest first'), 'newestFirst'),
			cb(_('Live'), 'live', _('Re-read the log every 5 seconds'))
		];
		if (!this.kernel)
			tools.splice(2, 0, cb(_('Hide SSH logins'), 'hideSsh', _('Hide dropbear (SSH server) connect/auth/exit lines')));
		tools.push(
			E('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, 'handleExport'), 'title': _('Download the lines that match the current filter') }, _('Export')),
			E('button', { 'class': 'btn cbi-button', 'click': () => { location.href = L.url('admin/status/logs', this.kernel ? 'classic_dmesg' : 'classic_syslog'); } }, _('Classic view')),
			this.countEl);

		const page = E('div', { 'class': 'lp' }, [
			this.css(),
			E('h2', {}, this.kernel ? _('Kernel Log') : _('System Log')),
			E('p', { 'class': 'lp-descr' }, this.kernel
				? _('Messages from the Linux kernel and drivers (WiFi, Ethernet, storage…) since the last boot. Times are converted from seconds-since-boot to the router clock.')
				: _('Messages from services on the router (DHCP, DNS, WiFi, SSH, cron…). The buffer is in RAM and holds the most recent lines only; it is cleared on reboot. Click a chip to filter, hover a line to see the raw text.')),
			this.summaryEl,
			E('div', { 'class': 'lp-toolbar' }, tools),
			this.logEl
		]);
		this.sync();
		poll.add(() => this.live ? this.refresh() : Promise.resolve(), 5);
		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
