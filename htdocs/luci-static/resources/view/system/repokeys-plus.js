'use strict';'require baseclass';'require fs';'require form';'require ui';'require view';const APK_DIR='/etc/apk/keys/';const OPKG_DIR='/etc/opkg/keys/';const isReadonlyView=!L.hasViewPermission()||null;let KEYDIR=null;let KEYEXT=null;const safeList=['d310c6f2833e97f7','openwrt-snapshots.pem',];function isFileInSafeList(file){for(let name of safeList){if(file===name)
return true;if(file.toLocaleLowerCase().replace(/^openwrt-[0-9]+\.[0-9]+/i,'')!==file)
return true;if(file.toLocaleLowerCase().replace(/^openwrt-snapshots/i,'')!==file)
return true;}
return false;}
function normalizeKey(s){return s?.replace(/\s+/g,' ')?.trim();}
function determineKeyEnv(){return fs.stat(APK_DIR).then(()=>{KEYDIR=APK_DIR;KEYEXT='.pem';}).catch(()=>{KEYDIR=OPKG_DIR;KEYEXT=null;});}
function listKeyFiles(){return fs.list(KEYDIR).then(entries=>Promise.all(entries.map(entry=>fs.read(KEYDIR+entry.name).then(content=>({filename:entry.name,key:content})))));}
function saveKeyFile(keyContent,file,fileContent){const ts=Date.now();const filename=file?file?.name?.split('.')?.[0]+(KEYEXT||''):null;const noname='key_'+ts+(KEYEXT||'');return fs.write(KEYDIR+(filename??noname),fileContent??keyContent,384);}
function removeKey(ev,key){L.showModal(_('Delete key'),[E('div',_('Really delete the following software repository public key?')),E('pre',[key.filename]),E('div',{class:'right'},[E('div',{class:'btn',click:L.hideModal},_('Cancel')),' ',E('div',{class:'btn danger',click:function(){fs.remove(KEYDIR+key.filename).then(()=>window.location.reload()).catch(e=>ui.addNotification(null,E('p',e.message))).finally(()=>ui.hideModal());}},_('Delete key'))])]);}
function isPemFormat(content){return(/-BEGIN ([A-Z ]+)?PUBLIC KEY-/.test(content));}
function keyEnvironmentCheck(key){const isPem=isPemFormat(key);if(KEYDIR===OPKG_DIR&&isPem)
return _('This key appears to be in PEM format, which is not supported in an opkg environment.');if(KEYDIR===APK_DIR&&!isPem)
return _('This key does not appear to be in PEM format, which is required in an apk environment.');return null;}
function addKey(ev,file,fileContent){const input=document.getElementById('key-input');const key=(fileContent??input?.value?.trim());if(!key||!key.length)
return;if(/^https?:\/\/\S+$/i.test(key)&&!fileContent){ui.addTimeLimitedNotification(_('Fetching key from URL…'),[],5000,'info');L.Request.request(key,{method:'GET'}).then(res=>{if(res.status!==200){ui.addTimeLimitedNotification(_('Failed to fetch key'),[E('p',_('HTTP error %d').format(res.status)),],7000,'warning');return;}
const fetched=res.responseText?.trim();if(!fetched||fetched.length>8192){ui.addTimeLimitedNotification(_('Key file too large'),[E('p',_('Fetched content seems too long. Maximum 8192 bytes.')),],7000,'warning');return;}
if(!fetched||fetched.length<32){ui.addTimeLimitedNotification(_('Invalid or empty key file'),[E('p',_('Fetched content seems empty or too short.')),],7000,'warning');return;}
const filename=res?.url?.split('/').pop().split('?')[0].split('#')[0];const file={name:filename.replace(/\.[^.]+$/,'')};addKey(ev,file,fetched);}).catch(err=>{ui.addTimeLimitedNotification(_('Failed to fetch key'),[E('p',err.message),],7000,'warning');});return;}
const formatError=keyEnvironmentCheck(key);if(formatError){ui.addTimeLimitedNotification(_('Invalid key format'),[E('p',formatError)],7000,'warning');return;}
listKeyFiles().then(existingKeys=>{if(existingKeys.some(k=>normalizeKey(k.key)===normalizeKey(key))){ui.addTimeLimitedNotification(_('Add key'),[E('div',_('The given software repository public key is already present.')),],7000,'notice');return;}
input.value='';saveKeyFile(key,file,fileContent).then(()=>window.location.reload()).catch(e=>ui.addNotification(null,E('p',e.message)));});}
function dragKey(ev){ev.stopPropagation();ev.preventDefault();ev.dataTransfer.dropEffect='copy';}
function dropKey(ev){ev.preventDefault();ev.stopPropagation();const input=document.getElementById('key-input');if(!input)
return;for(const file of ev.dataTransfer.files){const reader=new FileReader();reader.onload=rev=>{input.value=rev.target.result;addKey(ev,file,rev.target.result);input.value='';};reader.readAsText(file);}}
function handleWindowDragDropIgnore(ev){ev.preventDefault();}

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
