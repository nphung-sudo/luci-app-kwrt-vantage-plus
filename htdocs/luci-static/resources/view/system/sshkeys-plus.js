'use strict';'require baseclass';'require view';'require fs';'require ui';var isReadonlyView=!L.hasViewPermission()||null;var SSHPubkeyDecoder=baseclass.singleton({lengthDecode:function(s,off)
{var l=(s.charCodeAt(off++)<<24)|(s.charCodeAt(off++)<<16)|(s.charCodeAt(off++)<<8)|s.charCodeAt(off++);if(l<0||(off+l)>s.length)
return-1;return l;},decode:function(s)
{var parts=s.trim().match(/^((?:(?:^|,)[^ =,]+(?:=(?:[^ ",]+|"(?:[^"\\]|\\.)*"))?)+ +)?(ssh-dss|ssh-rsa|ssh-ed25519|ecdsa-sha2-nistp[0-9]+|sk-ecdsa-sha2-nistp256@openssh\.com|sk-ssh-ed25519@openssh\.com) +([^ ]+)( +.*)?$/);if(!parts)
return null;var key=null;try{key=atob(parts[3]);}catch(e){}
if(!key)
return null;var off,len;off=0;len=this.lengthDecode(key,off);if(len<=0)
return null;var type=key.substr(off+4,len);if(type!==parts[2])
return null;off+=4+len;var len1=off<key.length?this.lengthDecode(key,off):0;if(len1<=0)
return null;var curve=null;if(type.indexOf('ecdsa-sha2-')===0){curve=key.substr(off+4,len1);if(!len1||type.substr(11)!==curve)
return null;type='ecdsa-sha2';curve=curve.replace(/^nistp(\d+)$/,'NIST P-$1');}
off+=4+len1;var len2=off<key.length?this.lengthDecode(key,off):0;if(len2<0)
return null;if(len1&1)
len1--;if(len2&1)
len2--;var comment=(parts[4]||'').trim(),fprint=parts[3].length>68?parts[3].substr(0,33)+'…'+parts[3].substr(-34):parts[3];var options=null;(parts[1]||'').trim().replace(/(?:^|,)([^ =,]+)(?:=(?:([^ ",]+)|"((?:[^"\\]|\\.)*)"))?/g,function(m,k,p,q){options=options||{};if(options.hasOwnProperty(k))
options[k]+=','+(q||p||true);else
options[k]=(q||p||true);});switch(type)
{case'ssh-rsa':return{type:'RSA',bits:len2*8,comment:comment,options:options,fprint:fprint,src:s};case'ssh-dss':return{type:'DSA',bits:len1*8,comment:comment,options:options,fprint:fprint,src:s};case'ssh-ed25519':return{type:'EdDSA',curve:'Curve25519',comment:comment,options:options,fprint:fprint,src:s};case'ecdsa-sha2':return{type:'ECDSA',curve:curve,comment:comment,options:options,fprint:fprint,src:s};case'sk-ecdsa-sha2-nistp256@openssh.com':return{type:'ECDSA-SK',curve:'NIST P-256',comment:comment,options:options,fprint:fprint,src:s};case'sk-ssh-ed25519@openssh.com':return{type:'EdDSA-SK',curve:'Curve25519',comment:comment,options:options,fprint:fprint,src:s};default:return null;}}});function handleWindowDragDropIgnore(ev){ev.preventDefault()}

/* ===== sshkeys-plus: table layout (decoder above is the stock one) ===== */
const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

const KEYFILE = '/etc/dropbear/authorized_keys';

return view.extend({
	load() {
		return L.resolveDefault(fs.lines(KEYFILE), []);
	},

	/* raw lines are kept as they are (comments / unknown lines are never dropped on save) */
	save(lines) {
		return fs.write(KEYFILE, lines.filter(l => l.trim() != '').join('\n') + '\n', 384)
			.then(() => fs.lines(KEYFILE))
			.then(l => { this.lines = l; this.redraw(); })
			.catch(e => ui.addNotification(null, E('p', e.message), 'error'));
	},

	handleAdd(text) {
		const add = (text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && l[0] != '#');
		if (!add.length) return Promise.resolve();
		const bad = add.filter(l => !SSHPubkeyDecoder.decode(l));
		if (bad.length) {
			ui.addTimeLimitedNotification(null, E('p', _('Not a valid OpenSSH public key (RSA, ED25519 or ECDSA expected). Paste the contents of the .pub file, not the private key.')), 7000, 'warning');
			return Promise.resolve();
		}
		const have = this.lines.map(l => l.trim());
		const fresh = add.filter(l => !have.includes(l));
		if (!fresh.length) {
			ui.addTimeLimitedNotification(null, E('p', _('This key is already installed.')), 5000, 'info');
			return Promise.resolve();
		}
		this.input.value = '';
		return this.save(this.lines.concat(fresh));
	},

	handleRemove(line, k) {
		ui.showModal(_('Delete SSH key'), [
			E('p', _('Remove the key "%s"? Logins that use it will stop working immediately.').format(k.comment || _('Unnamed key'))),
			E('pre', { 'style': 'white-space:pre-wrap;word-break:break-all;font-size:.8em' }, line),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': ui.createHandlerFn(this, () => this.save(this.lines.filter(l => l !== line)).finally(ui.hideModal)) }, _('Delete key'))
			])
		]);
	},

	redraw() {
		const rows = [];
		let n = 0;
		for (const line of this.lines) {
			if (!line.trim() || line.trim()[0] == '#') continue;
			const k = SSHPubkeyDecoder.decode(line);
			n++;
			rows.push(E('tr', {}, k ? [
				E('td', {}, [ E('b', {}, k.comment || _('Unnamed key')), k.options ? E('div', { 'class': 'sk-sub' }, _('options: %s').format(Object.keys(k.options).sort().join(', '))) : '' ]),
				E('td', {}, [ E('span', { 'class': 'sk-tag' }, k.type), E('div', { 'class': 'sk-sub' }, k.curve || _('%d bit').format(k.bits)) ]),
				E('td', { 'class': 'sk-key', 'title': line }, k.fprint),
				E('td', { 'class': 'sk-act' }, E('button', { 'class': 'btn cbi-button cbi-button-negative', 'disabled': isReadonlyView, 'click': ui.createHandlerFn(this, 'handleRemove', line, k) }, _('Delete')))
			] : [
				E('td', { 'colspan': 3, 'class': 'sk-sub' }, _('Unrecognized line (kept as is): %s').format(line.slice(0, 80))),
				E('td', { 'class': 'sk-act' }, E('button', { 'class': 'btn cbi-button cbi-button-negative', 'disabled': isReadonlyView, 'click': ui.createHandlerFn(this, 'handleRemove', line, {}) }, _('Delete')))
			]));
		}
		this.countEl.textContent = n == 1 ? _('1 key') : _('%d keys').format(n);
		this.listEl.replaceChildren(rows.length
			? E('table', { 'class': 'sk-table' }, [
				E('thead', {}, E('tr', {}, [ E('th', {}, _('Name')), E('th', {}, _('Type')), E('th', {}, _('Key')), E('th', {}, '') ])),
				E('tbody', {}, rows)
			])
			: E('div', { 'class': 'sk-empty' }, _('No SSH key installed yet – logins use the root password.')));
	},

	render(lines) {
		this.lines = lines || [];
		this.countEl = E('span', { 'class': 'sk-count' });
		this.listEl = E('div', { 'class': 'sk-box' });
		this.input = E('textarea', {
			'class': 'cbi-input-textarea sk-input', 'rows': 2, 'disabled': isReadonlyView,
			'placeholder': _('Paste a public key (one line starting with ssh-ed25519, ssh-rsa or ecdsa-sha2-…) or drop a .pub file here')
		});
		this.input.addEventListener('keydown', ev => { if (ev.key == 'Enter' && !ev.shiftKey) { ev.preventDefault(); this.handleAdd(this.input.value); } });
		const drop = E('div', { 'class': 'sk-add' }, [
			this.input,
			E('button', { 'class': 'btn cbi-button cbi-button-add', 'disabled': isReadonlyView, 'click': ui.createHandlerFn(this, () => this.handleAdd(this.input.value)) }, _('Add key'))
		]);
		if (!isReadonlyView) {
			drop.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('over'); });
			drop.addEventListener('dragleave', () => drop.classList.remove('over'));
			drop.addEventListener('drop', ev => {
				ev.preventDefault(); drop.classList.remove('over');
				const f = ev.dataTransfer.files[0];
				if (f) { const r = new FileReader(); r.onload = e => this.handleAdd(e.target.result); r.readAsText(f); }
			});
		}
		window.addEventListener('dragover', handleWindowDragDropIgnore);
		window.addEventListener('drop', handleWindowDragDropIgnore);
		const page = E('div', { 'class': 'sk' }, [
			E('style', {}, `
.sk-descr { color: var(--text-2, inherit); margin: .2em 0 .9em; }
.sk-head { display: flex; align-items: baseline; gap: .8em; margin: 0 0 .5em; }
.sk-head h3 { margin: 0; }
.sk-count { color: var(--text-3, #888); font-size: .85em; }
.sk-box { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; overflow: auto; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1.2em; }
table.sk-table { width: 100%; border-collapse: collapse; margin: 0; }
table.sk-table th { position: static; height: auto; background: var(--s1, rgba(127,127,127,.08)); color: var(--text-3, #888); font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .5em .8em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
table.sk-table td { padding: .6em .8em; border-top: 1px solid var(--line, rgba(127,127,127,.25)); vertical-align: middle; }
table.sk-table tbody tr:first-child td { border-top: 0; }
.sk-sub { font-size: .8em; color: var(--text-3, #888); }
.sk-tag { font-size: .8em; padding: .05em .6em; border-radius: 999px; background: color-mix(in srgb, var(--info, #3b82f6) 16%, transparent); color: var(--info, #3b82f6); }
.sk-key { font-family: var(--v-mono, monospace); font-size: .8em; color: var(--text-2, inherit); word-break: break-all; }
.sk-act { width: 1%; white-space: nowrap; text-align: right; }
.sk-empty { padding: 1.4em; text-align: center; color: var(--text-3, #888); }
.sk-add { display: flex; gap: .6em; align-items: stretch; border: 1px dashed var(--line-2, rgba(127,127,127,.4)); border-radius: 8px; padding: .7em; }
.sk-add.over { border-color: var(--info, #3b82f6); background: color-mix(in srgb, var(--info, #3b82f6) 8%, transparent); }
.sk-input { flex: 1; font-family: var(--v-mono, monospace); font-size: .85em; resize: vertical; min-height: 3.2em; }
`),
			E('h2', {}, _('SSH Keys')),
			E('p', { 'class': 'sk-descr' }, _('Public keys let you log in over SSH without the root password (stored in /etc/dropbear/authorized_keys). Hover a key to see it in full.')),
			E('div', { 'class': 'sk-head' }, [ E('h3', {}, _('Installed keys')), this.countEl ]),
			this.listEl,
			E('div', { 'class': 'sk-head' }, [ E('h3', {}, _('Add a key')) ]),
			drop
		]);
		this.redraw();
		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
