'use strict';
'require view';
'require fs';
'require ui';

/* manual-config: replaces luci-app-advancedplus "Advanced Edit" (classic page: admin/system/advancedplus/classic).
 * Backend /usr/libexec/manualconfig: syntax check, backup (/root/manual-config-backup, 5 per file),
 * service reload, and automatic rollback of risky files unless the browser confirms within 90 s. */

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

const HELPER = '/usr/libexec/manualconfig';
const STAGE = '/tmp/manualconfig.new';

const FILES = [
	{ key: 'network',  path: '/etc/config/network',  group: 'Network core', svc: 'network reload', risky: true,
	  descr: 'Interfaces, bridges, VLANs, IP addresses and static routes.' },
	{ key: 'wireless', path: '/etc/config/wireless', group: 'Network core', svc: 'wifi reload', risky: true,
	  descr: 'Radios and WiFi networks: SSID, password, channel, power.' },
	{ key: 'firewall', path: '/etc/config/firewall', group: 'Network core', svc: 'firewall reload', risky: true,
	  descr: 'Zones, forwardings, port forwards and traffic rules.' },
	{ key: 'dhcp',     path: '/etc/config/dhcp',     group: 'Network core', svc: 'dnsmasq + odhcpd reload', risky: true,
	  descr: 'DHCP pools, static leases and the DNS settings of dnsmasq.' },
	{ key: 'hosts',    path: '/etc/hosts',           group: 'DNS', svc: 'dnsmasq reload',
	  descr: 'Fixed host name → IP entries, answered by the router\'s DNS.' },
	{ key: 'dnsmasq',  path: '/etc/dnsmasq.conf',    group: 'DNS', svc: 'dnsmasq restart',
	  descr: 'Raw extra dnsmasq options. Normally everything here is commented out; prefer the DHCP file.' },
	{ key: 'ddns',     path: '/etc/config/ddns',     group: 'Services', svc: 'ddns restart',
	  descr: 'Dynamic DNS accounts. Contains provider passwords.' },
	{ key: 'nginx',    path: '/etc/config/nginx',    group: 'Services', svc: 'nginx reload', risky: true,
	  descr: 'Web server that serves this LuCI interface.' },
	{ key: 'wolplus',  path: '/etc/config/wolplus',  group: 'Services', svc: 'wolplus restart',
	  descr: 'Wake-on-LAN device list.' },
	{ key: 'arpbind',  path: '/etc/config/arpbind',  group: 'Services', svc: 'arpbind restart', descr: 'IP/MAC binding.' },
	{ key: 'mwan3',    path: '/etc/config/mwan3',    group: 'Network core', svc: 'mwan3 restart', risky: true, descr: 'Multi-WAN load balancing / failover.' },
	{ key: 'smartdns', path: '/etc/config/smartdns', group: 'DNS', svc: 'smartdns restart', descr: 'SmartDNS server.' },
	{ key: 'socat',    path: '/etc/config/socat',    group: 'Services', svc: 'socat restart', descr: 'Port forwarding with socat.' },
	{ key: 'parentcontrol', path: '/etc/config/parentcontrol', group: 'Services', svc: 'parentcontrol restart', descr: 'Parental control rules.' },
	{ key: 'autotimeset', path: '/etc/config/autotimeset', group: 'Services', svc: 'autotimeset restart', descr: 'Scheduled tasks of luci-app-autotimeset.' }
];

/* line diff (LCS); files here are a few hundred lines at most */
function diffLines(a, b) {
	const n = a.length, m = b.length;
	if (n * m > 4e6) return null;
	const w = m + 1, t = new Uint16Array((n + 1) * w);
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
	const out = [];
	let i = 0, j = 0;
	while (i < n || j < m) {
		if (i < n && j < m && a[i] === b[j]) { out.push([ ' ', a[i], i + 1 ]); i++; j++; }
		else if (j < m && (i >= n || t[i * w + j + 1] >= t[(i + 1) * w + j])) { out.push([ '+', b[j], j + 1 ]); j++; }
		else { out.push([ '-', a[i], i + 1 ]); i++; }
	}
	return out;
}

function fmtSize(n) { return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'; }
function fmtTime(s) { const d = new Date(s * 1000); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

return view.extend({
	load() {
		return Promise.all(FILES.map(f => L.resolveDefault(fs.stat(f.path), null)))
			.then(st => FILES.map((f, i) => Object.assign({}, f, { stat: st[i] })).filter(f => f.stat));
	},

	exec(args) {
		return fs.exec(HELPER, args).then(r => {
			const out = (r.stdout || '').trim();
			if (r.code != 0) throw new Error(out || (r.stderr || '').trim() || _('helper failed'));
			return out;
		});
	},

	dirty() { return this.cur && this.ta.value !== this.orig; },

	select(f, force) {
		if (!force && this.dirty() && !confirm(_('Discard your unsaved changes to %s?').format(this.cur.path))) return;
		this.cur = f;
		this.items.forEach(el => el.classList.toggle('active', el.dataset.key == f.key));
		this.hPath.textContent = f.path;
		this.hDescr.textContent = f.descr;
		this.hMeta.replaceChildren(...[
			E('span', {}, fmtSize(f.stat.size)), ' · ',
			E('span', {}, _('changed %s').format(fmtTime(f.stat.mtime))), ' · ',
			E('span', {}, _('on save: %s').format(f.svc)),
			f.risky ? [ ' · ', E('span', { 'class': 'mc-risk' }, _('auto-rollback if the router becomes unreachable')) ] : ''
		].flat().filter(x => x !== ''));
		this.ta.value = ''; this.ta.disabled = true;
		this.setMsg('', '');
		return fs.read(f.path).then(t => {
			this.orig = t;
			this.ta.value = t;
			this.ta.disabled = !!this.ro;
			this.ta.scrollTop = 0;
			this.update();
		}).catch(e => this.setMsg('err', e.message));
	},

	update() {
		const n = this.ta.value.split('\n').length;
		if (n != this.lines) {
			this.lines = n;
			let s = '';
			for (let i = 1; i <= n; i++) s += i + '\n';
			this.gutter.textContent = s;
		}
		this.gutter.scrollTop = this.ta.scrollTop;
		const d = this.dirty();
		this.root.classList.toggle('mc-dirty', !!d);
		this.state.textContent = d ? _('unsaved changes') : _('saved');
		this.btnSave.disabled = !d || !!this.ro;
		this.btnUndo.disabled = !d;
	},

	setMsg(cls, text) {
		this.msg.className = 'mc-msg ' + cls;
		this.msg.textContent = text;
		this.msg.style.display = text ? '' : 'none';
	},

	stageAndCheck() {
		return fs.write(STAGE, this.ta.value.replace(/\r\n?/g, '\n'), 384)
			.then(() => this.exec([ 'check', this.cur.key ]));
	},

	handleCheck() {
		return this.stageAndCheck()
			.then(() => this.setMsg('ok', _('Syntax OK.')))
			.catch(e => this.setMsg('err', _('Syntax error: %s').format(e.message)));
	},

	saveFile() {
		const f = this.cur, text = this.ta.value.replace(/\r\n?/g, '\n');
		return this.stageAndCheck().then(() => {
			this.setMsg('', '');
			const d = diffLines(this.orig.split('\n'), text.split('\n'));
			let add = 0, del = 0;
			const rows = [];
			if (d) {
				d.forEach((x, k) => {
					if (x[0] == '+') add++; else if (x[0] == '-') del++;
				});
				/* show changed lines with 2 lines of context */
				let lastShown = -1;
				d.forEach((x, k) => {
					const near = d.slice(Math.max(0, k - 2), k + 3).some(y => y[0] != ' ');
					if (!near) return;
					if (lastShown >= 0 && k > lastShown + 1) rows.push(E('div', { 'class': 'mc-d-gap' }, '⋯'));
					rows.push(E('div', { 'class': 'mc-d-' + (x[0] == '+' ? 'add' : x[0] == '-' ? 'del' : 'ctx') }, (x[0] == ' ' ? '  ' : x[0] + ' ') + x[1]));
					lastShown = k;
				});
			}
			ui.showModal(_('Save %s?').format(f.path), [
				E('p', {}, d ? _('%d line(s) added, %d removed.').format(add, del) : _('The file is too large to show the changes.')),
				rows.length ? E('div', { 'class': 'mc-diff' }, rows) : '',
				E('ul', { 'class': 'mc-steps' }, [
					E('li', {}, _('The current file is backed up first (last 5 kept, see Backups).')),
					E('li', {}, _('Then the service is reloaded: %s.').format(f.svc)),
					f.risky ? E('li', { 'class': 'mc-risk' }, _('If this page cannot reach the router again within 90 seconds, the router puts the old file back by itself.')) : ''
				]),
				E('div', { 'class': 'right' }, [
					E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
					E('button', { 'class': 'btn cbi-button-positive', 'click': ui.createHandlerFn(this, 'doApply', f, text) }, _('Save & apply'))
				])
			]);
		}).catch(e => this.setMsg('err', _('Not saved – syntax error: %s').format(e.message)));
	},

	doApply(f, text) {
		return this.exec([ 'apply', f.key ]).then(out => {
			if (out == 'unchanged') { ui.hideModal(); this.orig = text; this.update(); return; }
			const [ , backup, rb ] = out.split(' ');
			this.orig = text;
			this.update();
			if (+rb > 0) return this.confirmLoop(f, backup, +rb);
			ui.hideModal();
			this.setMsg('ok', _('Saved. Old version kept as %s.').format(backup));
			return this.refreshStat(f);
		}).catch(e => { ui.hideModal(); this.setMsg('err', e.message); });
	},

	/* keep calling "confirm" until the router answers again after the reload */
	confirmLoop(f, backup, rb) {
		const status = E('p', {}, _('Applying… waiting for the router to answer again.'));
		ui.showModal(_('Applying %s').format(f.path), [ E('p', { 'class': 'spinning' }, _('Reloading %s').format(f.svc)), status ]);
		const start = Date.now();
		const tryConfirm = () => {
			const left = rb - Math.round((Date.now() - start) / 1000);
			if (left <= 3) {
				ui.showModal(_('Change rolled back'), [
					E('p', {}, _('The router could not be reached after the change, so it restored the previous %s. Reload this page.').format(f.path)),
					E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': () => location.reload() }, _('Reload page')))
				]);
				return;
			}
			status.textContent = _('Waiting for the router… automatic rollback in %d s.').format(left);
			return this.exec([ 'confirm', f.key ])
				.then(r => {
					ui.hideModal();
					this.setMsg('ok', r == 'confirmed'
						? _('Saved and confirmed – the router is reachable. Old version kept as %s.').format(backup)
						: _('Saved. Old version kept as %s.').format(backup));
					return this.refreshStat(f);
				})
				.catch(() => new Promise(r => setTimeout(r, 2000)).then(tryConfirm));
		};
		return new Promise(r => setTimeout(r, 3000)).then(tryConfirm);
	},

	refreshStat(f) {
		return L.resolveDefault(fs.stat(f.path), null).then(st => { if (st) { f.stat = st; if (this.cur === f) this.select(f, true); } });
	},

	handleBackups() {
		const f = this.cur;
		return this.exec([ 'backups', f.key ]).then(out => {
			const list = out ? out.split('\n').map(l => l.split(' ')) : [];
			ui.showModal(_('Backups of %s').format(f.path), [
				list.length ? E('table', { 'class': 'mc-bk' }, list.map(([ name, size, mt ]) => E('tr', {}, [
					E('td', {}, fmtTime(+mt)), E('td', {}, fmtSize(+size)), E('td', { 'class': 'mc-sub' }, name),
					E('td', {}, E('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () =>
						this.exec([ 'show', f.key, name ]).then(t => {
							ui.hideModal();
							this.ta.value = t.endsWith('\n') ? t : t + '\n';
							this.update();
							this.setMsg('info', _('Backup %s loaded into the editor – review it, then Save & apply to restore it.').format(name));
						})) }, _('Load')))
				])))
				: E('p', {}, _('No backups yet. One is made automatically every time you save from this page.')),
				E('p', { 'class': 'mc-sub' }, _('Stored in /root/manual-config-backup/ (kept across reboots, last 5 per file).')),
				E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Close')))
			]);
		}).catch(e => this.setMsg('err', e.message));
	},

	render(files) {
		this.ro = (L.hasViewPermission && !L.hasViewPermission()) || null;
		this.ta = E('textarea', { 'class': 'mc-ta', 'spellcheck': 'false', 'wrap': 'off', 'autocomplete': 'off' });
		this.gutter = E('pre', { 'class': 'mc-gutter', 'aria-hidden': 'true' });
		this.hPath = E('code', { 'class': 'mc-path' });
		this.hDescr = E('div', { 'class': 'mc-descr' });
		this.hMeta = E('div', { 'class': 'mc-meta' });
		this.state = E('span', { 'class': 'mc-state' });
		this.msg = E('div', { 'class': 'mc-msg', 'style': 'display:none' });
		this.btnUndo = E('button', { 'class': 'btn cbi-button', 'click': () => { this.ta.value = this.orig; this.update(); this.setMsg('', ''); } }, _('Undo changes'));
		this.btnSave = E('button', { 'class': 'btn cbi-button cbi-button-positive', 'click': ui.createHandlerFn(this, 'saveFile') }, _('Save & apply…'));

		this.ta.addEventListener('input', () => this.update());
		this.ta.addEventListener('scroll', () => { this.gutter.scrollTop = this.ta.scrollTop; });
		this.ta.addEventListener('keydown', ev => {
			if (ev.key == 'Tab' && !ev.ctrlKey && !ev.altKey) {
				ev.preventDefault();
				const s = this.ta.selectionStart;
				this.ta.setRangeText('\t', s, this.ta.selectionEnd, 'end');
				this.update();
			}
			else if ((ev.ctrlKey || ev.metaKey) && ev.key == 's') {
				ev.preventDefault();
				if (this.dirty()) this.saveFile();
			}
		});
		window.addEventListener('beforeunload', ev => { if (this.dirty()) { ev.preventDefault(); ev.returnValue = ''; } });

		const groups = [];
		this.items = [];
		for (const g of [ 'Network core', 'DNS', 'Services' ]) {
			const fs_ = files.filter(f => f.group == g);
			if (!fs_.length) continue;
			groups.push(E('div', { 'class': 'mc-group' }, _(g)));
			for (const f of fs_) {
				const it = E('a', { 'class': 'mc-item', 'href': '#', 'data-key': f.key, 'click': ev => { ev.preventDefault(); this.select(f); } }, [
					E('span', { 'class': 'mc-name' }, [ f.path.replace(/^\/etc\/(config\/)?/, ''), f.risky ? E('span', { 'class': 'mc-dot', 'title': _('Mistakes here can cut the connection to the router') }) : '' ]),
					E('span', { 'class': 'mc-sub' }, f.path)
				]);
				this.items.push(it);
				groups.push(it);
			}
		}

		this.root = E('div', { 'class': 'mc' }, [
			E('style', {}, `
.mc-intro { color: var(--text-2, inherit); margin: .2em 0 1em; }
.mc-intro b { color: var(--warn, #d29922); }
.mc-wrap { display: grid; grid-template-columns: 220px 1fr; gap: 1em; align-items: start; }
@media (max-width: 800px) { .mc-wrap { grid-template-columns: 1fr; } }
.mc-list { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); padding: .4em; position: sticky; top: calc(var(--stick-top, 0px) + .5em); }
.mc-group { font-size: .7em; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--text-3, #888); padding: .7em .6em .3em; }
.mc-item { display: block; padding: .4em .6em; border-radius: 6px; text-decoration: none !important; color: inherit; border-left: 3px solid transparent; }
.mc-item:hover { background: var(--s3, rgba(127,127,127,.1)); }
.mc-item.active { background: var(--s3, rgba(127,127,127,.14)); border-left-color: var(--info, #3b82f6); }
.mc-name { display: flex; align-items: center; gap: .4em; font-weight: 600; }
.mc-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warn, #d29922); display: inline-block; }
.mc-sub { display: block; font-size: .75em; color: var(--text-3, #888); }
.mc-ed { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); overflow: hidden; min-width: 0; }
.mc-head { padding: .7em .9em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
.mc-path { font-family: var(--v-mono, monospace); font-size: 1em; font-weight: 600; background: none; padding: 0; }
.mc-descr { margin-top: .15em; color: var(--text-2, inherit); }
.mc-meta { margin-top: .25em; font-size: .78em; color: var(--text-3, #888); }
.mc-risk { color: var(--warn, #d29922); }
.mc-body { display: flex; height: min(64vh, 640px); background: var(--bg, transparent); }
.mc-gutter, textarea.mc-ta { font-family: var(--v-mono, monospace) !important; font-size: 12.5px !important; line-height: 20px !important; letter-spacing: 0 !important; margin: 0 !important; padding: 8px 10px !important; box-sizing: border-box; }
.mc-gutter { flex: none; min-width: 3.2em; text-align: right; color: var(--text-3, #888); opacity: .7; overflow: hidden; user-select: none; border-right: 1px solid var(--line, rgba(127,127,127,.25)); background: var(--s1, transparent); white-space: pre; }
textarea.mc-ta { flex: 1; width: auto !important; max-width: none !important; height: 100% !important; min-height: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; outline: none; resize: none; background: transparent !important; color: var(--text, inherit); white-space: pre; overflow: auto; tab-size: 4; }
.mc-foot { display: flex; align-items: center; gap: .5em; flex-wrap: wrap; padding: .6em .9em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
.mc-foot .mc-sp { flex: 1; }
.mc-state { font-size: .8em; color: var(--text-3, #888); }
.mc-dirty .mc-state { color: var(--warn, #d29922); font-weight: 600; }
.mc-msg { margin: 0; padding: .55em .9em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); font-size: .9em; white-space: pre-wrap; }
.mc-msg.ok { color: var(--ok, #2da44e); } .mc-msg.err { color: var(--err, #e5534b); } .mc-msg.info { color: var(--info, #3b82f6); }
.mc-diff { max-height: 45vh; overflow: auto; font-family: var(--v-mono, monospace); font-size: 12px; line-height: 1.5; border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 6px; padding: .4em 0; margin: .5em 0; white-space: pre; }
.mc-diff > div { padding: 0 .7em; }
.mc-d-add { background: color-mix(in srgb, var(--ok, #2da44e) 15%, transparent); }
.mc-d-del { background: color-mix(in srgb, var(--err, #e5534b) 15%, transparent); }
.mc-d-ctx { opacity: .65; } .mc-d-gap { opacity: .5; text-align: center; }
.mc-steps { margin: .5em 0 1em 1.2em; } .mc-steps li { margin: .2em 0; }
table.mc-bk { width: 100%; border-collapse: collapse; margin: .5em 0; }
table.mc-bk td { padding: .35em .5em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
`),
			E('h2', {}, _('Manual Config')),
			E('p', { 'class': 'mc-intro' }, [
				_('Edit configuration files directly as text. Use it for things the normal pages cannot do; '),
				E('b', {}, _('a mistake can stop a service or cut your connection to the router.')),
				_(' Every save is syntax-checked, the old file is backed up, and files marked with a dot are rolled back automatically if the router becomes unreachable.')
			]),
			E('div', { 'class': 'mc-wrap' }, [
				E('nav', { 'class': 'mc-list' }, groups),
				E('div', { 'class': 'mc-ed' }, [
					E('div', { 'class': 'mc-head' }, [ this.hPath, this.hDescr, this.hMeta ]),
					E('div', { 'class': 'mc-body' }, [ this.gutter, this.ta ]),
					this.msg,
					E('div', { 'class': 'mc-foot' }, [
						this.state,
						E('span', { 'class': 'mc-sp' }),
						E('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, 'handleBackups') }, _('Backups')),
						E('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, 'handleCheck') }, _('Check syntax')),
						this.btnUndo,
						this.btnSave
					])
				])
			]),
			E('p', { 'class': 'mc-sub', 'style': 'margin-top:.8em' }, [
				_('Tab inserts a tab, Ctrl+S saves. '),
				E('a', { 'href': L.url('admin/system/advancedplus/classic') }, _('Classic page'))
			])
		]);

		if (files.length) this.select(files[0], true);
		else this.root.querySelector('.mc-ed').replaceChildren(E('p', { 'style': 'padding:1em' }, _('None of the supported files exist.')));
		return this.root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
