'use strict';
'require view';
'require fs';

/* storage: read-only storage overview replacing the Disk Man landing page (classic: admin/system/diskman/disks).
 * Backend /usr/libexec/storageinfo (read-only JSON). Nothing on this page changes the disk. */

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

function sz(b) {
	if (b == null) return '–';
	const u = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	let i = 0;
	while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
	return (b >= 100 || i == 0 ? b.toFixed(0) : b.toFixed(1)) + ' ' + u[i];
}

/* GPT partition names of the IPQ60xx eMMC layout */
const PARTS = {
	'SBL1': 'Bootloader, stage 1', 'BOOTCONFIG': 'Boot configuration', 'QSEE': 'TrustZone firmware', 'DEVCFG': 'Device configuration',
	'RPM': 'Power manager firmware', 'CDT': 'Board configuration data', 'APPSBLENV': 'U-Boot environment', 'APPSBL': 'U-Boot bootloader',
	'ART': 'WiFi calibration data (unique to this unit)', 'HLOS': 'Linux kernel', 'WIFIFW': 'WiFi firmware', 'ETHPHYFW': 'Ethernet PHY firmware',
	'rootfs': 'Firmware + settings (squashfs, overlay inside)', 'rootfs_data': 'Left from stock firmware', 'plugin': 'Left from stock JDCloud firmware',
	'log': 'Left from stock JDCloud firmware', 'swap': 'Left from stock JDCloud firmware', 'storage': 'Data partition'
};
function partInfo(p) {
	const n = (p.partname || '').replace(/^0:/, '');
	const backup = /_1$/.test(n) && n != 'rootfs_1' || n == 'BOOTCONFIG1';
	const base = n.replace(/_1$/, '').replace(/^BOOTCONFIG1$/, 'BOOTCONFIG');
	let d = PARTS[n] || PARTS[base] || '';
	if (n == 'rootfs_1') d = 'Second firmware slot (dual boot)';
	else if (backup) d += ' – backup copy';
	const system = !/^(storage)$/.test(n) && !p.mount;
	return { label: n || p.name, descr: d, system };
}

const LIFE = v => {
	const n = parseInt(v, 16);
	if (!n) return null;
	if (n <= 10) return { n, text: '%d–%d%%'.format((n - 1) * 10, n * 10) };
	return { n, text: _('over 100%') };
};
const EOL = { 1: [ 'Normal', 'ok' ], 2: [ 'Warning – 80% of spare blocks used', 'warn' ], 3: [ 'Urgent – nearly out of spare blocks', 'bad' ] };

const MOUNT_DESCR = {
	'/overlay': _('Settings and installed packages'),
	'/rom': _('Firmware image (read-only, always full)'),
	'/tmp': _('RAM disk (cleared on reboot)')
};

return view.extend({
	load() {
		return L.resolveDefault(fs.exec_direct('/usr/libexec/storageinfo', [], 'json'), null);
	},

	render(si) {
		if (!si) return E('div', { 'class': 'alert-message warning' }, _('Could not read storage information (/usr/libexec/storageinfo).'));

		const bar = (used, total, cls) => {
			const pc = total ? used / total * 100 : 0;
			return E('div', { 'class': 'st-bar' }, E('i', { 'class': cls || (pc >= 90 ? 'bad' : pc >= 75 ? 'warn' : ''), 'style': 'width:' + Math.min(100, Math.max(pc, .5)).toFixed(1) + '%' }));
		};
		const card = (label, value, sub, cls) => E('div', { 'class': 'st-card' + (cls ? ' ' + cls : '') }, [ E('small', {}, label), E('b', {}, value), sub ? E('span', {}, sub) : '' ]);

		const cards = [];
		const sections = [];

		/* ---------- disks ---------- */
		for (const d of si.disks) {
			const em = d.emmc;
			cards.push(card(d.type == 'MMC' ? _('eMMC %s').format(d.name) : _('Disk %s').format(d.name), sz(d.size),
				[ d.model, d.vendor, em && em.date ? _('made %s').format(em.date) : '' ].filter(x => x).join(' · ')));

			if (em && em.life_time) {
				const [ a, b ] = em.life_time.split(/\s+/).map(LIFE);
				const eol = EOL[parseInt(em.pre_eol, 16)] || [ em.pre_eol || '?', '' ];
				const worst = Math.max(a ? a.n : 0, b ? b.n : 0);
				cards.push(card(_('eMMC wear'), b ? _('%s used').format(b.text) : '?',
					[ a ? _('SLC area %s').format(a.text) : '', _('pre-EOL: %s').format(_(eol[0])) ].filter(x => x).join(' · '),
					eol[1] == 'bad' || worst >= 10 ? 'bad' : (eol[1] == 'warn' || worst >= 8) ? 'warn' : 'ok'));
				sections.push(E('div', { 'class': 'st-sec' }, [
					E('h3', {}, _('eMMC health')),
					E('div', { 'class': 'st-pad' }, [
						E('div', { 'class': 'st-life' }, [
							b ? E('div', {}, [ E('span', {}, _('Main storage (MLC, "type B")')), bar(b.n * 10, 100), E('b', {}, b.text) ]) : '',
							a ? E('div', {}, [ E('span', {}, _('SLC / boot area ("type A")')), bar(a.n * 10, 100), E('b', {}, a.text) ]) : '',
							E('div', {}, [ E('span', {}, _('Spare blocks (pre-EOL)')), E('div', { 'class': 'st-eol ' + eol[1] }, _(eol[0])), E('b', {}, '') ])
						]),
						E('p', { 'class': 'st-note' }, [
							_('These are the chip\'s own wear estimates in 10% steps. '),
							a && a.n >= 8 ? _('The SLC area is far more worn than the main area – most likely from the stock JDCloud firmware, which used the storage heavily. ') : '',
							_('As long as pre-EOL is "Normal" the chip still has spare blocks. Keep a current backup (System → Firmware) and avoid needless writes.'),
							' ',
							_('Written since boot: %s (%s per day).').format(sz(d.written_bytes), sz(d.written_bytes / Math.max(si.uptime / 86400, 1 / 24)))
						])
					])
				]));
			}
		}

		/* ---------- swap ---------- */
		if (si.swaps.length) {
			const tot = si.swaps.reduce((a, s) => a + s.size, 0), used = si.swaps.reduce((a, s) => a + s.used, 0);
			cards.push(card(_('Swap'), _('%s used').format(sz(used)), si.swaps.map(s => (s.name.startsWith('/dev/zram') ? 'ZRam ' : _('file ')) + sz(s.size)).join(' + ')));
		}

		/* ---------- mounted filesystems ---------- */
		const mounts = si.mounts.slice().sort((a, b) => b.total - a.total);
		const mrow = m => {
			const p = si.disks.flatMap(d => d.parts).find(x => '/dev/' + x.name == m.src);
			const lp = si.loops.find(l => '/dev/' + l.name == m.src);
			const what = MOUNT_DESCR[m.target] || (p && p.partname == 'storage' ? _('Data partition – swap file and app data') : (p && p.partname) || '');
			return E('tr', {}, [
				E('td', {}, [ E('b', {}, m.target), E('div', { 'class': 'st-sub' }, what) ]),
				E('td', {}, [ m.fstype, E('div', { 'class': 'st-sub' }, (lp ? _('inside %s').format(lp.backing.replace(/^\//, '')) : m.src.replace(/^\/dev\//, '')) + (m.ro ? ' · ro' : '')) ]),
				E('td', { 'class': 'st-wide' }, [ bar(m.used, m.total, m.target == '/rom' ? 'muted' : null),
					E('div', { 'class': 'st-sub' }, _('%s used of %s · %s free').format(sz(m.used), sz(m.total), sz(m.avail))) ])
			]);
		};
		sections.unshift(E('div', { 'class': 'st-sec' }, [
			E('h3', {}, _('Space')),
			E('table', { 'class': 'st-table' }, [
				E('thead', {}, E('tr', {}, [ E('th', {}, _('Mounted at')), E('th', {}, _('File system')), E('th', {}, _('Usage')) ])),
				E('tbody', {}, mounts.map(mrow))
			])
		]));

		/* ---------- automatic mounts ---------- */
		if (si.fstab.length) {
			sections.splice(1, 0, E('div', { 'class': 'st-sec' }, [
				E('h3', {}, [ _('Automatic mounts'), E('a', { 'class': 'st-link', 'href': L.url('admin/system/mounts') }, _('Mount Points →')) ]),
				E('table', { 'class': 'st-table' }, [
					E('thead', {}, E('tr', {}, [ E('th', {}, _('Target')), E('th', {}, _('Device')), E('th', {}, _('Status')) ])),
					E('tbody', {}, si.fstab.map(f => {
						const on = f.enabled != '0';
						const st = f.mounted ? [ _('mounted'), 'ok' ] : on ? [ _('device not present'), 'warn' ] : [ _('disabled'), 'muted' ];
						return E('tr', {}, [
							E('td', {}, [ E('b', {}, f.target || '?'), !on && f.mounted ? E('div', { 'class': 'st-sub' }, _('mounted by the firmware itself')) : '' ]),
							E('td', { 'class': 'st-mono' }, f.uuid ? 'UUID ' + f.uuid.slice(0, 8) + '…' : (f.device || f.label || '–')),
							E('td', {}, [ E('span', { 'class': 'st-pill ' + st[1] }, st[0]),
								!f.mounted && on ? E('div', { 'class': 'st-sub' }, _('Mounted automatically when this disk (e.g. a USB drive) is plugged in.')) : '' ])
						]);
					}))
				])
			]));
		}

		/* ---------- partition layout ---------- */
		for (const d of si.disks) {
			if (!d.parts.length) continue;
			const sys = d.parts.filter(p => partInfo(p).system);
			const sysSize = sys.reduce((a, p) => a + p.size, 0);
			const rows = d.parts.map(p => {
				const i = partInfo(p);
				return E('tr', { 'class': i.system ? 'st-sys' : '' }, [
					E('td', { 'class': 'st-mono' }, p.name.replace(d.name, '')),
					E('td', {}, [ E('b', {}, i.label), E('div', { 'class': 'st-sub' }, i.descr) ]),
					E('td', { 'class': 'st-num' }, sz(p.size)),
					E('td', {}, p.mount ? [ E('span', { 'class': 'st-pill ok' }, p.mount), ' ', p.fstype || '' ] : (p.fstype || E('span', { 'class': 'st-sub' }, _('raw'))))
				]);
			});
			sections.push(E('details', { 'class': 'st-sec st-det' }, [
				E('summary', {}, [ E('h3', {}, _('Partition layout of %s').format(d.name)),
					E('span', { 'class': 'st-sub' }, _('%d partitions · %d belong to the firmware/bootloader (%s) – click to show').format(d.parts.length, sys.length, sz(sysSize))) ]),
				E('div', { 'class': 'st-pad st-warnbox' }, _('Partitions without a mount point hold the bootloader, WiFi calibration and firmware. Never format or delete them – the router would not boot or would lose WiFi permanently.')),
				E('table', { 'class': 'st-table' }, [
					E('thead', {}, E('tr', {}, [ E('th', {}, '#'), E('th', {}, _('Name')), E('th', {}, _('Size')), E('th', {}, _('Used as')) ])),
					E('tbody', {}, rows)
				])
			]));
		}

		return E('div', { 'class': 'st' }, [
			E('style', {}, `
.st-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.st-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .7em; margin-bottom: 1em; }
.st-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; min-width: 0; }
.st-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.st-card b { display: block; font-size: 1.15em; }
.st-card span { display: block; font-size: .78em; color: var(--text-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-card.ok b { color: var(--ok, #2da44e); } .st-card.warn b { color: var(--warn, #d29922); } .st-card.bad b { color: var(--err, #e5534b); }
.st-sec { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1em; overflow: hidden; }
.st-sec h3 { margin: 0; padding: .7em 1em; font-size: 1em; display: flex; justify-content: space-between; align-items: baseline; }
.st-sec > h3 { border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
.st-link { font-size: .8em; font-weight: normal; }
.st-pad { padding: .8em 1em; }
table.st-table { width: 100%; border-collapse: collapse; margin: 0; }
table.st-table th { position: static; height: auto; text-align: left; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; padding: .5em 1em; background: var(--s1, transparent); border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
table.st-table td { padding: .55em 1em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); vertical-align: middle; }
table.st-table tbody tr:first-child td { border-top: 0; }
.st-wide { width: 45%; }
.st-sub { font-size: .78em; color: var(--text-3, #888); }
.st-mono { font-family: var(--v-mono, monospace); font-size: .85em; }
.st-num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-sys td { opacity: .75; }
.st-bar { height: .55em; background: var(--s3, rgba(127,127,127,.15)); border-radius: 4px; overflow: hidden; margin: .15em 0 .25em; }
.st-bar i { display: block; height: 100%; background: var(--info, #3b82f6); border-radius: 4px; }
.st-bar i.warn { background: var(--warn, #d29922); } .st-bar i.bad { background: var(--err, #e5534b); } .st-bar i.muted { background: var(--text-3, #888); opacity: .5; }
.st-pill { display: inline-block; font-size: .78em; padding: 0 .6em; border-radius: 999px; background: var(--s3, rgba(127,127,127,.15)); }
.st-pill.ok { color: var(--ok, #2da44e); background: color-mix(in srgb, var(--ok, #2da44e) 14%, transparent); }
.st-pill.warn { color: var(--warn, #d29922); background: color-mix(in srgb, var(--warn, #d29922) 14%, transparent); }
.st-pill.muted { color: var(--text-3, #888); }
.st-life > div { display: grid; grid-template-columns: 15em 1fr 5.5em; gap: .8em; align-items: center; margin: .3em 0; font-size: .9em; }
.st-life b { text-align: right; font-variant-numeric: tabular-nums; }
.st-eol { font-weight: 600; } .st-eol.ok { color: var(--ok, #2da44e); } .st-eol.warn { color: var(--warn, #d29922); } .st-eol.bad { color: var(--err, #e5534b); }
.st-note { font-size: .82em; color: var(--text-2, inherit); margin: .7em 0 0; }
.st-det > summary { cursor: pointer; list-style: none; padding: 0 1em 0 0; display: flex; align-items: baseline; gap: .8em; flex-wrap: wrap; }
.st-det > summary h3 { display: inline-block; }
.st-det[open] > summary { border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
.st-warnbox { font-size: .85em; color: var(--warn, #d29922); }
.st-foot { font-size: .82em; color: var(--text-3, #888); }
`),
			E('h2', {}, _('Storage')),
			E('p', { 'class': 'st-descr' }, _('Disks, free space, mounts and eMMC health. This page only reads information – nothing here changes the disk.')),
			E('div', { 'class': 'st-cards' }, cards),
			sections,
			E('p', { 'class': 'st-foot' }, [
				_('Partitioning, formatting, RAID and SMART tools: '),
				E('a', { 'href': L.url('admin/system/diskman/disks') }, _('classic Disk Man')),
				_(' – it offers Format/Remove for every partition, including the firmware ones. Use it only for external USB/SATA disks.')
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
