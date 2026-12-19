'use strict';
'require form';
'require view';
'require fs';
'require uci';
'require ui';
'require network';

var DAYS = { '0': 'Sun', '1': 'Mon', '2': 'Tue', '3': 'Wed', '4': 'Thu', '5': 'Fri', '6': 'Sat' };

function parseStatus(text) {
	var res = {};
	(text || '').split('\n').forEach(function(line) {
		var i = line.indexOf('=');
		if (i > 0)
			res[line.substring(0, i)] = line.substring(i + 1);
	});
	return res;
}

function describeCron(cron) {
	if (!cron)
		return null;
	var f = cron.split(/\s+/);
	if (f.length < 5)
		return cron;
	var hh = ('0' + f[1]).slice(-2), mm = ('0' + f[0]).slice(-2);
	var days = (f[4] === '*') ? _('every day') : f[4].split(',').map(function(d) { return _(DAYS[d] || d); }).join(', ');
	return '%s:%s, %s'.format(hh, mm, days);
}

function fmtUptime(sec) {
	sec = +sec || 0;
	var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
	return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
}

return view.extend({
	load: function() {
		return Promise.all([
			fs.exec('/usr/bin/autoreboot.sh', [ 'status' ]).then(function(r) { return parseStatus(r.stdout); }).catch(function() { return {}; }),
			fs.read('/etc/autoreboot.log').catch(function() { return ''; }),
			uci.load('autoreboot'),
			fs.read('/etc/autoreboot.wd_reboots').catch(function() { return ''; }),
			L.resolveDefault(network.getWifiNetworks(), []),
			L.resolveDefault(fs.list('/root/wd-capture'), [])
		]);
	},

	/* Pause / Resume: write ACL (autoreboot.sh hold|resume) */
	wdAction: function(cmd) {
		return fs.exec('/usr/bin/autoreboot.sh', [ cmd ]).then(function(r) {
			if (r.code !== 0) throw new Error(r.stderr || ('exit ' + r.code));
			location.reload();
		}).catch(function(e) {
			ui.addNotification(null, E('p', _('Could not change the watchdog (needs write access): %s').format(e.message)), 'warning');
		});
	},

	showCapture: function(name) {
		return fs.read('/root/wd-capture/' + name).then(function(txt) {
			ui.showModal(_('Watchdog capture %s').format(name), [
				E('p', { 'class': 'cbi-section-descr' }, _('Saved just before the watchdog rebooted the router: last client list while the radio worked, firmware stats, kernel and system log.')),
				E('pre', { 'style': 'max-height:60vh;overflow:auto;white-space:pre-wrap;font-size:12px' }, txt),
				E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Close')))
			]);
		}).catch(function(e) { ui.addNotification(null, E('p', e.message), 'warning'); });
	},

	render: function(data) {
		var st = data[0], log = data[1], m, s, o, self = this;
		var wdHist = (data[3] || '').split(/\s+/).map(Number).filter(function(t) { return t > 0; });
		var wifis = data[4] || [], caps = (data[5] || []).filter(function(f) { return f.type == 'file' && /\.txt$/.test(f.name); })
			.sort(function(a, b) { return a.name < b.name ? 1 : -1; });

		m = new form.Map('autoreboot', _('Reboot Schedule'),
			_('Automatically reboot the router at a fixed time. Useful when the WiFi firmware (ath11k) stops transmitting after several weeks of uptime.'));

		s = m.section(form.NamedSection, 'schedule', 'schedule', _('Schedule Settings'));
		s.anonymous = true;
		s.addremove = false;

		o = s.option(form.DummyValue, '_status', _('Current status'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			var desc = describeCron(st.cron);
			var state = desc
				? '<span style="color:green;font-weight:bold">' + _('Active') + '</span> &mdash; ' + _('next reboots at') + ' <b>' + desc + '</b>'
				: '<span style="color:gray;font-weight:bold">' + _('Inactive') + '</span>';
			return state + '<br /><small>' + _('Router time') + ': ' + (st.now || '?') + ' &middot; ' + _('Uptime') + ': ' + fmtUptime(st.uptime) + '</small>';
		};

		o = s.option(form.Flag, 'enabled', _('Enable'), _('Enable the scheduled reboot'));
		o.rmempty = false;

		o = s.option(form.Value, 'time', _('Time'), _('24-hour format, e.g. 04:00. Avoid 03:00 on RAM release days.'));
		o.placeholder = '04:00';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(value))
				return _('Invalid time format. Please use HH:MM (24-hour format).');
			return true;
		};

		o = s.option(form.MultiValue, 'days', _('Days'), _('Leave empty to reboot every day'));
		o.value('mon', _('Monday'));
		o.value('tue', _('Tuesday'));
		o.value('wed', _('Wednesday'));
		o.value('thu', _('Thursday'));
		o.value('fri', _('Friday'));
		o.value('sat', _('Saturday'));
		o.value('sun', _('Sunday'));

		o = s.option(form.Value, 'min_uptime', _('Minimum uptime (minutes)'),
			_('Skip the reboot if the router has been up for less than this. Prevents reboot loops when the clock is wrong right after boot.'));
		o.datatype = 'uinteger';
		o.placeholder = '60';
		o.rmempty = false;

		s = m.section(form.NamedSection, 'watchdog', 'watchdog', _('5GHz Watchdog'),
			_('Every 5 minutes, check that the radio is actually transmitting (beacons). If its transmit time does not move for the configured time, reboot the router. Uses the minimum uptime above.'));
		s.anonymous = true;
		s.addremove = false;

		o = s.option(form.DummyValue, '_wdstatus', _('Current status'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			var on = st.wd_enabled === '1' && st.wd_cron !== '0', hold = st.wd_hold === '1';
			var parts = (st.wd_state || '').split(' '), stuck = parts.length > 1 ? +parts[1] || 0 : 0;
			var mins = +uci.get('autoreboot', 'watchdog', 'minutes') || 15, need = Math.max(2, Math.floor((mins + 4) / 5));
			var maxd = +uci.get('autoreboot', 'watchdog', 'max_per_day') || 3;
			var now = Date.now() / 1000, recent = wdHist.filter(function(t) { return now - t < 86400; }).length;
			var last = wdHist.length ? new Date(Math.max.apply(null, wdHist) * 1000).toLocaleString() : null;
			var state = !on ? E('span', { 'style': 'color:gray;font-weight:bold' }, _('Off'))
				: hold ? E('span', { 'style': 'color:#d29922;font-weight:bold' }, _('Paused until the next reboot'))
				: E('span', { 'style': 'color:#3fb950;font-weight:bold' }, _('Watching'));
			var radio = !st.wd_tx ? _('%s not found or switched off: nothing to watch.').format(st.wd_iface || '?')
				: stuck ? E('b', { 'style': 'color:#e5534b' }, _('%s has sent nothing for %d checks (reboot at %d).').format(st.wd_iface, stuck, need))
				: _('%s is transmitting normally (0 of %d checks stuck).').format(st.wd_iface, need);
			var btn = on ? (hold
				? E('button', { 'class': 'cbi-button cbi-button-apply', 'click': ui.createHandlerFn(self, 'wdAction', 'resume') }, _('Resume'))
				: E('button', { 'class': 'cbi-button cbi-button-neutral', 'click': ui.createHandlerFn(self, 'wdAction', 'hold'),
					'title': _('Stops automatic reboots until the router restarts, e.g. while you test something') }, _('Pause until next reboot'))) : '';
			return E('div', {}, [
				E('div', {}, [ state, ' ', btn ]),
				E('div', { 'style': 'margin-top:4px' }, radio),
				E('small', {}, _('Watchdog reboots in the last 24h: %d of %d allowed.').format(recent, maxd) + (last ? ' ' + _('Last: %s.').format(last) : ' ' + _('None so far.')))
			]);
		};

		o = s.option(form.Flag, 'enabled', _('Enable'), _('Reboot automatically when the 5GHz radio stops transmitting'));
		o.rmempty = false;

		o = s.option(form.ListValue, 'iface', _('Interface'), _('Wi-Fi network to watch. The 5 GHz one is the radio that hangs on this router.'));
		wifis.forEach(function(w) {
			var ifn = w.getIfname && w.getIfname();
			if (!ifn || w.getMode() != 'ap') return;
			var f = w.getFrequency && w.getFrequency(), band = f ? (f < 3 ? '2.4 GHz' : (f < 5.9 ? '5 GHz' : '6 GHz')) : '';
			o.value(ifn, '%s — %s%s'.format(ifn, w.getSSID() || '?', band ? ' (' + band + ')' : ''));
		});
		if (!o.keylist.length) o.value('phy0-ap0');
		var cur = uci.get('autoreboot', 'watchdog', 'iface');
		if (cur && o.keylist.indexOf(cur) < 0) o.value(cur, cur + ' (' + _('not found') + ')');
		o.rmempty = false;

		o = s.option(form.ListValue, 'minutes', _('Stuck for (minutes)'), _('Reboot after the radio has sent nothing (not even beacons) for this long. Checked every 5 minutes.'));
		[ '10', '15', '20', '30', '60' ].forEach(function(v) { o.value(v, _('%s min').format(v)); });
		var curm = uci.get('autoreboot', 'watchdog', 'minutes');
		if (curm && o.keylist.indexOf(curm) < 0) o.value(curm, _('%s min').format(curm));
		o.default = '15';
		o.rmempty = false;

		o = s.option(form.Value, 'max_per_day', _('Max watchdog reboots per 24h'), _('Protection against reboot loops if the radio dies again right after boot.'));
		o.datatype = 'range(1,24)';
		o.placeholder = '3';
		o.rmempty = false;

		return m.render().then(function(node) {
			var lines = (log || '').trim();
			node.appendChild(E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('History')),
				E('div', { 'class': 'cbi-section-descr' }, _('Scheduled and watchdog reboots, kept in /etc/autoreboot.log (survives reboots).')),
				E('pre', { 'style': 'max-height:300px;overflow:auto;white-space:pre-wrap' },
					lines ? lines.split('\n').reverse().join('\n') : _('No scheduled reboots yet.'))
			]));
			node.appendChild(E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('Watchdog captures')),
				E('div', { 'class': 'cbi-section-descr' }, _('Saved in /root/wd-capture before each watchdog reboot (last 10). Compare them to find a common client or event before the hang.')),
				caps.length ? E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:8px' }, caps.map(function(f) {
					return E('button', { 'class': 'cbi-button cbi-button-neutral', 'click': ui.createHandlerFn(self, 'showCapture', f.name) },
						f.name.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.txt$/, '$1-$2-$3 $4:$5'));
				})) : E('em', {}, _('No capture yet: the watchdog has not rebooted since captures were added (2026-12-14).'))
			]));
			return node;
		});
	}
});
