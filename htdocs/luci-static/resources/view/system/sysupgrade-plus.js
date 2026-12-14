'use strict';
'require view';
'require fs';
'require ui';
'require rpc';
'require uci';
'require dom';
'require poll';

// sysupgrade-plus: System → System upgrade (replaces luci-app-gpsysupgrade's page).
// Shows the real installed build (DISTRIB_REVISION, not the stale /etc/openwrt_version), every build on the
// server, downloads in the background with progress, checks the image with sysupgrade -T and only flashes
// after a confirm dialog. All work is done by /usr/libexec/sysupgrade-plus (TLS verified, no curl -k).

var isReadonlyView = !L.hasViewPermission() || null;
var SU_CSS = ".su-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.su-root .cbi-section { padding: 12px 16px; }\n.su-root h3 { margin: 0 0 8px; font-size: 1em; }\n.su-kv td.su-k { width: 11em; color: var(--text-3, #888); }\n.su-root code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); font-size: .85em; padding: 1px 5px; border-radius: 4px; }\n.su-dim { color: var(--text-3, #888); font-size: .82em; margin: 4px 0; }\n.su-ok { color: var(--ok, #3fb950); }\n.su-new { color: var(--warn, #d29922); }\n.su-bad, .su-badtxt { color: var(--err, #e5534b); }\n.su-warn { padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 10%, transparent); }\n.su-table td { vertical-align: middle; }\n.su-table td.su-radio { width: 2.5em; text-align: center; }\n.su-table tr.su-pick td { background: color-mix(in srgb, var(--ok, #3fb950) 7%, transparent); }\n.su-tag { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 999px; font-size: .75em; font-weight: 600; }\n.su-tag.su-cur { color: var(--text-3, #888); border: 1px solid var(--line, rgba(127,127,127,.35)); }\n.su-tag.su-up { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.su-tag.su-down { color: var(--warn, #d29922); background: color-mix(in srgb, var(--warn, #d29922) 14%, transparent); }\n.su-notes { margin-top: 8px; }\n.su-notes summary { cursor: pointer; font-size: .85em; color: var(--text-3, #888); }\n.su-notes pre, .su-pre { white-space: pre-wrap; font-size: .82em; padding: 8px 10px; border-radius: 6px; background: var(--s2, rgba(127,127,127,.1)); max-height: 16em; overflow: auto; }\n.su-bar { height: 8px; border-radius: 999px; background: var(--s2, rgba(127,127,127,.2)); overflow: hidden; margin: 6px 0 10px; }\n.su-bar > div { height: 100%; background: var(--ok, #3fb950); transition: width .4s; }\n.su-opts { margin: 12px 0; display: grid; gap: 2px; }\n.su-opts label { margin-top: 8px; cursor: pointer; }\n.su-opts .su-dim { margin: 0 0 0 1.6em; }\n.su-acts { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 4px; }\n.su-list li { margin: 4px 0; }";
var HELPER = '/usr/libexec/sysupgrade-plus';
var HELPER_RO = HELPER + '-ro';	// symlink: info/check/status only (read ACL)
var callBoard = rpc.declare({ object: 'system', method: 'board' });
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function helper(args) {
	return fs.exec(/^(info|check|status)$/.test(args[0]) ? HELPER_RO : HELPER, args).then(function(r) {
		try { return JSON.parse(r.stdout || '{}'); }
		catch (e) { return { ok: false, error: (r.stderr || r.stdout || _('No answer from %s').format(HELPER)).trim() }; }
	});
}

// Kwrt builds are named by date: mm.dd.yyyy
function vDate(v) { var m = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(v || ''); return m ? new Date(+m[3], +m[1] - 1, +m[2]) : null; }
function vNum(v) { var d = vDate(v); return d ? d.getTime() : 0; }
function vText(v) { var d = vDate(v); return d ? '%d %s %d'.format(d.getDate(), MON[d.getMonth()], d.getFullYear()) : (v || '?'); }
function days(a, b) { return Math.round((vNum(a) - vNum(b)) / 86400000); }
function mib(n) { return (n / 1048576).toFixed(1) + ' MiB'; }
function htmlText(s) {
	var d = new DOMParser().parseFromString('<div>' + (s || '').replace(/<\/(h\d|p|div|li)>|<br\s*\/?>/gi, '$&\n') + '</div>', 'text/html');
	return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

return view.extend({
	load: function() {
		return Promise.all([
			helper(['info']),
			helper(['status']),
			L.resolveDefault(callBoard(), {}),
			L.resolveDefault(uci.changes(), {})
		]);
	},

	suCheck: function() {
		var self = this;
		dom.content(this.suServer, E('p', { 'class': 'spinning' }, _('Asking %s…').format(this.suInfo.dir)));
		return helper(['check']).then(function(r) {
			self.suRemote = r;
			if (r.ok && !self.suPick) self.suPick = r.latest;
			self.suRenderServer();
			self.suRenderInstall();
		});
	},

	suRenderServer: function() {
		var self = this, r = this.suRemote || {}, cur = this.suInfo.current;
		if (!r.ok) {
			dom.content(this.suServer, [
				E('p', { 'class': 'su-bad' }, r.error || _('Check failed.')),
				E('button', { 'class': 'btn cbi-button-action', 'click': ui.createHandlerFn(this, 'suCheck') }, _('Try again'))
			]);
			return;
		}
		var d = days(r.latest, cur), head;
		if (d > 0) head = E('p', { 'class': 'su-new' }, [E('b', {}, _('Newer build available: %s').format(vText(r.latest))), ' ', _('(%d days newer than this router)').format(d)]);
		else head = E('p', { 'class': 'su-ok' }, _('This router runs the newest build on the server.'));
		var rows = (r.versions || []).slice(0, 12).map(function(x) {
			var dd = days(x.version, cur), tag;
			if (dd == 0) tag = E('span', { 'class': 'su-tag su-cur' }, _('installed'));
			else if (dd > 0) tag = E('span', { 'class': 'su-tag su-up' }, _('newer'));
			else tag = E('span', { 'class': 'su-tag su-down' }, _('older'));
			var radio = E('input', { 'type': 'radio', 'name': 'su-ver', 'value': x.version, 'checked': x.version == self.suPick ? '' : null,
				'disabled': (self.suBusy() || isReadonlyView) ? '' : null,
				'change': function() { self.suPick = x.version; self.suRenderInstall(); } });
			return E('tr', { 'class': 'tr' + (x.version == self.suPick ? ' su-pick' : '') }, [
				E('td', { 'class': 'td su-radio' }, radio),
				E('td', { 'class': 'td' }, [E('b', {}, vText(x.version)), ' ', E('code', {}, x.version), ' ', tag]),
				E('td', { 'class': 'td' }, x.size),
				E('td', { 'class': 'td su-dim' }, _('uploaded %s').format(x.date))
			]);
		});
		var notes = htmlText(r.logs);
		dom.content(this.suServer, [
			head,
			E('table', { 'class': 'table su-table' }, rows),
			E('p', { 'class': 'su-dim' }, [_('Builds are named by date (month.day.year). Pick an older one only to go back after a bad upgrade.'), ' ',
				E('a', { 'href': '#', 'click': function(ev) { ev.preventDefault(); self.suCheck(); } }, _('Check again'))]),
			notes ? E('details', { 'class': 'su-notes' }, [E('summary', {}, _('Notes from the server (in Chinese)')), E('pre', {}, notes)]) : ''
		]);
	},

	suBusy: function() { var s = (this.suStatus || {}).state; return s == 'downloading' || s == 'verifying' || s == 'flashing'; },

	suPoll: function() {
		var self = this;
		return helper(['status']).then(function(st) {
			var was = (self.suStatus || {}).state;
			self.suStatus = st;
			self.suRenderInstall();
			if (!self.suBusy() && was != st.state && self.suRemote) self.suRenderServer();
		});
	},

	suDownload: function() {
		var self = this;
		return helper(['download', this.suPick]).then(function(r) {
			if (!r.ok) ui.addNotification(null, E('p', r.error || _('Download failed to start.')));
			return self.suPoll();
		});
	},

	suDiscard: function() {
		var self = this;
		return helper(['discard']).then(function() { return self.suPoll(); });
	},

	suRenderInstall: function() {
		var self = this, st = this.suStatus || {}, s = st.state || 'idle', pick = this.suPick, out = [];
		var cur = this.suInfo.current, pickInfo = ((this.suRemote || {}).versions || []).filter(function(x) { return x.version == pick; })[0];

		if (s == 'downloading' || s == 'verifying') {
			var pct = st.total ? Math.min(100, Math.floor(st.bytes * 100 / st.total)) : 0;
			out.push(E('p', {}, s == 'downloading'
				? _('Downloading %s: %s of %s').format(vText(st.version), mib(st.bytes), mib(st.total))
				: _('Checking the image with sysupgrade -T…')));
			out.push(E('div', { 'class': 'su-bar' }, E('div', { 'style': 'width:%d%%'.format(s == 'verifying' ? 100 : pct) })));
			out.push(E('button', { 'class': 'btn cbi-button-reset', 'click': ui.createHandlerFn(this, 'suDiscard') }, _('Cancel download')));
		} else if (s == 'ready') {
			out.push(E('p', { 'class': 'su-ok' }, [E('b', {}, _('Ready: %s downloaded and accepted by sysupgrade -T.').format(vText(st.version)))]));
			out.push(E('p', { 'class': 'su-dim' }, ['SHA-256 ', E('code', {}, st.sha256 || '?'), ' · ', mib(st.bytes), ' · ', _('kept in RAM (/tmp) until reboot')]));
			if (st.version != pick) out.push(E('p', { 'class': 'su-warn' }, _('You picked %s, but the downloaded image is %s. Discard it to download the other one.').format(vText(pick), vText(st.version))));
		} else if (s == 'failed') {
			out.push(E('p', { 'class': 'su-bad' }, [_('Download or check failed: '), st.error || _('unknown error')]));
			if (st.test) out.push(E('pre', { 'class': 'su-pre' }, st.test));
		} else if (s == 'flashing') {
			out.push(E('p', { 'class': 'su-warn' }, _('Flashing has started. Do not power off the router.')));
		}

		var keep = E('input', { 'type': 'checkbox', 'checked': this.suKeep !== false ? '' : null, 'change': function(ev) { self.suKeep = ev.target.checked; self.suRenderInstall(); } });
		var pkgs = E('input', { 'type': 'checkbox', 'checked': this.suPkgs ? '' : null, 'change': function(ev) { self.suPkgs = ev.target.checked; } });
		out.push(E('div', { 'class': 'su-opts' }, [
			E('label', {}, [keep, ' ', E('b', {}, _('Keep settings'))]),
			E('div', { 'class': 'su-dim' }, _('Keeps /etc/config, the files in /etc/sysupgrade.conf and /lib/upgrade/keep.d (this router\'s LuCI customizations are listed there).')),
			this.suKeep === false ? E('p', { 'class': 'su-bad' }, _('Off = factory reset: Internet login, Wi-Fi, IP addresses and every setting are erased. The router comes back on its default address.')) : '',
			E('label', {}, [pkgs, ' ', E('b', {}, _('Save the list of installed packages'))]),
			E('div', { 'class': 'su-dim' }, _('Adds /etc/backup/installed_packages.txt to the kept files, for reference. Kwrt itself reinstalls extra packages after the first internet connection (opkg restore).'))
		]));

		var ready = s == 'ready' && st.version == pick;
		var acts = [];
		if (s == 'idle' || s == 'failed' || (s == 'ready' && st.version != pick))
			acts.push(E('button', { 'class': 'btn cbi-button-action', 'disabled': (!pick || isReadonlyView || (s == 'ready')) ? '' : null,
				'click': ui.createHandlerFn(this, 'suDownload') },
				pick ? _('Download %s%s').format(vText(pick), pickInfo ? ' (' + pickInfo.size + ')' : '') : _('Download')));
		if (s == 'ready' || s == 'failed')
			acts.push(E('button', { 'class': 'btn cbi-button-reset', 'click': ui.createHandlerFn(this, 'suDiscard') }, _('Discard download')));
		acts.push(E('button', { 'class': 'btn cbi-button-negative', 'disabled': (ready && !isReadonlyView) ? null : '',
			'click': function() { self.suConfirm(); } }, _('Install…')));
		out.push(E('div', { 'class': 'su-acts' }, acts));
		if (pick && days(pick, cur) < 0) out.push(E('p', { 'class': 'su-warn' }, _('%s is older than the installed build: this is a downgrade.').format(vText(pick))));
		dom.content(this.suInstall, out);
	},

	suConfirm: function() {
		var self = this, st = this.suStatus, keep = this.suKeep !== false, cur = this.suInfo.current;
		var dd = days(st.version, cur);
		var list = [
			E('li', {}, [_('From'), ' ', E('b', {}, vText(cur)), ' ', _('to'), ' ', E('b', {}, vText(st.version)),
				dd < 0 ? E('span', { 'class': 'su-tag su-down' }, _('downgrade')) : dd == 0 ? E('span', { 'class': 'su-tag su-cur' }, _('same build')) : '']),
			E('li', {}, keep ? _('Settings: kept') : E('b', { 'class': 'su-badtxt' }, _('Settings: ERASED (factory reset)'))),
			E('li', {}, _('Internet, Wi-Fi and this page go down for about 3–5 minutes while the router writes the new firmware and reboots.')),
			E('li', {}, _('Do not power off the router until it is back.'))
		];
		if (Object.keys(this.suChanges || {}).length) list.push(E('li', { 'class': 'su-badtxt' }, _('There are unsaved changes on other pages: they are lost.')));
		ui.showModal(_('Install %s?').format(vText(st.version)), [
			E('ul', { 'class': 'su-list' }, list),
			E('p', { 'class': 'su-dim' }, [_('Have a backup? '), E('a', { 'href': L.url('admin/system/flash') }, _('System → Backup / Flash Firmware')), _(' can download one first.')]),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': function() { self.suFlash(keep); } }, _('Install and reboot'))
			])
		]);
	},

	suFlash: function(keep) {
		var self = this, ver = this.suStatus.version;
		return helper(['flash', ver, keep ? '1' : '0', this.suPkgs ? '1' : '0']).then(function(r) {
			if (!r.ok) {
				ui.hideModal();
				ui.addNotification(null, E('p', r.error || _('Flash refused.')));
				return self.suPoll();
			}
			poll.stop();
			var t0 = Date.now(), msg = E('p', {}, _('Writing firmware and rebooting…'));
			ui.showModal(_('Upgrading to %s').format(vText(ver)), [
				E('p', { 'class': 'spinning' }, _('Do not power off the router.')),
				msg,
				keep ? '' : E('p', { 'class': 'su-warn' }, _('Settings were not kept: the router comes back on its default address, not this one.'))
			]);
			var ping = function() {
				var s = Math.round((Date.now() - t0) / 1000);
				msg.textContent = _('Waiting for the router… %d s').format(s) + (s > 300 ? ' ' + _('(taking longer than usual)') : '');
				var img = new Image();
				img.onload = function() { window.location = L.url('admin/system/gpsysupgrade'); };
				img.onerror = function() { window.setTimeout(ping, 5000); };
				img.src = L.resource('icons/loading.svg') + '?' + Math.random();
			};
			window.setTimeout(ping, 60000);
		});
	},

	render: function(data) {
		var self = this, info = data[0] || {}, board = data[2] || {};
		if (!document.getElementById('sysupgrade-plus-style')) document.head.appendChild(E('style', { 'id': 'sysupgrade-plus-style' }, SU_CSS));
		this.suInfo = info;
		this.suStatus = data[1] || {};
		this.suChanges = data[3] || {};
		if (this.suStatus.state == 'ready' || this.suBusy()) this.suPick = this.suStatus.version;

		this.suServer = E('div', {});
		this.suInstall = E('div', {});
		var kv = function(k, v) { return E('tr', { 'class': 'tr' }, [E('td', { 'class': 'td su-k' }, k), E('td', { 'class': 'td' }, v)]); };

		var root = E('div', { 'class': 'su-root' }, [
			E('h2', {}, _('System Upgrade')),
			E('p', { 'class': 'su-intro' }, _('Online firmware upgrade from the Kwrt build server. Download and check first; nothing is written until you press Install and confirm.')),
			Object.keys(this.suChanges).length ? E('p', { 'class': 'su-warn' }, _('There are unsaved changes on other pages: they are lost if you upgrade now.')) : '',
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('This router')),
				E('table', { 'class': 'table su-kv' }, [
					kv(_('Model'), board.model || info.board || '?'),
					kv(_('Firmware'), [E('b', {}, '%s %s'.format(info.distribution || 'Kwrt', info.release || '')), ' · ', _('build %s').format(vText(info.current)), ' ', E('code', {}, info.current || '?')]),
					kv(_('Target'), E('code', {}, (info.target || '?') + ' / ' + (info.board || '?'))),
					kv(_('Free for download'), _('%s RAM+swap, %s in /tmp').format(mib((info.mem_kb || 0) * 1024), mib((info.tmp_kb || 0) * 1024)))
				])
			]),
			E('div', { 'class': 'cbi-section' }, [E('h3', {}, _('Builds on the server')), this.suServer]),
			E('div', { 'class': 'cbi-section' }, [E('h3', {}, _('Install')), this.suInstall])
		]);

		this.suRenderInstall();
		this.suCheck();
		poll.add(function() { if (self.suBusy()) return self.suPoll(); }, 2);
		return root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
