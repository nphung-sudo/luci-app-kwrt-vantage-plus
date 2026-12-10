'use strict';
'require view';
'require fs';
'require ui';

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

/* processes-plus: readable replacement for Status → Processes.
 * Data: /usr/libexec/procplus (one /proc snapshot as JSON). CPU % comes from the difference between two snapshots.
 * Signals: /bin/kill, the same as the stock view (ACL luci-mod-status-processes). */

const SCRIPT = '/usr/libexec/procplus';

function snap() {
	return fs.exec_direct(SCRIPT, [], 'json');
}

function fmtKB(kb) {
	kb = +kb || 0;
	if (kb >= 1048576) return (kb / 1048576).toFixed(1) + ' GB';
	if (kb >= 1024) return (kb / 1024).toFixed(kb >= 102400 ? 0 : 1) + ' MB';
	return kb + ' KB';
}

function fmtDur(s) {
	s = Math.max(0, Math.floor(s));
	const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	if (d) return d + 'd ' + h + 'h';
	if (h) return h + 'h ' + m + 'm';
	if (m) return m + 'm';
	return s + 's';
}

const STATES = {
	R: [ 'run', _('Running') ], S: [ 'sleep', _('Sleeping (waiting for an event)') ], I: [ 'sleep', _('Idle kernel thread') ],
	D: [ 'wait', _('Uninterruptible wait (usually disk/driver I/O)') ], Z: [ 'zombie', _('Zombie: exited, parent has not collected it') ],
	T: [ 'stop', _('Stopped') ], t: [ 'stop', _('Traced/stopped by debugger') ], X: [ 'zombie', _('Dead') ]
};

return view.extend({
	sortKey: 'cpu',
	sortDir: -1,
	showKernel: false,
	query: '',
	interval: 5,

	load() {
		return snap().then(a => new Promise(r => window.setTimeout(r, 1000)).then(() => snap()).then(b => [ a, b ]))
			.catch(e => ({ error: e }));
	},

	/* --- data ------------------------------------------------------------- */

	compute(prev, cur) {
		const dt = Math.max(1, cur.ticks - prev.ticks), pmap = {};
		for (const p of prev.procs) pmap[p.pid] = p;
		const hz = cur.hz || 100, now = cur.uptime;
		let sumRss = 0, busy = 0, nUser = 0, nThreads = 0, nKernel = 0;
		const rows = cur.procs.map(p => {
			const o = pmap[p.pid];
			const cpu = (o && o.start == p.start) ? Math.max(0, (p.ticks - o.ticks) / dt * 100) : 0;
			if (p.kthread) nKernel++; else { nUser++; nThreads += p.threads; sumRss += p.rss; }
			busy += cpu;
			return Object.assign({}, p, { cpu: cpu, age: now - p.start / hz, mem: p.rss / cur.mem.total * 100 });
		});
		const cpuAll = (cur.idle != null && prev.idle != null) ? Math.max(0, 100 - (cur.idle - prev.idle) / dt * 100) : busy;
		return { rows, sumRss, busy: cpuAll, nUser, nThreads, nKernel, snap: cur };
	},

	/* --- rendering -------------------------------------------------------- */

	card(title, big, sub, pct, cls) {
		return E('div', { 'class': 'pp-card' }, [
			E('div', { 'class': 'pp-card-t' }, title),
			E('div', { 'class': 'pp-card-v' }, big),
			pct != null ? E('div', { 'class': 'pp-bar ' + (cls || '') }, E('i', { 'style': 'width:%d%%'.format(Math.min(100, Math.round(pct))) })) : '',
			E('div', { 'class': 'pp-card-s' }, sub)
		]);
	},

	renderCards(d) {
		const m = d.snap.mem, used = m.total - m.avail, upct = used / m.total * 100;
		const other = Math.max(0, used - d.sumRss);
		const s = d.snap, cpu = Math.min(100, d.busy);
		return E('div', { 'class': 'pp-cards' }, [
			this.card(_('CPU'), '%.1f %%'.format(cpu), _('%d cores · load %s / %s / %s').format(s.ncpu, s.load[0].toFixed(2), s.load[1].toFixed(2), s.load[2].toFixed(2)), cpu, cpu > 80 ? 'bad' : cpu > 50 ? 'warn' : ''),
			this.card(_('Memory'), '%s / %s'.format(fmtKB(used), fmtKB(m.total)),
				E('span', { 'title': _('“Other” is kernel, drivers/NSS firmware memory, tmpfs and buffers – memory no single process owns. Process sizes are RSS and can count shared libraries more than once.') },
					_('%s available · processes %s · other %s ⓘ').format(fmtKB(m.avail), fmtKB(d.sumRss), fmtKB(other))),
				upct, upct > 90 ? 'bad' : upct > 75 ? 'warn' : ''),
			this.card(_('Processes'), '' + d.nUser, _('%d threads · %d kernel threads').format(d.nThreads, d.nKernel)),
			this.card(_('Uptime'), fmtDur(s.uptime), m.swapTotal ? _('swap %s used').format(fmtKB(m.swapTotal - m.swapFree)) : _('no swap'))
		]);
	},

	sortVal(p, k) {
		switch (k) {
		case 'pid': return p.pid;
		case 'name': return (p.svc || p.name).toLowerCase();
		case 'user': return p.user;
		case 'cpu': return p.cpu * 1e6 + p.rss / 1e3;
		case 'mem': return p.rss;
		case 'threads': return p.threads;
		case 'age': return p.age;
		}
		return 0;
	},

	renderRow(p, total) {
		const st = STATES[p.state] || [ 'sleep', p.state ];
		const cmd = p.cmd || '[' + p.name + ']';
		const canSignal = !p.kthread && p.pid > 1;
		const sig = (n, label, cls, confirmMsg) => E('button', {
			'class': 'btn cbi-button pp-sig ' + cls,
			'title': { 1: _('SIGHUP – many daemons reload their config'), 15: _('SIGTERM – ask the process to exit (procd restarts managed services)'), 9: _('SIGKILL – force kill immediately') }[n],
			'click': ui.createHandlerFn(this, 'handleSignal', n, p, confirmMsg)
		}, label);
		return E('tr', { 'class': 'pp-row' + (p.kthread ? ' kthread' : '') + (p.cpu >= 5 ? ' busy' : '') }, [
			E('td', { 'class': 'pp-pid' }, '' + p.pid),
			E('td', { 'class': 'pp-proc' }, [
				E('div', {}, [
					E('b', {}, p.name),
					p.svc && p.svc != p.name ? E('span', { 'class': 'pp-svc', 'title': _('procd service (/etc/init.d/%s)').format(p.svc) }, p.svc) : '',
					p.svc && p.svc == p.name ? E('span', { 'class': 'pp-svc', 'title': _('procd service (/etc/init.d/%s)').format(p.svc) }, _('service')) : '',
					p.ppid > 1 && !p.kthread ? E('span', { 'class': 'pp-ppid' }, _('child of %d').format(p.ppid)) : ''
				]),
				p.kthread ? '' : E('div', { 'class': 'pp-cmd', 'title': cmd }, cmd)
			]),
			E('td', { 'class': 'pp-user' }, p.user),
			E('td', {}, E('span', { 'class': 'pp-state ' + st[0], 'title': st[1] }, p.state)),
			E('td', { 'class': 'pp-num' }, [
				E('span', { 'class': p.cpu >= 0.05 ? '' : 'pp-dim' }, p.cpu >= 0.05 ? p.cpu.toFixed(1) + '%' : '0'),
				p.cpu < 0.05 ? '' : E('div', { 'class': 'pp-bar small' + (p.cpu > 50 ? ' bad' : p.cpu > 20 ? ' warn' : '') }, E('i', { 'style': 'width:%d%%'.format(Math.min(100, Math.round(p.cpu))) }))
			]),
			E('td', { 'class': 'pp-num' }, p.kthread ? E('span', { 'class': 'pp-dim' }, '–') : [
				E('span', { 'title': _('Resident memory (RSS) – %.1f%% of RAM; virtual size %s').format(p.mem, fmtKB(p.vsz)) }, fmtKB(p.rss)),
				E('div', { 'class': 'pp-bar small mem' + (p.mem > 25 ? ' warn' : '') }, E('i', { 'style': 'width:%d%%'.format(Math.min(100, Math.ceil(p.mem))) }))
			]),
			E('td', { 'class': 'pp-num' }, p.threads > 1 ? '' + p.threads : E('span', { 'class': 'pp-dim' }, '1')),
			E('td', { 'class': 'pp-num pp-dim2' }, fmtDur(p.age)),
			E('td', { 'class': 'pp-act' }, canSignal ? [
				sig(1, 'HUP', '', null),
				sig(15, 'TERM', 'neg', _('Terminate %s (PID %d)?')),
				sig(9, 'KILL', 'neg', _('Force-kill %s (PID %d)? Unsaved state is lost.'))
			] : '')
		]);
	},

	renderTable() {
		const d = this.data, q = this.query.trim().toLowerCase();
		let rows = d.rows.filter(p => (this.showKernel || !p.kthread)
			&& (!q || ('' + p.pid) == q || (p.name + ' ' + p.cmd + ' ' + (p.svc || '') + ' ' + p.user).toLowerCase().indexOf(q) > -1));
		rows.sort((a, b) => {
			const x = this.sortVal(a, this.sortKey), y = this.sortVal(b, this.sortKey);
			return (x < y ? -1 : x > y ? 1 : 0) * this.sortDir || a.pid - b.pid;
		});
		const head = [
			[ 'pid', _('PID') ], [ 'name', _('Process') ], [ 'user', _('User') ], [ null, _('State') ],
			[ 'cpu', _('CPU') ], [ 'mem', _('Memory') ], [ 'threads', _('Thr.') ], [ 'age', _('Running for') ], [ null, '' ]
		].map(([ k, t ]) => {
			const th = E('th', { 'class': (k ? 'pp-sortable' : '') + (k == this.sortKey ? ' sorted' : '') + ([ 'cpu', 'mem', 'threads', 'age' ].includes(k) ? ' pp-num' : '') }, [
				t, k == this.sortKey ? E('span', { 'class': 'pp-arrow' }, this.sortDir < 0 ? ' ↓' : ' ↑') : ''
			]);
			if (k) th.addEventListener('click', () => {
				if (this.sortKey == k) this.sortDir = -this.sortDir;
				else { this.sortKey = k; this.sortDir = ([ 'name', 'user', 'pid' ].includes(k)) ? 1 : -1; }
				this.redraw();
			});
			return th;
		});
		this.countEl.textContent = _('%d shown').format(rows.length);
		return E('table', { 'class': 'pp-table' }, [
			E('thead', {}, E('tr', {}, head)),
			E('tbody', {}, rows.length ? rows.map(p => this.renderRow(p)) : E('tr', {}, E('td', { 'colspan': 9, 'class': 'pp-empty' }, _('No process matches the filter'))))
		]);
	},

	redraw() {
		const t = this.renderTable(), c = this.renderCards(this.data);
		this.tableWrap.replaceChildren(t);
		this.cardsWrap.replaceChildren(c);
	},

	handleSignal(signum, p, confirmMsg) {
		if (confirmMsg && !window.confirm(confirmMsg.format(p.name, p.pid)))
			return Promise.resolve();
		return fs.exec('/bin/kill', [ '-' + signum, '' + p.pid ]).then(res => {
			if (res.code != 0)
				ui.addNotification(null, E('p', _('kill -%d %d failed: %s').format(signum, p.pid, (res.stderr || '').trim() || res.code)), 'error');
			else
				ui.addTimeLimitedNotification(null, E('p', _('Sent %s to %s (PID %d).').format({ 1: 'SIGHUP', 9: 'SIGKILL', 15: 'SIGTERM' }[signum], p.name, p.pid)), 4000, 'info');
			return new Promise(r => window.setTimeout(r, 600)).then(() => this.refresh());
		}).catch(e => ui.addNotification(null, E('p', e.message), 'error'));
	},

	refresh() {
		if (this.busy) return Promise.resolve();
		this.busy = true;
		return snap().then(cur => {
			this.data = this.compute(this.last, cur);
			this.last = cur;
			this.redraw();
		}).catch(() => {}).finally(() => { this.busy = false; });
	},

	schedule() {
		window.clearTimeout(this.timer);
		if (!this.interval) return;
		this.timer = window.setTimeout(() => {
			if (!document.body.contains(this.page)) return;
			(document.hidden ? Promise.resolve() : this.refresh()).then(() => this.schedule());
		}, this.interval * 1000);
	},

	css() {
		return E('style', {}, `
.pp { --pp-ok: var(--ok, #2da44e); --pp-err: var(--err, #e5534b); --pp-warn: var(--warn, #d29922); --pp-info: var(--info, #3b82f6);
	--pp-line: var(--line, rgba(127,127,127,.25)); --pp-surface: var(--s2, rgba(127,127,127,.05)); --pp-head: var(--s1, rgba(127,127,127,.08));
	--pp-muted: var(--text-3, #888); --pp-text2: var(--text-2, inherit); }
.pp-descr { margin: .2em 0 .9em; color: var(--pp-text2); }
.pp-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .7em; margin-bottom: 1em; }
.pp-card { background: var(--pp-surface); border: 1px solid var(--pp-line); border-radius: 8px; padding: .7em .9em; }
.pp-card-t { font-size: .75em; text-transform: uppercase; letter-spacing: .05em; color: var(--pp-muted); font-weight: 600; }
.pp-card-v { font-size: 1.45em; font-weight: 600; margin: .1em 0 .3em; font-variant-numeric: tabular-nums; }
.pp-card-s { font-size: .8em; color: var(--pp-muted); margin-top: .35em; }
.pp-card-s span[title] { cursor: help; }
.pp-bar { height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--pp-muted) 22%, transparent); overflow: hidden; }
.pp-bar > i { display: block; height: 100%; background: var(--pp-info); border-radius: 3px; }
.pp-bar.warn > i { background: var(--pp-warn); }
.pp-bar.bad > i { background: var(--pp-err); }
.pp-bar.small { height: 3px; margin-top: 3px; width: 4.5em; margin-left: auto; }
.pp-bar.mem > i { background: color-mix(in srgb, var(--pp-info) 70%, var(--pp-ok)); }
.pp-toolbar { position: sticky; top: var(--stick-top, 0); z-index: 30; background: var(--bg, var(--pp-head)); display: flex; flex-wrap: wrap; gap: .6em; align-items: center; padding: .55em 0; border-bottom: 1px solid var(--pp-line); margin-bottom: .7em; }
.pp-toolbar input[type=search] { flex: 1 1 18em; min-width: 14em; }
.pp-toolbar label { white-space: nowrap; display: inline-flex; gap: .35em; align-items: center; cursor: pointer; font-size: .92em; }
.pp-toolbar select { width: auto; }
.pp-count { color: var(--pp-muted); font-size: .85em; margin-left: auto; }
.pp-tablewrap { border: 1px solid var(--pp-line); border-radius: 8px; overflow: auto; background: var(--pp-surface); }
table.pp-table { width: 100%; border-collapse: collapse; margin: 0; }
table.pp-table th { position: static; height: auto; background: var(--pp-head); color: var(--pp-muted); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .55em .7em; border-bottom: 1px solid var(--pp-line); white-space: nowrap; user-select: none; }
table.pp-table th.pp-sortable { cursor: pointer; }
table.pp-table th.pp-sortable:hover, table.pp-table th.sorted { color: var(--text, inherit); }
table.pp-table td { padding: .45em .7em; border-top: 1px solid var(--pp-line); vertical-align: middle; }
table.pp-table tbody tr:first-child td { border-top: 0; }
table.pp-table tbody tr:hover td { background: color-mix(in srgb, var(--s3, #888) 45%, transparent); }
table.pp-table .pp-num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pp-pid { color: var(--pp-muted); font-variant-numeric: tabular-nums; width: 4em; }
.pp-proc { max-width: 0; width: 55%; }
.pp-proc b { font-weight: 600; }
.pp-cmd { font-family: var(--v-mono, monospace); font-size: .78em; color: var(--pp-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: .1em; }
.pp-svc { font-size: .72em; margin-left: .5em; padding: .05em .55em; border-radius: 999px; background: color-mix(in srgb, var(--pp-info) 16%, transparent); color: var(--pp-info); }
.pp-ppid { font-size: .72em; margin-left: .5em; color: var(--pp-muted); }
.pp-user { color: var(--pp-text2); white-space: nowrap; }
.pp-state { display: inline-block; min-width: 1.6em; text-align: center; font-size: .75em; font-weight: 700; padding: .05em .4em; border-radius: 4px; cursor: help;
	background: color-mix(in srgb, var(--pp-muted) 18%, transparent); color: var(--pp-muted); }
.pp-state.run { background: color-mix(in srgb, var(--pp-ok) 18%, transparent); color: var(--pp-ok); }
.pp-state.wait { background: color-mix(in srgb, var(--pp-warn) 20%, transparent); color: var(--pp-warn); }
.pp-state.zombie, .pp-state.stop { background: color-mix(in srgb, var(--pp-err) 18%, transparent); color: var(--pp-err); }
.pp-dim { color: var(--pp-muted); opacity: .7; }
.pp-dim2 { color: var(--pp-muted); }
tr.pp-row.busy td.pp-num:nth-child(5) span { color: var(--pp-warn); font-weight: 600; }
tr.pp-row.kthread b { font-weight: normal; color: var(--pp-muted); }
.pp-act { white-space: nowrap; text-align: right; width: 1%; }
.pp-act .pp-sig { font-size: .72em; padding: .15em .55em; min-height: 0; height: auto; line-height: 1.4; margin-left: .25em; opacity: .35; transition: opacity .1s; }
tr.pp-row:hover .pp-sig, .pp-sig:focus { opacity: 1; }
.pp-sig.neg:hover { color: var(--pp-err); border-color: var(--pp-err); }
.pp-empty { text-align: center; color: var(--pp-muted); padding: 1.5em !important; }
.pp-err { padding: 1em; border: 1px solid var(--pp-err); border-radius: 8px; }
`);
	},

	render(res) {
		if (!Array.isArray(res))
			return E('div', { 'class': 'pp' }, [ this.css(), E('h2', {}, _('Processes')),
				E('div', { 'class': 'pp-err' }, [
					E('p', {}, _('Could not read the process list (%s).').format(res && res.error ? res.error.message : '?')),
					E('p', {}, _('If the page was just installed, log out of LuCI and log in again so the new permission is loaded.')),
					E('a', { 'class': 'btn cbi-button', 'href': L.url('admin/status/processes/classic') }, _('Open classic view'))
				]) ]);

		this.last = res[1];
		this.data = this.compute(res[0], res[1]);

		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Filter: name, PID, command line, service, user…') });
		search.addEventListener('input', () => { this.query = search.value; this.redraw(); });
		const kcb = E('input', { 'type': 'checkbox' });
		kcb.addEventListener('change', () => { this.showKernel = kcb.checked; this.redraw(); });
		const sel = E('select', { 'class': 'cbi-input-select', 'title': _('Auto refresh') },
			[ [ 0, _('Paused') ], [ 2, _('Every 2 s') ], [ 5, _('Every 5 s') ], [ 10, _('Every 10 s') ] ].map(([ v, t ]) => E('option', { 'value': v, 'selected': v == this.interval ? '' : null }, t)));
		sel.addEventListener('change', () => { this.interval = +sel.value; this.schedule(); });

		this.countEl = E('span', { 'class': 'pp-count' });
		this.cardsWrap = E('div');
		this.tableWrap = E('div', { 'class': 'pp-tablewrap' });

		this.page = E('div', { 'class': 'pp' }, [
			this.css(),
			E('h2', {}, _('Processes')),
			E('p', { 'class': 'pp-descr' }, _('Programs running on the router, busiest first. CPU is measured over the refresh interval (100%% = all %d cores busy). Hover a state letter or the memory figure for details; signal buttons appear when you hover a row.').format(this.last.ncpu)),
			this.cardsWrap,
			E('div', { 'class': 'pp-toolbar' }, [
				search,
				E('label', { 'title': _('Kernel threads (shown in [brackets]) belong to the kernel and drivers; they have no command line and cannot be signalled') }, [ kcb, _('Show kernel threads') ]),
				sel,
				E('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, 'refresh') }, _('Refresh')),
				E('button', { 'class': 'btn cbi-button', 'click': () => { location.href = L.url('admin/status/processes/classic'); } }, _('Classic view')),
				this.countEl
			]),
			this.tableWrap
		]);
		this.redraw();
		this.schedule();
		return this.page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
