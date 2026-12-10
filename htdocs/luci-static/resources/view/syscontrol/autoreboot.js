'use strict';
'require form';
'require view';
'require fs';
'require uci';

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
			uci.load('autoreboot')
		]);
	},

	render: function(data) {
		var st = data[0], log = data[1], m, s, o;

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
			var state;
			if (st.wd_enabled !== '1' || st.wd_cron === '0')
				state = '<span style="color:gray;font-weight:bold">' + _('Inactive') + '</span>';
			else if (st.wd_hold === '1')
				state = '<span style="color:#a35a00;font-weight:bold">' + _('Paused until next reboot') + '</span>';
			else
				state = '<span style="color:green;font-weight:bold">' + _('Active') + '</span>';
			var parts = (st.wd_state || '').split(' ');
			var tx = st.wd_tx ? '%s: %s ms'.format(_('Transmit time'), st.wd_tx) : _('interface not found');
			var stuck = (parts.length > 1 && +parts[1] > 0) ? ' &middot; <b style="color:#b3261e">' + _('unchanged for %d checks').format(+parts[1]) + '</b>' : '';
			return state + '<br /><small>' + (st.wd_iface || '') + ' &mdash; ' + tx + stuck + '</small>';
		};

		o = s.option(form.Flag, 'enabled', _('Enable'), _('Reboot automatically when the 5GHz radio stops transmitting'));
		o.rmempty = false;

		o = s.option(form.Value, 'iface', _('Interface'), _('WiFi interface to watch'));
		o.placeholder = 'phy0-ap0';
		o.rmempty = false;

		o = s.option(form.Value, 'minutes', _('Stuck for (minutes)'), _('Reboot after the transmit time has not changed for this long (checked every 5 minutes, minimum 10).'));
		o.datatype = 'range(10,240)';
		o.placeholder = '15';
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
			return node;
		});
	}
});
