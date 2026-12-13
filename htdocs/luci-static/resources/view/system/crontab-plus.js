'use strict';
'require view';
'require fs';
'require ui';
'require rpc';
'require uci';
'require dom';

// crontab-plus: System → Scheduled Tasks as a readable table (plain-English schedule, next run, on/off, add/edit form)
// plus the stock text editor in a second tab. Writes /etc/crontabs/root and reloads cron like the stock page.

var isReadonlyView = !L.hasViewPermission() || null;
var callSystemInfo = rpc.declare({ object: 'system', method: 'info' });
var CP_CSS = ".cp-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.cp-pane { padding: 12px 16px; }\n.cp-bar { display: flex; justify-content: flex-end; margin-bottom: 8px; }\n.cp-table code, .cp-extra code, .cp-preview code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); font-size: .88em; padding: 1px 5px; border-radius: 4px; }\n.cp-table .cp-on { width: 3em; text-align: center; }\n.cp-table td.cp-task { max-width: 32em; }\n.cp-cmd { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }\n.cp-tag { font-weight: 600; margin-bottom: 2px; }\n.cp-sub { color: var(--text-3, #888); font-size: .82em; margin-top: 3px; }\n.cp-sub a { font-size: inherit; }\n.cp-bad { color: var(--err, #e5534b); font-size: .85em; margin-top: 3px; }\n.cp-table tr.cp-off td:not(.cp-on):not(.cbi-section-actions) { opacity: .55; }\n.cp-extra { margin-top: 10px; }\n.cp-extra code { margin-right: 6px; }\n.cp-dirty { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 10%, transparent); }\n.cp-root textarea.cp-area { width: 100% !important; max-width: none !important; box-sizing: border-box; min-height: 50vh; font-family: var(--v-mono, monospace); font-size: 12.5px; }\n.cp-form .cp-mono { font-family: var(--v-mono, monospace); }\n.cp-days { display: flex; flex-wrap: wrap; gap: 4px 14px; padding-top: 6px; }\n.cp-day { white-space: nowrap; cursor: pointer; }\n.cp-preview { margin: 12px 0 4px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line, rgba(127,127,127,.3)); font-size: .9em; }";
var CRONTAB = '/etc/crontabs/root';

var DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var FIELDS = [
	{ min: 0, max: 59, name: 'minute' },
	{ min: 0, max: 23, name: 'hour' },
	{ min: 1, max: 31, name: 'day of month' },
	{ min: 1, max: 12, name: 'month', names: ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'], base: 1 },
	{ min: 0, max: 7, name: 'day of week', names: ['sun','mon','tue','wed','thu','fri','sat'], base: 0 }
];
var MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
// lines other tools rewrite: changing them here is undone the next time that tool saves
var MANAGED = [
	{ re: /# autoreboot(-wd)?$/, name: 'System Control → Reboot Schedule', path: 'admin/system/syscontrol/autoreboot' },
	{ re: /ram_release/, name: 'System Control → Release RAM', path: 'admin/system/syscontrol/release-ram' }
];

function pad(n) { return (n < 10 ? '0' : '') + n; }
function isNum(s) { return /^\d+$/.test(s); }
function stepOf(s) { var r = /^\*\/(\d+)$/.exec(s); return r ? +r[1] : 0; }

function cpField(tok, i) {
	var f = FIELDS[i], bits = [];
	for (var k = 0; k <= f.max; k++) bits.push(false);
	var num = function(s) {
		if (isNum(s)) return +s;
		var ix = f.names ? f.names.indexOf(s.slice(0, 3)) : -1;
		if (ix < 0 || s.length > 3 && f.names[ix] != s.slice(0, 3)) throw _('"%s" is not a valid %s').format(s, f.name);
		return ix + f.base;
	};
	tok.toLowerCase().split(',').forEach(function(p) {
		var m = /^(\*|([a-z0-9]+)(?:-([a-z0-9]+))?)(?:\/(\d+))?$/.exec(p);
		if (!m) throw _('"%s" is not a valid %s').format(p, f.name);
		var a, b, st = m[4] != null ? +m[4] : 1;
		if (m[1] == '*') { a = f.min; b = f.max; }
		else { a = num(m[2]); b = m[3] != null ? num(m[3]) : (m[4] != null ? f.max : a); }
		if (st < 1) throw _('step 0 in "%s"').format(p);
		if (a < f.min || b > f.max || b < a) throw _('"%s" is outside %s %d–%d').format(p, f.name, f.min, f.max);
		for (var v = a; v <= b; v += st) bits[v] = true;
	});
	if (i == 4 && bits[7]) bits[0] = true;
	return bits;
}

function allSet(bits, a, b) { for (var i = a; i <= b; i++) if (!bits[i]) return false; return true; }

// split "cmd args # tag" at the first # that starts a shell comment (outside quotes, after a space)
function splitTag(cmd) {
	var q = null;
	for (var i = 0; i < cmd.length; i++) {
		var c = cmd[i];
		if (q) { if (c == q) q = null; continue; }
		if (c == '"' || c == "'") q = c;
		else if (c == '\\') i++;
		else if (c == '#' && i > 0 && /\s/.test(cmd[i - 1])) return [cmd.slice(0, i).trim(), cmd.slice(i + 1).trim()];
	}
	return [cmd.trim(), ''];
}

function cpParseJob(s) {
	var m, tok, macro = null, cmd;
	if (s[0] == '@') {
		m = /^(@\w+)\s+(\S.*)$/.exec(s);
		if (!m) return null;
		macro = m[1].toLowerCase();
		if (macro != '@reboot' && !MACROS[macro]) return null;
		tok = macro == '@reboot' ? null : MACROS[macro].split(' ');
		cmd = m[2];
	}
	else {
		m = /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S.*)$/.exec(s);
		if (!m || !/^[\d*]/.test(m[1])) return null;
		tok = [m[1], m[2], m[3], m[4], m[5]];
		cmd = m[6];
	}
	var job = { kind: 'job', macro: macro, tok: tok, err: null };
	var st = splitTag(cmd);
	job.cmd = st[0];
	job.tag = st[1];
	if (tok) {
		try {
			var b = tok.map(cpField);
			job.bits = { m: b[0], h: b[1], dom: b[2], mon: b[3], dow: b[4], domAll: allSet(b[2], 1, 31), dowAll: allSet(b[4], 0, 6) };
		}
		catch (e) { job.err = String(e); }
	}
	return job;
}

function cpParseLine(raw) {
	var s = raw.trim(), job;
	if (s == '') return { kind: 'blank', raw: raw };
	if (s[0] == '#') {
		job = cpParseJob(s.replace(/^#+\s*/, ''));
		if (job && !job.err) { job.raw = raw; job.enabled = false; return job; }
		return { kind: 'comment', raw: raw };
	}
	if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(s)) return { kind: 'env', raw: raw };
	job = cpParseJob(s);
	if (!job) return { kind: 'bad', raw: raw };
	job.raw = raw;
	job.enabled = true;
	return job;
}

function cpSchedule(job) { return job.macro || job.tok.join(' '); }
function cpSerialize(job) {
	return (job.enabled ? '' : '# ') + cpSchedule(job) + ' ' + job.cmd + (job.tag ? ' # ' + job.tag : '');
}
function cpManaged(job) {
	for (var i = 0; i < MANAGED.length; i++) if (MANAGED[i].re.test(job.raw.trim())) return MANAGED[i];
	return null;
}

function cpNames(tok, kind) {
	var one = function(v) {
		v = v.toLowerCase();
		var n = isNum(v) ? +v : FIELDS[kind].names.indexOf(v.slice(0, 3)) + FIELDS[kind].base;
		if (kind == 4) return DOW[n % 7].slice(0, 3);
		return MON[n - 1];
	};
	return tok.split(',').map(function(p) {
		var st = stepOf(p);
		if (st) return _('every %d').format(st);
		var r = p.split('-');
		return r.length == 2 ? one(r[0]) + '–' + one(r[1]) : one(p);
	}).join(', ');
}

function cpDescribe(job) {
	if (job.macro == '@reboot') return _('At every boot');
	var t = job.tok, m = t[0], h = t[1], dom = t[2], mon = t[3], dow = t[4], time, days = '', s;
	if (isNum(m) && isNum(h)) time = _('at %s').format(pad(+h) + ':' + pad(+m));
	else if (isNum(m) && /^[\d,]+$/.test(h)) time = _('at %s').format(h.split(',').map(function(x) { return pad(+x) + ':' + pad(+m); }).join(', '));
	else if (m == '*' && h == '*') time = _('every minute');
	else if (stepOf(m) && h == '*') time = _('every %d minutes').format(stepOf(m));
	else if (isNum(m) && h == '*') time = _('every hour at :%s').format(pad(+m));
	else if (isNum(m) && stepOf(h)) time = _('every %d hours at :%s').format(stepOf(h), pad(+m));
	else time = _('minute %s, hour %s').format(m, h);
	var at = /^at /.test(time);
	if (dom == '*' && mon == '*' && dow == '*')
		s = at ? _('Every day') + ' ' + time : time;
	else if (dom == '*' && mon == '*') {
		days = isNum(dow) ? DOW[+dow % 7] : cpNames(dow, 4);
		s = at ? _('Every %s').format(days) + ' ' + time : time + ' ' + _('on %s').format(days);
	}
	else if (dow == '*' && mon == '*')
		s = (at ? _('Every month on day %s').format(dom) + ' ' + time : time + ' ' + _('on day %s of the month').format(dom));
	else if (isNum(dom) && isNum(mon) && dow == '*')
		s = _('Every year on %d %s').format(+dom, MON[+mon - 1]) + ' ' + time;
	else {
		var parts = [];
		if (dom != '*') parts.push(_('day %s').format(dom));
		if (dow != '*') parts.push((dom != '*' ? _('or ') : '') + cpNames(dow, 4));
		if (mon != '*') parts.push(_('in %s').format(cpNames(mon, 3)));
		s = time + ', ' + parts.join(' ');
	}
	return s.charAt(0).toUpperCase() + s.slice(1);
}

// next start in router local time; now = router local seconds (UTC fields carry local time)
function cpNext(b, now) {
	var d = new Date((Math.floor(now / 60) + 1) * 60000), lim = now * 1000 + 400 * 86400000;
	while (d.getTime() < lim) {
		if (!b.mon[d.getUTCMonth() + 1]) { d.setUTCMonth(d.getUTCMonth() + 1, 1); d.setUTCHours(0, 0, 0, 0); continue; }
		var dm = b.dom[d.getUTCDate()], dw = b.dow[d.getUTCDay()];
		if (!((b.domAll || b.dowAll) ? (dm && dw) : (dm || dw))) { d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(0, 0, 0, 0); continue; }
		if (!b.h[d.getUTCHours()]) { d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0); continue; }
		if (!b.m[d.getUTCMinutes()]) { d.setUTCMinutes(d.getUTCMinutes() + 1, 0, 0); continue; }
		return d.getTime() / 1000;
	}
	return null;
}

function cpWhen(ts) {
	var d = new Date(ts * 1000);
	return DOW[d.getUTCDay()].slice(0, 3) + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ', ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
function cpIn(sec) {
	var mi = Math.round(sec / 60);
	if (mi < 1) return _('in less than a minute');
	if (mi < 60) return _('in %d min').format(mi);
	if (mi < 48 * 60) return _('in %d h %d min').format(Math.floor(mi / 60), mi % 60);
	return _('in %d days').format(Math.round(mi / 1440));
}

// schedule form: guess a simple kind from the five fields, else "custom"
function cpKind(job) {
	if (!job) return { kind: 'daily', m: 0, h: 3 };
	if (job.macro == '@reboot') return { kind: 'boot' };
	var t = job.tok, rest = t[2] == '*' && t[3] == '*';
	if (stepOf(t[0]) && t[1] == '*' && rest && t[4] == '*') return { kind: 'minutes', n: stepOf(t[0]) };
	if (isNum(t[0]) && t[1] == '*' && rest && t[4] == '*') return { kind: 'hourly', m: +t[0] };
	if (isNum(t[0]) && isNum(t[1]) && rest && t[4] == '*') return { kind: 'daily', m: +t[0], h: +t[1] };
	if (isNum(t[0]) && isNum(t[1]) && rest && /^[0-7](,[0-7])*$/.test(t[4])) return { kind: 'weekly', m: +t[0], h: +t[1], days: t[4].split(',').map(function(x) { return +x % 7; }) };
	if (isNum(t[0]) && isNum(t[1]) && isNum(t[2]) && t[3] == '*' && t[4] == '*') return { kind: 'monthly', m: +t[0], h: +t[1], dom: +t[2] };
	return { kind: 'custom' };
}

return view.extend({
	load: function() {
		return Promise.all([
			L.resolveDefault(fs.read(CRONTAB), ''),
			L.resolveDefault(callSystemInfo(), {}),
			L.resolveDefault(uci.load('system'), null)
		]);
	},

	cpNow: function() { return Date.now() / 1000 + this.cpOffset; },

	cpSetText: function(text) {
		this.cpLines = (text || '').replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n').map(cpParseLine);
		if (this.cpLines.length == 1 && this.cpLines[0].kind == 'blank') this.cpLines = [];
	},
	cpText: function() {
		var t = this.cpLines.map(function(l) { return l.raw; }).join('\n').trim();
		return t ? t + '\n' : '';
	},
	cpDirty: function() {
		var t = this.cpTab == 1 ? this.cpArea.value.trim().replace(/\r\n/g, '\n') : this.cpText().trim();
		this.cpDirtyBar.style.display = (t != this.cpSaved.trim()) ? '' : 'none';
	},
	cpChanged: function() { this.cpRenderTable(); this.cpDirty(); },

	cpRenderTable: function() {
		var self = this, now = this.cpNow(), jobs = [], other = { env: [], comment: 0, bad: [] };
		this.cpLines.forEach(function(l, i) {
			if (l.kind == 'job') jobs.push(i);
			else if (l.kind == 'env') other.env.push(l.raw.trim());
			else if (l.kind == 'comment') other.comment++;
			else if (l.kind == 'bad') other.bad.push(l.raw.trim());
		});
		var rows = [E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th cp-on' }, _('On')),
			E('th', { 'class': 'th' }, _('When')),
			E('th', { 'class': 'th' }, _('Task')),
			E('th', { 'class': 'th' }, _('Next run')),
			E('th', { 'class': 'th cbi-section-actions' }, '')
		])];
		jobs.forEach(function(i) {
			var j = self.cpLines[i], mg = cpManaged(j), next = null, notes = [];
			if (j.err) notes.push(E('div', { 'class': 'cp-bad' }, _('Invalid schedule: %s. crond skips this line.').format(j.err)));
			else if (j.bits) next = cpNext(j.bits, now);
			if (/^TZ=/.test(j.cmd)) notes.push(E('div', { 'class': 'cp-sub' }, _('TZ= only sets the time zone the command sees; crond still runs it by router time.')));
			if (mg) notes.push(E('div', { 'class': 'cp-sub' }, [_('Managed by'), ' ', E('a', { 'href': L.url(mg.path) }, mg.name), _(': changes made here are replaced when that page saves.')]));
			var nextCell = !j.enabled ? E('span', { 'class': 'cp-sub' }, _('off')) :
				j.macro == '@reboot' ? _('next boot') :
				j.err ? '—' :
				next == null ? E('span', { 'class': 'cp-bad' }, _('never (date does not exist)')) :
				[E('div', {}, cpWhen(next)), E('div', { 'class': 'cp-sub' }, cpIn(next - now))];
			var ro = isReadonlyView || (mg ? true : null);
			rows.push(E('tr', { 'class': 'tr' + (j.enabled ? '' : ' cp-off') }, [
				E('td', { 'class': 'td cp-on', 'data-title': _('On') }, E('input', {
					'type': 'checkbox', 'checked': j.enabled ? '' : null, 'disabled': ro,
					'title': j.enabled ? _('Turn off (comment the line out)') : _('Turn on'),
					'change': function(ev) {
						j.raw = ev.target.checked ? j.raw.replace(/^\s*#+\s*/, '') : '# ' + j.raw.trim();
						j.enabled = ev.target.checked;
						self.cpChanged();
					}
				})),
				E('td', { 'class': 'td', 'data-title': _('When') }, [
					E('div', {}, j.err ? '—' : cpDescribe(j)),
					E('div', { 'class': 'cp-sub' }, E('code', {}, cpSchedule(j)))
				]),
				E('td', { 'class': 'td cp-task', 'data-title': _('Task') }, [
					j.tag ? E('div', { 'class': 'cp-tag' }, j.tag) : '',
					E('code', { 'class': 'cp-cmd', 'title': j.cmd }, j.cmd)
				].concat(notes)),
				E('td', { 'class': 'td', 'data-title': _('Next run') }, nextCell),
				E('td', { 'class': 'td cbi-section-actions' }, E('div', {}, [
					E('button', { 'class': 'btn cbi-button-edit', 'disabled': ro, 'click': function() { self.cpEdit(i); } }, _('Edit')),
					E('button', { 'class': 'btn cbi-button-remove', 'disabled': ro, 'click': function() { self.cpLines.splice(i, 1); self.cpChanged(); } }, _('Delete'))
				]))
			]));
		});
		if (!jobs.length)
			rows.push(E('tr', { 'class': 'tr placeholder' }, E('td', { 'class': 'td', 'colspan': 5 }, E('em', {}, _('No scheduled tasks.')))));
		var extra = [];
		if (other.bad.length)
			extra.push(E('div', { 'class': 'cp-bad cp-extra' }, [_('Lines crond cannot read (fix them in “Edit as text”):')].concat(other.bad.map(function(b) { return E('div', {}, E('code', {}, b)); }))));
		if (other.env.length)
			extra.push(E('div', { 'class': 'cp-sub cp-extra' }, [_('Variables for all tasks:'), ' '].concat(other.env.map(function(v) { return E('code', {}, v); }))));
		if (other.comment)
			extra.push(E('div', { 'class': 'cp-sub cp-extra' }, _('%d comment line(s) are kept as they are.').format(other.comment)));
		dom.content(this.cpTable, [E('table', { 'class': 'table cp-table' }, rows)].concat(extra));
	},

	cpEdit: function(idx) {
		var self = this, job = idx != null ? this.cpLines[idx] : null, k = cpKind(job);
		var inp = function(type, val, attrs) { return E('input', Object.assign({ 'class': 'cbi-input-text', 'type': type, 'value': val }, attrs || {})); };
		var name = inp('text', job ? job.tag : '', { 'placeholder': _('optional, shown above the command') });
		var cmd = inp('text', job ? job.cmd : '', { 'placeholder': '/usr/bin/script.sh', 'class': 'cbi-input-text cp-mono' });
		var on = E('input', { 'type': 'checkbox', 'checked': (!job || job.enabled) ? '' : null });
		var kind = E('select', { 'class': 'cbi-input-select' }, [
			['minutes', _('Every few minutes')], ['hourly', _('Every hour')], ['daily', _('Every day')],
			['weekly', _('Some days of the week')], ['monthly', _('Every month')], ['boot', _('At boot')], ['custom', _('Custom (cron fields)')]
		].map(function(o) { return E('option', { 'value': o[0], 'selected': o[0] == k.kind ? '' : null }, o[1]); }));
		var every = E('select', { 'class': 'cbi-input-select' }, [1, 2, 3, 5, 10, 15, 20, 30].map(function(n) {
			return E('option', { 'value': n, 'selected': n == (k.n || 5) ? '' : null }, _('every %d min').format(n));
		}));
		var minute = inp('number', k.m != null ? k.m : 0, { 'min': 0, 'max': 59 });
		var time = inp('time', pad(k.h != null ? k.h : 3) + ':' + pad(k.m != null ? k.m : 0));
		var dom1 = inp('number', k.dom || 1, { 'min': 1, 'max': 31 });
		var dayBoxes = [1, 2, 3, 4, 5, 6, 0].map(function(d) {
			var c = E('input', { 'type': 'checkbox', 'value': d, 'checked': (k.days || [1]).indexOf(d) >= 0 ? '' : null });
			return E('label', { 'class': 'cp-day' }, [c, ' ', DOW[d].slice(0, 3)]);
		});
		var custom = inp('text', job && !job.macro ? job.tok.join(' ') : (job ? job.macro : '0 3 * * *'), { 'class': 'cbi-input-text cp-mono', 'placeholder': 'min hour day month weekday' });
		var row = function(label, field, cls) { return E('div', { 'class': 'cbi-value ' + (cls || '') }, [E('label', { 'class': 'cbi-value-title' }, label), E('div', { 'class': 'cbi-value-field' }, field)]); };
		var rEvery = row(_('Interval'), every), rMinute = row(_('At minute'), minute), rTime = row(_('Time'), time),
			rDays = row(_('Days'), E('div', { 'class': 'cp-days' }, dayBoxes)), rDom = row(_('Day of month'), dom1),
			rCustom = row(_('Cron fields'), [custom, E('div', { 'class': 'cbi-value-description' }, _('min hour day month weekday, e.g. 30 2 * * 1-5'))]);
		var preview = E('div', { 'class': 'cp-preview' });
		var compute = function() {
			var hm = (time.value || '03:00').split(':'), h = +hm[0], m = +hm[1], v;
			switch (kind.value) {
			case 'minutes': v = '*/' + every.value + ' * * * *'; break;
			case 'hourly': v = (+minute.value || 0) + ' * * * *'; break;
			case 'daily': v = m + ' ' + h + ' * * *'; break;
			case 'weekly':
				var ds = dayBoxes.map(function(l) { return l.firstChild; }).filter(function(c) { return c.checked; }).map(function(c) { return c.value; });
				if (!ds.length) return { err: _('Pick at least one day.') };
				v = m + ' ' + h + ' * * ' + ds.sort().join(','); break;
			case 'monthly': v = m + ' ' + h + ' ' + (+dom1.value || 1) + ' * *'; break;
			case 'boot': v = '@reboot'; break;
			default: v = custom.value.trim().replace(/\s+/g, ' ');
			}
			var c = cmd.value.trim();
			if (!c) return { err: _('Enter the command to run.') };
			if (/[\r\n]/.test(c)) return { err: _('The command must be one line.') };
			var j = cpParseJob(v + ' ' + c);
			if (!j) return { err: _('Not a valid schedule: %s').format(v) };
			if (j.err) return { err: j.err };
			j.cmd = c;
			j.tag = name.value.trim().replace(/[\r\n]/g, ' ');
			j.enabled = on.checked;
			return { job: j };
		};
		var save = E('button', { 'class': 'btn cbi-button-positive', 'click': function() {
			var r = compute();
			if (!r.job) return;
			r.job.raw = cpSerialize(r.job);
			if (idx != null) self.cpLines[idx] = r.job; else self.cpLines.push(r.job);
			ui.hideModal();
			self.cpChanged();
		} }, idx != null ? _('Apply') : _('Add'));
		var update = function() {
			var kv = kind.value;
			rEvery.style.display = kv == 'minutes' ? '' : 'none';
			rMinute.style.display = kv == 'hourly' ? '' : 'none';
			rTime.style.display = /^(daily|weekly|monthly)$/.test(kv) ? '' : 'none';
			rDays.style.display = kv == 'weekly' ? '' : 'none';
			rDom.style.display = kv == 'monthly' ? '' : 'none';
			rCustom.style.display = kv == 'custom' ? '' : 'none';
			var r = compute();
			save.disabled = !r.job;
			if (!r.job) { dom.content(preview, E('span', { 'class': 'cp-bad' }, r.err)); return; }
			var nx = r.job.bits ? cpNext(r.job.bits, self.cpNow()) : null;
			dom.content(preview, [E('b', {}, cpDescribe(r.job)), r.job.bits ? ' · ' + (nx ? _('next: %s (%s)').format(cpWhen(nx), cpIn(nx - self.cpNow())) : _('this date never comes')) : '',
				E('div', { 'class': 'cp-sub' }, E('code', {}, cpSerialize(r.job)))]);
		};
		var body = E('div', { 'class': 'cp-form' }, [
			row(_('Name'), name), row(_('Command'), cmd), row(_('Schedule'), kind),
			rEvery, rMinute, rTime, rDays, rDom, rCustom,
			row(_('Enabled'), on), preview
		]);
		body.addEventListener('input', update);
		body.addEventListener('change', update);
		update();
		ui.showModal(idx != null ? _('Edit task') : _('Add task'), [
			body,
			E('div', { 'class': 'right' }, [E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ', save])
		]);
	},

	cpShow: function(n) {
		if (n == this.cpTab) return;
		if (n == 1) this.cpArea.value = this.cpText();
		else { this.cpSetText(this.cpArea.value); this.cpRenderTable(); }
		this.cpTab = n;
		this.cpPanes.forEach(function(p, i) { p.style.display = i == n ? '' : 'none'; });
		this.cpTabItems.forEach(function(li, i) { li.className = i == n ? 'cbi-tab' : 'cbi-tab-disabled'; });
		this.cpDirty();
	},

	render: function(data) {
		var self = this, info = data[1] || {};
		this.cpOffset = info.localtime ? info.localtime - Date.now() / 1000 : -new Date().getTimezoneOffset() * 60;
		this.cpSaved = (data[0] || '').replace(/\r\n/g, '\n');
		this.cpSetText(this.cpSaved);
		this.cpTab = 0;
		if (!document.getElementById('crontab-plus-style')) document.head.appendChild(E('style', { 'id': 'crontab-plus-style' }, CP_CSS));
		var zone = uci.get('system', '@system[0]', 'zonename') || uci.get('system', '@system[0]', 'timezone') || 'UTC';
		var clock = E('b', {});
		var tick = function() { var n = self.cpNow(); clock.textContent = cpWhen(n); };
		tick();
		this.cpTable = E('div', {});
		this.cpArea = E('textarea', { 'class': 'cp-area', 'rows': 20, 'spellcheck': 'false', 'disabled': isReadonlyView, 'input': function() { self.cpDirty(); } });
		this.cpDirtyBar = E('div', { 'class': 'cp-dirty', 'style': 'display:none' }, _('Unsaved changes: press Save to write them to the router, or Reset to discard them.'));
		this.cpPanes = [
			E('div', { 'class': 'cbi-section cp-pane' }, [
				E('div', { 'class': 'cp-bar' }, E('button', { 'class': 'btn cbi-button-add', 'disabled': isReadonlyView, 'click': function() { self.cpEdit(null); } }, _('Add task'))),
				this.cpTable
			]),
			E('div', { 'class': 'cbi-section cp-pane', 'style': 'display:none' }, [
				E('p', { 'class': 'cp-sub' }, _('One task per line: minute hour day-of-month month day-of-week command. A line starting with # is off.')),
				this.cpArea
			])
		];
		this.cpTabItems = [_('Tasks'), _('Edit as text')].map(function(t, i) {
			return E('li', { 'class': i ? 'cbi-tab-disabled' : 'cbi-tab' }, E('a', { 'href': '#', 'click': function(ev) { ev.preventDefault(); self.cpShow(i); } }, t));
		});
		this.cpRenderTable();
		window.setInterval(function() { tick(); if (self.cpTab == 0 && !document.body.classList.contains('modal-overlay-active')) self.cpRenderTable(); }, 30000);
		return E('div', { 'class': 'cp-root' }, [
			E('h2', {}, _('Scheduled Tasks')),
			E('p', { 'class': 'cp-intro' }, [_('Commands the router runs on a schedule (crond, %s). Router time now:').format(CRONTAB), ' ', clock, ' (' + zone + ').']),
			this.cpDirtyBar,
			E('ul', { 'class': 'cbi-tabmenu' }, this.cpTabItems)
		].concat(this.cpPanes));
	},

	handleSave: function(ev) {
		var self = this;
		if (this.cpTab == 1) this.cpSetText(this.cpArea.value);
		var value = this.cpText();
		return fs.write(CRONTAB, value).then(function() {
			self.cpSaved = value;
			self.cpArea.value = value;
			self.cpChanged();
			ui.addNotification(null, E('p', _('Contents have been saved.')), 'info');
			return fs.exec('/etc/init.d/cron', ['reload']);
		}).catch(function(e) {
			ui.addNotification(null, E('p', _('Unable to save contents: %s').format(e.message)));
		});
	},

	handleReset: function(ev) {
		this.cpSetText(this.cpSaved);
		this.cpArea.value = this.cpSaved;
		this.cpChanged();
	},

	handleSaveApply: null
});
