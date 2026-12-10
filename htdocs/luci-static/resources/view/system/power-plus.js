'use strict';
'require view';
'require rpc';
'require ui';
'require uci';
'require fs';
'require poll';

/* power: System Control → Reboot (replaces syscontrol/reboot + syscontrol/shutdown; classic pages at
 * admin/system/syscontrol/classic_reboot and .../classic_shutdown).
 * Same actions as before: ubus system reboot, /usr/bin/autoreboot.sh force-reboot, /sbin/poweroff. */

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

const callReboot = rpc.declare({ object: 'system', method: 'reboot', expect: { result: 0 } });
const callInfo = rpc.declare({ object: 'system', method: 'info' });

const DAYS = [ _('Sun'), _('Mon'), _('Tue'), _('Wed'), _('Thu'), _('Fri'), _('Sat') ];

function fmtDur(s) {
	s = Math.max(0, Math.floor(s));
	const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return d ? _('%dd %dh').format(d, h) : h ? _('%dh %dm').format(h, m) : _('%dm').format(m);
}

/* "M H * * D[,D]" → seconds until next run, given router local time (seconds, as UTC fields) */
function nextCron(cron, local) {
	const f = (cron || '').trim().split(/\s+/);
	if (f.length < 5) return null;
	const min = +f[0], hour = +f[1];
	if (isNaN(min) || isNaN(hour)) return null;
	const days = f[4] == '*' ? [ 0, 1, 2, 3, 4, 5, 6 ] : f[4].split(',').map(Number);
	const now = new Date(local * 1000);
	for (let i = 0; i <= 7; i++) {
		const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i, hour, min));
		if (days.indexOf(t.getUTCDay()) >= 0 && t.getTime() > now.getTime())
			return { secs: (t.getTime() - now.getTime()) / 1000, day: t.getUTCDay(), hh: hour, mm: min };
	}
	return null;
}

return view.extend({
	load() {
		return Promise.all([
			uci.changes(),
			L.resolveDefault(callInfo(), {}),
			L.resolveDefault(fs.exec_direct('/usr/bin/autoreboot.sh', [ 'status' ]), ''),
			L.resolveDefault(fs.read('/etc/autoreboot.log'), '')
		]);
	},

	waitForDevice(title) {
		const started = Date.now();
		const msg = E('p', { 'class': 'spinning' }, _('Waiting for the router to come back…'));
		ui.showModal(title, [ msg, E('p', { 'class': 'pw-sub' }, _('This page reloads by itself when the router answers again (usually 1–2 minutes).')) ]);
		const t = window.setInterval(() => {
			const el = Math.round((Date.now() - started) / 1000);
			msg.textContent = el > 150 ? _('Still waiting (%ds) – the router has not answered yet. If it does not come back, check its power and lights.').format(el)
			                           : _('Waiting for the router to come back… %ds').format(el);
			if (el < 20) return;   // it is still shutting down
			fetch(window.location.href, { method: 'HEAD', cache: 'no-cache' }).then(() => { window.clearInterval(t); window.location.reload(); }).catch(() => {});
		}, 5000);
	},

	confirmAction(title, text, btnLabel, btnClass, fn) {
		ui.showModal(title, [
			E('p', {}, text),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn ' + btnClass, 'click': ui.createHandlerFn(this, () => { ui.hideModal(); return fn(); }) }, btnLabel)
			])
		]);
	},

	handleReboot() {
		this.confirmAction(_('Reboot the router?'),
			_('All services stop cleanly and the router restarts. Internet and WiFi are gone for about 1–2 minutes.'),
			_('Reboot'), 'cbi-button-action important',
			() => callReboot().then(res => {
				if (res != 0) throw new Error(_('The reboot command failed with code %d').format(res));
				this.waitForDevice(_('Rebooting…'));
			}).catch(e => ui.addNotification(null, E('p', e.message))));
	},

	handleForce() {
		this.confirmAction(_('Force reboot?'),
			_('Writes pending data to disk, then restarts immediately without stopping services – like pulling the power cable. Use it only if a normal reboot hangs.'),
			_('Force reboot'), 'cbi-button-negative',
			() => fs.exec('/usr/bin/autoreboot.sh', [ 'force-reboot' ]).then(r => {
				if (r.code != 0) throw new Error(_('The reboot command failed with code %d').format(r.code));
				this.waitForDevice(_('Rebooting…'));
			}).catch(e => ui.addNotification(null, E('p', e.message))));
	},

	handlePoweroff() {
		this.confirmAction(_('Power off the router?'),
			E('span', {}, [ _('The router shuts down and '), E('b', {}, _('stays off until someone unplugs and replugs its power cable')),
				_(' – it cannot be switched on again remotely (also not via Tailscale). Internet and WiFi stay down until then.') ]),
			_('Power off'), 'cbi-button-negative',
			() => fs.exec('/sbin/poweroff').then(() => {
				ui.showModal(_('Powering off…'), [ E('p', { 'class': 'spinning' }, _('The router is shutting down. Wait until its lights go out before unplugging it.')) ]);
			}).catch(e => ui.addNotification(null, E('p', e.message))));
	},

	render([ changes, info, status, log ]) {
		const st = {};
		(status || '').split('\n').forEach(l => { const i = l.indexOf('='); if (i > 0) st[l.slice(0, i)] = l.slice(i + 1); });
		const uptime = +(info.uptime || st.uptime || 0);
		const local = info.localtime || Math.floor(Date.now() / 1000);

		/* cards */
		const upB = E('b', {}, fmtDur(uptime));
		const bootAt = new Date((local - uptime) * 1000);
		const upS = E('span', {}, _('since %s').format('%s %02d:%02d'.format(DAYS[bootAt.getUTCDay()], bootAt.getUTCHours(), bootAt.getUTCMinutes())));

		let schedCard;
		if (st.enabled == '1' && st.cron) {
			const n = nextCron(st.cron.replace(/\s+\/usr\/bin.*$/, ''), local);
			schedCard = E('div', { 'class': 'pw-card ok' }, [ E('small', {}, _('Scheduled reboot')),
				E('b', {}, n ? _('in %s').format(fmtDur(n.secs)) : _('on')),
				E('span', {}, n ? _('next: %s %02d:%02d').format(DAYS[n.day], n.hh, n.mm) : st.cron) ]);
		}
		else schedCard = E('div', { 'class': 'pw-card' }, [ E('small', {}, _('Scheduled reboot')), E('b', {}, _('off')), E('span', {}, _('see Reboot Schedule')) ]);

		const wd = st.wd_enabled != '1' ? [ _('off'), '', '' ] : st.wd_hold == '1' ? [ _('paused'), 'warn', _('until the next reboot') ] : [ _('active'), 'ok', _('watching %s').format(st.wd_iface || 'phy0-ap0') ];

		const lines = (log || '').trim().split('\n').filter(l => l.trim()).reverse().slice(0, 8);
		const lastReboot = (log || '').trim().split('\n').reverse().find(l => /reboot/i.test(l) && !/paused|resume/i.test(l));

		poll.add(() => L.resolveDefault(callInfo(), {}).then(i => { if (i.uptime) upB.textContent = fmtDur(i.uptime); }), 30);

		const hasChanges = Object.keys(changes || {}).length > 0;

		return E('div', { 'class': 'pw' }, [
			E('style', {}, `
.pw-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.pw-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .7em; margin-bottom: 1em; }
.pw-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; min-width: 0; }
.pw-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.pw-card b { display: block; font-size: 1.15em; }
.pw-card span { display: block; font-size: .78em; color: var(--text-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pw-card.ok b { color: var(--ok, #2da44e); } .pw-card.warn b { color: var(--warn, #d29922); }
.pw-sec { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1em; }
.pw-sec > h3 { margin: 0; padding: .7em 1em; font-size: 1em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); display: flex; justify-content: space-between; align-items: baseline; }
.pw-sec > h3 a { font-size: .8em; font-weight: normal; }
.pw-row { display: flex; gap: 1.2em; align-items: center; justify-content: space-between; padding: .9em 1em; flex-wrap: wrap; }
.pw-row + .pw-row { border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
.pw-row > div:first-child { flex: 1 1 380px; min-width: 0; }
.pw-row h4 { margin: 0 0 .2em; font-size: .95em; }
.pw-row p { margin: 0; font-size: .85em; color: var(--text-2, inherit); }
.pw-row .btn { min-width: 9em; }
.pw-danger { border-color: color-mix(in srgb, var(--err, #e5534b) 45%, transparent); }
.pw-danger > h3 { color: var(--err, #e5534b); }
.pw-sub { font-size: .8em; color: var(--text-3, #888); }
.pw-log { margin: 0; padding: .7em 1em; font-family: var(--v-mono, monospace); font-size: 12px; line-height: 1.6; white-space: pre-wrap; color: var(--text-2, inherit); }
`),
			E('h2', {}, _('Reboot')),
			E('p', { 'class': 'pw-descr' }, _('Restart or power off the router. A reboot takes about 1–2 minutes; scheduled and watchdog reboots are set up under Reboot Schedule.')),
			hasChanges ? E('div', { 'class': 'alert-message warning' }, _('There are unsaved configuration changes – they will be lost on reboot. Save & Apply them first.')) : '',
			E('div', { 'class': 'pw-cards' }, [
				E('div', { 'class': 'pw-card' }, [ E('small', {}, _('Running for')), upB, upS ]),
				schedCard,
				E('div', { 'class': 'pw-card ' + wd[1] }, [ E('small', {}, _('5GHz watchdog')), E('b', {}, wd[0]), E('span', {}, wd[2]) ]),
				E('div', { 'class': 'pw-card' }, [ E('small', {}, _('Last logged reboot')), E('b', {}, lastReboot ? lastReboot.slice(0, 10) : '–'),
					E('span', {}, lastReboot ? lastReboot.slice(21) : _('none in /etc/autoreboot.log')) ])
			]),

			E('div', { 'class': 'pw-sec' }, [
				E('h3', {}, _('Restart')),
				E('div', { 'class': 'pw-row' }, [
					E('div', {}, [ E('h4', {}, _('Reboot')), E('p', {}, _('Stops all services cleanly, then restarts. Use this normally.')) ]),
					E('button', { 'class': 'btn cbi-button cbi-button-action important', 'click': ui.createHandlerFn(this, 'handleReboot') }, _('Reboot…'))
				]),
				E('div', { 'class': 'pw-row' }, [
					E('div', {}, [ E('h4', {}, _('Force reboot')), E('p', {}, _('Only if a normal reboot hangs: flushes the disk and restarts at once without stopping services, like pulling the power.')) ]),
					E('button', { 'class': 'btn cbi-button cbi-button-neutral', 'click': ui.createHandlerFn(this, 'handleForce') }, _('Force reboot…'))
				])
			]),

			E('div', { 'class': 'pw-sec pw-danger' }, [
				E('h3', {}, _('Power off')),
				E('div', { 'class': 'pw-row' }, [
					E('div', {}, [ E('h4', {}, _('Shut down the router')), E('p', {}, _('Use before unplugging or moving the router. It stays off until its power cable is unplugged and plugged in again – it cannot be switched on remotely.')) ]),
					E('button', { 'class': 'btn cbi-button cbi-button-negative', 'click': ui.createHandlerFn(this, 'handlePoweroff') }, _('Power off…'))
				])
			]),

			E('div', { 'class': 'pw-sec' }, [
				E('h3', {}, [ _('Recent reboot events'), E('a', { 'href': L.url('admin/system/syscontrol/autoreboot') }, _('Reboot Schedule →')) ]),
				lines.length ? E('pre', { 'class': 'pw-log' }, lines.join('\n'))
				             : E('p', { 'class': 'pw-log' }, _('No events yet. Scheduled, watchdog and forced reboots are logged in /etc/autoreboot.log.'))
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
