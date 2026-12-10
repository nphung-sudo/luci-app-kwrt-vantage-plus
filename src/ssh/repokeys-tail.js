
/* ===== repokeys-plus: table layout (helpers above are the stock ones) ===== */
const EE = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

function keyInfo(k) {
	const txt = (k.key || '').trim();
	if (isPemFormat(txt)) {
		const b = txt.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
		return { comment: '', format: 'PEM', body: b };
	}
	const m = txt.match(/^untrusted comment:\s*(.*)\n\s*(\S+)/);
	return m ? { comment: m[1], format: 'usign', body: m[2] } : { comment: '', format: '?', body: txt.replace(/\s+/g, ' ') };
}

return view.extend({
	load() {
		return determineKeyEnv().then(listKeyFiles);
	},

	render(keys) {
		keys = (keys || []).slice().sort((a, b) => a.filename < b.filename ? -1 : 1);
		const pm = KEYDIR === APK_DIR ? 'apk' : 'opkg';
		const rows = keys.map(k => {
			const i = keyInfo(k), prot = isFileInSafeList(k.filename);
			const short = i.body.length > 46 ? i.body.slice(0, 22) + '…' + i.body.slice(-22) : i.body;
			return EE('tr', {}, [
				EE('td', {}, [ EE('b', {}, i.comment || k.filename), i.comment ? EE('div', { 'class': 'rk-sub' }, _('file %s').format(k.filename)) : '' ]),
				EE('td', {}, EE('span', { 'class': 'rk-tag' + (prot ? ' official' : '') }, prot ? _('OpenWrt official') : _('third-party'))),
				EE('td', { 'class': 'rk-key', 'title': k.key }, [ EE('span', { 'class': 'rk-fmt' }, i.format), ' ', short ]),
				EE('td', { 'class': 'rk-act' }, prot
					? EE('span', { 'class': 'rk-sub', 'title': _('This key is protected and cannot be deleted.') }, _('protected'))
					: EE('button', { 'class': 'btn cbi-button cbi-button-negative', 'disabled': isReadonlyView, 'click': ev => removeKey(ev, k) }, _('Delete')))
			]);
		});

		const input = EE('textarea', {
			'id': 'key-input', 'class': 'cbi-input-textarea rk-input', 'rows': 2, 'disabled': isReadonlyView,
			'placeholder': _('Paste a key, or a URL to a key file (https://…), or drop the file here. Ctrl+Enter adds it.')
		});
		input.addEventListener('keydown', ev => { if (ev.key == 'Enter' && (ev.ctrlKey || ev.metaKey)) addKey(ev); });
		const drop = EE('div', { 'class': 'rk-add' }, [
			input,
			EE('button', { 'class': 'btn cbi-button cbi-button-add', 'disabled': isReadonlyView, 'click': ui.createHandlerFn(this, addKey) }, _('Add key'))
		]);
		if (!isReadonlyView) {
			drop.addEventListener('dragover', ev => { dragKey(ev); drop.classList.add('over'); });
			drop.addEventListener('dragleave', () => drop.classList.remove('over'));
			drop.addEventListener('drop', ev => { drop.classList.remove('over'); dropKey(ev); });
		}
		window.addEventListener('dragover', handleWindowDragDropIgnore);
		window.addEventListener('drop', handleWindowDragDropIgnore);

		return EE('div', { 'class': 'rk' }, [
			EE('style', {}, `
.rk-descr { color: var(--text-2, inherit); margin: .2em 0 .9em; }
.rk h3 { margin: 0 0 .5em; }
.rk-box { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; overflow: auto; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1.2em; }
table.rk-table { width: 100%; border-collapse: collapse; margin: 0; }
table.rk-table th { position: static; height: auto; background: var(--s1, rgba(127,127,127,.08)); color: var(--text-3, #888); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .5em .8em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
table.rk-table td { padding: .6em .8em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); vertical-align: middle; }
table.rk-table tbody tr:first-child td { border-top: 0; }
.rk-sub { font-size: .8em; color: var(--text-3, #888); }
.rk-tag { font-size: .78em; padding: .05em .6em; border-radius: 999px; background: color-mix(in srgb, var(--warn, #d29922) 16%, transparent); color: var(--warn, #d29922); white-space: nowrap; }
.rk-tag.official { background: color-mix(in srgb, var(--ok, #2da44e) 16%, transparent); color: var(--ok, #2da44e); }
.rk-key { font-family: var(--v-mono, monospace); font-size: .8em; color: var(--text-2, inherit); word-break: break-all; cursor: help; }
.rk-fmt { font-size: .85em; color: var(--text-3, #888); }
.rk-act { width: 1%; white-space: nowrap; text-align: right; }
.rk-empty { padding: 1.4em; text-align: center; color: var(--text-3, #888); }
.rk-add { display: flex; gap: .6em; align-items: stretch; border: 1px dashed var(--line-2, rgba(127,127,127,.4)); border-radius: 8px; padding: .7em; }
.rk-add.over { border-color: var(--info, #3b82f6); background: color-mix(in srgb, var(--info, #3b82f6) 8%, transparent); }
.rk-input { flex: 1; font-family: var(--v-mono, monospace); font-size: .85em; resize: vertical; min-height: 3.2em; }
`),
			EE('h2', {}, _('Repository Public Keys')),
			EE('p', { 'class': 'rk-descr' }, _('The package manager (%s) only installs packages from repositories signed by one of these keys. Keys are stored as files in %s. Only add keys from repositories you trust.').format(pm, KEYDIR)),
			EE('h3', {}, _('Installed keys (%d)').format(keys.length)),
			EE('div', { 'class': 'rk-box' }, rows.length
				? EE('table', { 'class': 'rk-table' }, [
					EE('thead', {}, EE('tr', {}, [ EE('th', {}, _('Name')), EE('th', {}, _('Source')), EE('th', {}, _('Key')), EE('th', {}, '') ])),
					EE('tbody', {}, rows)
				])
				: EE('div', { 'class': 'rk-empty' }, _('No repository key installed'))),
			EE('h3', {}, _('Add a key')),
			drop
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
