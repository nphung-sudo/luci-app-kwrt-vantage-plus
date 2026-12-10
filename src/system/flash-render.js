render([ p_fstat, hostname, procmtd, procpart, procmounts, board, info, sysconf, keepd, gpsys ]) {
		/* flash-plus: same handlers as the stock view (handleBackup, handleRestore, handleSysupgrade, handleFirstboot,
		 * handleBackupList), new layout. */
		const has_sysupgrade = (p_fstat.type == 'file');
		const has_rootfs_data = (procmtd.match(/"rootfs_data"/) != null) || (procmounts.match("overlayfs:/overlay / ") != null);
		const storage_size = findStorageSize(procmtd, procpart, procmounts);
		const rel = (board && board.release) || {};
		const ro = isReadonlyView || null;
		const built = rel.builddate ? new Date(+rel.builddate * 1000).toLocaleDateString() : rel.revision;

		const btn = (label, cls, handler, ...args) =>
			E('button', { 'class': 'btn cbi-button ' + cls, 'disabled': ro, 'click': ui.createHandlerFn(this, handler, ...args) }, label);

		const patterns = (sysconf || '').split('\n').filter(l => l.trim() && l.trim()[0] != '#').length;
		const ta = E('textarea', { 'class': 'cbi-input-textarea fx-ta', 'rows': 9, 'spellcheck': 'false', 'wrap': 'off', 'disabled': ro }, [ sysconf || '' ]);
		ta.value = sysconf || '';
		const saveConf = () => fs.write('/etc/sysupgrade.conf', ta.value.trim().replace(/\r\n/g, '\n') + '\n')
			.then(() => ui.addTimeLimitedNotification(null, E('p', _('Saved /etc/sysupgrade.conf.')), 4000, 'info'))
			.catch(e => ui.addNotification(null, E('p', _('Unable to save contents: %s').format(e.message || e))));

		const mtd = [];
		procmtd.split(/\n/).forEach(ln => { const m = ln.match(/^mtd(\d+): .+ "(.+?)"$/); if (m) mtd.push([ m[1], m[2] ]); });
		let mtdSel = null;
		const dlMtd = ev => {
			const n = mtdSel.value, name = mtdSel.selectedOptions[0].text.replace(/([^a-zA-Z0-9]+)/g, '-');
			const f = E('form', { 'method': 'post', 'action': L.env.cgi_base + '/cgi-download', 'enctype': 'application/x-www-form-urlencoded' }, [
				E('input', { 'type': 'hidden', 'name': 'sessionid', 'value': rpc.getSessionID() }),
				E('input', { 'type': 'hidden', 'name': 'path', 'value': '/dev/mtdblock%d'.format(n) }),
				E('input', { 'type': 'hidden', 'name': 'filename', 'value': '%s.mtd%d.%s.bin'.format(hostname, n, name) })
			]);
			ev.currentTarget.parentNode.appendChild(f); f.submit(); f.remove();
		};

		const block = (title, descr, body, cls) => E('div', { 'class': 'fx-block' + (cls ? ' ' + cls : '') }, [
			E('div', { 'class': 'fx-text' }, [ E('h4', {}, title), E('p', {}, descr) ]),
			E('div', { 'class': 'fx-act' }, body)
		]);

		return E('div', { 'class': 'fx' }, [
			E('style', {}, SX_CSS + `
.fx-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.fx-sec { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1em; }
.fx-sec > h3 { margin: 0; padding: .7em 1em; font-size: 1em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
.fx-block { display: flex; gap: 1.2em; align-items: center; justify-content: space-between; padding: .9em 1em; flex-wrap: wrap; }
.fx-block + .fx-block { border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
.fx-text { flex: 1 1 380px; min-width: 0; }
.fx-text h4 { margin: 0 0 .2em; font-size: .95em; }
.fx-text p { margin: 0; font-size: .85em; color: var(--text-2, inherit); }
.fx-act { display: flex; gap: .5em; flex-wrap: wrap; align-items: center; }
.fx-danger { border-color: color-mix(in srgb, var(--err, #e5534b) 45%, transparent); }
.fx-danger > h3 { color: var(--err, #e5534b); }
.fx-ta { width: 100% !important; max-width: none !important; font-family: var(--v-mono, monospace) !important; font-size: 12.5px !important; line-height: 1.55 !important; }
.fx-conf { padding: .9em 1em; }
.fx-conf .fx-row { display: flex; justify-content: space-between; align-items: center; gap: 1em; margin-top: .6em; flex-wrap: wrap; }
.fx-sub { font-size: .8em; color: var(--text-3, #888); }
`),
			E('h2', {}, _('Firmware')),
			E('p', { 'class': 'fx-descr' }, _('Back up and restore the router settings, install a new firmware image, or reset everything to factory defaults.')),
			E('div', { 'class': 'sx-cards' }, [
				card(_('Running firmware'), (rel.distribution || '') + ' ' + (rel.version || ''), _('built %s · kernel %s').format(built || '?', board.kernel || '?')),
				card(_('Device'), board.model || '?', rel.target || ''),
				info.root ? card(_('Settings storage'), _('%s free').format(fmtBytes(info.root.avail * 1024)), _('of %s overlay (changed files and packages)').format(fmtBytes(info.root.total * 1024))) : '',
				card(_('Kept on upgrade'), _('%d own pattern(s)').format(patterns), _('+ /etc/config and %d package lists').format((keepd || []).length))
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Backup & restore')),
				block(_('Download a backup'), _('A .tar.gz with all changed settings: /etc/config, passwords, SSH keys and the files listed below. It contains secrets – store it safely.'), [
					btn(_('Show file list'), 'cbi-button-neutral', 'handleBackupList'),
					btn(_('Download backup'), 'cbi-button-action important', 'handleBackup')
				]),
				block(_('Restore a backup'), _('Upload a backup archive made by this page. You see its file list before anything happens; the router then restores it and reboots.'), [
					btn(_('Upload archive...'), 'cbi-button-action', 'handleRestore')
				])
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Install firmware')),
				block(_('Flash a firmware image'),
					has_sysupgrade ? _('Upload a sysupgrade image (.bin / .itb) for this device. The size and checksums are shown before flashing; "Keep settings" is on by default. Do not power off while flashing.')
					               : _('Sorry, there is no sysupgrade support present; a new firmware image must be flashed manually. Please refer to the wiki for device specific install instructions.'),
					has_sysupgrade ? [ btn(_('Flash image...'), 'cbi-button-action important', 'handleSysupgrade', storage_size, has_rootfs_data) ] : []),
				gpsys ? block(_('Online upgrade'), _('Check the Kwrt download server for a newer build and install it.'), [
					E('a', { 'class': 'btn cbi-button', 'href': L.url('admin/system/gpsysupgrade') }, _('System upgrade →'))
				]) : ''
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Files kept on upgrade')),
				E('div', { 'class': 'fx-conf' }, [
					E('p', { 'class': 'fx-sub', 'style': 'margin:0 0 .5em' }, _('Extra files or folders (one per line, shell patterns allowed) to keep when flashing with "Keep settings" and to include in backups. /etc/config and package files are kept automatically. Lines starting with # are ignored.')),
					ta,
					E('div', { 'class': 'fx-row' }, [
						E('span', { 'class': 'fx-sub' }, '/etc/sysupgrade.conf'),
						E('span', {}, [
							btn(_('Show resulting file list'), 'cbi-button-neutral', 'handleBackupList'), ' ',
							E('button', { 'class': 'btn cbi-button cbi-button-save', 'disabled': ro, 'click': ui.createHandlerFn(this, saveConf) }, _('Save list'))
						])
					])
				])
			]),

			mtd.length ? E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Raw flash dump (experts)')),
				block(_('Save mtdblock contents'), _('Download a raw copy of one flash partition, e.g. before experimenting with the bootloader.'), [
					mtdSel = E('select', { 'class': 'cbi-input-select' }, mtd.map(([ n, name ]) => E('option', { 'value': n }, name))),
					E('button', { 'class': 'btn cbi-button cbi-button-action', 'click': dlMtd }, _('Save mtdblock'))
				])
			]) : '',

			has_rootfs_data ? E('div', { 'class': 'fx-sec fx-danger' }, [
				E('h3', {}, _('Danger zone')),
				block(_('Reset to factory defaults'), _('Erases ALL settings and installed packages and reboots. The router comes back at 10.0.0.1 with the firmware\'s default configuration. Download a backup first.'), [
					btn(_('Perform reset'), 'cbi-button-negative', 'handleFirstboot')
				])
			]) : '',

			E('p', { 'class': 'fx-sub' }, E('a', { 'href': L.url('admin/system/system/flash_classic') }, _('Classic page')))
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
