'use strict';
'require form';
'require fs';
'require uci';
'require view';
'require poll';

/* cpufreq-plus: replaces luci-app-cpufreq's view (classic: admin/system/cpufreq/classic).
 * Same uci options (cpufreq.cpufreq.governorN / minfreqN / maxfreqN / sdfactorN / upthresholdN, cpufreq.global.set). */

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

const CPUFREQ = '/sys/devices/system/cpu/cpufreq/';
const GOV = {
	schedutil:    [ _('Balanced'), _('follows the load (recommended)') ],
	ondemand:     [ _('On demand'), _('speeds up above a load threshold') ],
	conservative: [ _('Conservative'), _('like On demand, in small steps') ],
	performance:  [ _('Performance'), _('always max clock, more heat') ],
	powersave:    [ _('Power save'), _('always min clock') ],
	userspace:    [ _('Userspace'), _('set by another program') ]
};

const mhz = f => Math.round(+f / 1000) + ' MHz';

function readTemps() {
	return L.resolveDefault(fs.list('/sys/class/thermal'), []).then(list => Promise.all(
		list.filter(e => /^thermal_zone\d+$/.test(e.name)).map(e => Promise.all([
			L.resolveDefault(fs.trimmed('/sys/devices/virtual/thermal/' + e.name + '/type'), e.name),
			L.resolveDefault(fs.trimmed('/sys/devices/virtual/thermal/' + e.name + '/temp'), '')
		]).then(([ type, t ]) => ({ type, temp: t === '' ? null : +t / 1000 })))
	)).then(z => z.filter(x => x.temp != null));
}

return view.extend({
	load() {
		return Promise.all([
			uci.load('cpufreq'),
			L.resolveDefault(fs.exec_direct('/etc/init.d/cpufreq', [ 'get_policies' ], 'json'), {}),
			readTemps()
		]).then(([ , pol, temps ]) => {
			const ids = Object.keys(pol || {});
			return Promise.all(ids.map(p => Promise.all([
				L.resolveDefault(fs.trimmed(CPUFREQ + p + '/scaling_cur_freq'), ''),
				L.resolveDefault(fs.trimmed(CPUFREQ + p + '/scaling_governor'), ''),
				L.resolveDefault(fs.trimmed(CPUFREQ + p + '/stats/time_in_state'), '')
			]))).then(live => [ pol || {}, temps, Object.fromEntries(ids.map((p, i) => [ p, live[i] ])) ]);
		});
	},

	render([ pol, temps, live ]) {
		const ids = Object.keys(pol);
		let m, s, o;

		m = new form.Map('cpufreq', null, null);

		if (!ids.length) {
			this.handleSaveApply = this.handleSave = this.handleReset = null;
			return E('div', {}, [ E('h2', {}, _('CPU Setting')),
				E('div', { 'class': 'alert-message warning' }, _('Your device/kernel does not support CPU frequency scaling.')) ]);
		}

		s = m.section(form.NamedSection, 'global', 'settings');
		o = s.option(form.HiddenValue, 'set');
		o.load = () => 1; o.readonly = true; o.rmempty = false;

		s = m.section(form.NamedSection, 'cpufreq', 'settings');
		for (const p of ids) {
			const d = pol[p], i = d.index;
			if (ids.length > 1) s.tab(i, _('CPU %s').format(d.cpus));
			const opt = (cls, name, title, descr) => ids.length > 1 ? s.taboption(i, cls, name, title, descr) : s.option(cls, name, title, descr);

			o = opt(form.ListValue, 'governor' + i, _('Mode'), d.governors.slice().sort((a, b) => (a == 'schedutil' ? -1 : b == 'schedutil' ? 1 : 0)).map(g => GOV[g] ? GOV[g][0] + ' = ' + GOV[g][1] : g).join(' · '));
			for (const g of d.governors) o.value(g, (GOV[g] || [ g ])[0] + ' (' + g + ')');
			o.rmempty = false;

			o = opt(form.ListValue, 'minfreq' + i, _('Lowest clock'), _('Used when the router is idle.'));
			d.freqs.forEach(f => o.value(f, mhz(f)));
			o.rmempty = false;

			o = opt(form.ListValue, 'maxfreq' + i, _('Highest clock'), _('Upper limit under load. Lowering it reduces heat but also throughput (e.g. VPN, zapret, Passwall).'));
			d.freqs.forEach(f => o.value(f, mhz(f)));
			o.validate = function(section_id, value) {
				if (!section_id) return true;
				if (value == null || value === '') return _('Expecting: %s').format('non-empty value');
				const min = this.map.lookupOption('minfreq' + i, section_id)[0].formvalue(section_id);
				return +value < +min ? _('The highest clock cannot be lower than the lowest clock.') : true;
			};

			o = opt(form.Value, 'sdfactor' + i, _('Sampling down factor'), _('How long the CPU stays at high speed before slowing down again (multiples of the sampling period).'));
			o.datatype = 'range(1,100000)'; o.default = '10'; o.depends('governor' + i, 'ondemand'); o.rmempty = false;

			o = opt(form.Value, 'upthreshold' + i, _('Speed-up threshold (%)'), _('CPU load above which the clock is raised.'));
			o.datatype = 'range(1,99)'; o.default = '50'; o.depends('governor' + i, 'ondemand'); o.rmempty = false;
		}

		/* ---- status header ---- */
		const curEls = {}, govEls = {};
		const cards = [];
		for (const p of ids) {
			const d = pol[p], [ cur, gov ] = live[p];
			curEls[p] = E('b', {}, cur ? mhz(cur) : '?');
			govEls[p] = E('span', {}, '');
			const setGov = (g, c) => {
				const max = d.freqs[d.freqs.length - 1];
				govEls[p].textContent = _('%s mode · %d%% of max %s').format((GOV[g] || [ g ])[0], Math.round(+c / +max * 100), mhz(max));
			};
			setGov(gov, cur);
			curEls[p].setGov = setGov;
			cards.push(E('div', { 'class': 'cf-card' }, [ E('small', {}, ids.length > 1 ? _('Clock now · CPU %s').format(d.cpus) : _('Clock now · %d cores').format(d.cpus.split(' ').length)), curEls[p], govEls[p] ]));
		}
		const cpuT = temps.find(t => /cpu/i.test(t.type)) || temps[0];
		const tempB = E('b', {}, cpuT ? cpuT.temp.toFixed(0) + ' °C' : '–');
		const tempS = E('span', {}, '');
		const setTemps = tt => {
			const c = tt.find(t => /cpu/i.test(t.type)) || tt[0];
			if (!c) return;
			const max = tt.reduce((a, b) => b.temp > a.temp ? b : a);
			tempB.textContent = c.temp.toFixed(0) + ' °C';
			tempB.parentNode.className = 'cf-card ' + (max.temp >= 95 ? 'bad' : max.temp >= 80 ? 'warn' : 'ok');
			tempS.textContent = _('hottest: %s %d °C (%d sensors)').format(max.type.replace(/-thermal$/, ''), Math.round(max.temp), tt.length);
		};
		cards.push(E('div', { 'class': 'cf-card ok' }, [ E('small', {}, _('CPU temperature')), tempB, tempS ]));

		/* time spent at each frequency since boot */
		const charts = ids.map(p => {
			const rows = (live[p][2] || '').split('\n').map(l => l.trim().split(/\s+/)).filter(r => r.length == 2).map(r => [ +r[0], +r[1] ]);
			const total = rows.reduce((a, r) => a + r[1], 0);
			if (!total) return '';
			return E('div', { 'class': 'cf-tis' }, [
				E('div', { 'class': 'cf-tis-h' }, [ E('b', {}, ids.length > 1 ? _('Time at each clock since boot · CPU %s').format(pol[p].cpus) : _('Time at each clock since boot')),
					E('span', {}, _('An idle router should spend most of its time at the lowest clock.')) ]),
				rows.map(([ f, t ]) => {
					const pc = t / total * 100;
					return E('div', { 'class': 'cf-row' }, [
						E('span', { 'class': 'cf-f' }, mhz(f)),
						E('span', { 'class': 'cf-bar' }, E('i', { 'style': 'width:' + Math.max(pc, .3).toFixed(2) + '%' })),
						E('span', { 'class': 'cf-pc' }, pc >= 10 ? pc.toFixed(0) + '%' : pc >= .1 ? pc.toFixed(1) + '%' : '<0.1%')
					]);
				})
			]);
		});

		poll.add(() => Promise.all([
			Promise.all(ids.map(p => Promise.all([ L.resolveDefault(fs.trimmed(CPUFREQ + p + '/scaling_cur_freq'), ''), L.resolveDefault(fs.trimmed(CPUFREQ + p + '/scaling_governor'), '') ]))),
			readTemps()
		]).then(([ cur, tt ]) => {
			ids.forEach((p, k) => { if (cur[k][0]) { curEls[p].textContent = mhz(cur[k][0]); curEls[p].setGov(cur[k][1], cur[k][0]); } });
			setTemps(tt);
		}), 3);
		setTemps(temps);

		return m.render().then(mapEl => { return E('div', { 'class': 'cf' }, [
			E('style', {}, `
.cf-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.cf-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .7em; margin-bottom: 1em; }
.cf-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; }
.cf-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.cf-card b { display: block; font-size: 1.25em; }
.cf-card span { display: block; font-size: .78em; color: var(--text-3, #888); }
.cf-card.ok b { color: var(--ok, #2da44e); } .cf-card.warn b { color: var(--warn, #d29922); } .cf-card.bad b { color: var(--err, #e5534b); }
.cf-tis { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .7em .9em; margin-bottom: 1em; }
.cf-tis-h { display: flex; gap: .8em; align-items: baseline; flex-wrap: wrap; margin-bottom: .5em; }
.cf-tis-h span { font-size: .8em; color: var(--text-3, #888); }
.cf-row { display: grid; grid-template-columns: 6.5em 1fr 4em; gap: .7em; align-items: center; font-size: .85em; margin: .2em 0; }
.cf-f { font-family: var(--v-mono, monospace); text-align: right; color: var(--text-2, inherit); }
.cf-bar { height: .7em; background: var(--s3, rgba(127,127,127,.12)); border-radius: 4px; overflow: hidden; }
.cf-bar i { display: block; height: 100%; background: var(--info, #3b82f6); border-radius: 4px; }
.cf-pc { font-variant-numeric: tabular-nums; color: var(--text-3, #888); }
/* first section = cpufreq.global with only the hidden "set" flag */
.cf .cbi-map > .cbi-section:first-child { display: none; }
.cf .cbi-map > h2:empty, .cf .cbi-section > h3:empty { display: none; }
`),
			E('h2', {}, _('CPU Setting')),
			E('p', { 'class': 'cf-descr' }, _('How fast the 4 CPU cores run. The default "Balanced" mode lowers the clock when the router is idle and goes to full speed under load – there is normally no reason to change it.')),
			E('div', { 'class': 'cf-cards' }, cards),
			charts,
			E('h3', {}, _('Settings')),
			mapEl,
			E('p', { 'style': 'font-size:.8em;color:var(--text-3,#888)' }, E('a', { 'href': L.url('admin/system/cpufreq/classic') }, _('Classic page')))
		]); });
	}
});
