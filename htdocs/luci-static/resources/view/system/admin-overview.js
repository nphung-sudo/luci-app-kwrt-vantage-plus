'use strict';
'require view';
'require fs';
'require uci';

const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();

/* admin-overview: read-only "who can log in, from where" summary for System → Administration.
 * Reads uci dropbear / firewall / nginx and /etc/dropbear/authorized_keys. Changes nothing. */

function on(v, dflt) {
	if (v == null || v === '') return dflt;
	return [ '1', 'on', 'yes', 'true', 'enabled' ].includes(('' + v).toLowerCase());
}

function ports(v) {
	return (Array.isArray(v) ? v : ('' + (v || '')).split(/[\s,]+/)).filter(Boolean);
}

function portMatch(list, p) {
	if (!list.length) return true; /* rule without port = any port */
	return list.some(x => {
		const m = ('' + x).match(/^(\d+)(?:[-:](\d+))?$/);
		return m && p >= +m[1] && p <= +(m[2] || m[1]);
	});
}

return view.extend({
	load() {
		return Promise.all([
			uci.load('dropbear'),
			uci.load('firewall'),
			L.resolveDefault(uci.load('nginx'), null),
			L.resolveDefault(fs.read('/etc/dropbear/authorized_keys'), '')
		]);
	},

	/* Can a packet from zone `zone` reach the router itself on TCP port `p`? */
	reach(zone, p) {
		const z = uci.sections('firewall', 'zone').find(s => s.name == zone);
		if (!z) return null;
		for (const r of uci.sections('firewall', 'rule')) {
			if (r.enabled == '0' || r.src != zone || r.dest) continue;
			if (r.proto && !/tcp|all/i.test([].concat(r.proto).join(' '))) continue;
			if (!portMatch(ports(r.dest_port), p)) continue;
			if (r.target == 'ACCEPT') return [ true, _('allowed by rule "%s"').format(r.name || r['.name']) ];
			if (r.target == 'REJECT' || r.target == 'DROP') return [ false, _('blocked by rule "%s"').format(r.name || r['.name']) ];
		}
		const pol = (z.input || 'REJECT').toUpperCase();
		return pol == 'ACCEPT' ? [ true, _('zone accepts all input') ] : [ false, _('zone input policy: %s').format(pol) ];
	},

	cell(res) {
		if (!res) return E('td', { 'class': 'ao-dim' }, '–');
		return E('td', { 'title': res[1] }, E('span', { 'class': 'ao-pill ' + (res[0] ? 'open' : 'closed') }, res[0] ? _('reachable') : _('blocked')));
	},

	row(label, value, note) {
		return E('div', { 'class': 'ao-kv' }, [ E('span', {}, label), E('b', {}, value), note ? E('small', {}, note) : '' ]);
	},

	render([ , , nginx, keysTxt ]) {
		const db = uci.sections('dropbear', 'dropbear')[0] || {};
		const sshPort = +(db.Port || 22);
		const pwAuth = on(db.PasswordAuth, true), rootPw = on(db.RootPasswordAuth, true);
		const keys = (keysTxt || '').split('\n').map(l => l.trim()).filter(l => l && l[0] != '#');
		const keyInfo = keys.map(k => { const f = k.split(/\s+/); return [ f[0].replace(/^ssh-/, ''), f.slice(2).join(' ') || _('(no comment)') ]; });

		let httpsOn = false, httpOn = false;
		if (nginx) {
			for (const s of uci.sections('nginx', 'server'))
				for (const l of [].concat(s.listen || []))
					if (/\b443\b/.test(l)) httpsOn = true; else if (/\b80\b/.test(l)) httpOn = true;
		}

		const zones = uci.sections('firewall', 'zone').map(z => z.name);
		const zoneDesc = { lan: _('home network'), iot: _('IoT network'), wan: _('Internet'), tailscale: _('Tailscale VPN') };

		const tips = [];
		if (pwAuth && keys.length)
			tips.push([ 'warn', _('SSH still accepts passwords although %d key(s) are installed. Turning off "Password authentication" in SSH Access stops password guessing; keep a working key first.').format(keys.length), 'admin/system/admin/dropbear' ]);
		if (!keys.length)
			tips.push([ 'info', _('No SSH key is installed – SSH logins use the root password.'), 'admin/system/admin/sshkeys' ]);
		const wanSsh = this.reach('wan', sshPort), wanWeb = this.reach('wan', 443);
		if ((wanSsh && wanSsh[0]) || (wanWeb && wanWeb[0]))
			tips.push([ 'bad', _('SSH or the web interface is reachable from the Internet (WAN). Make sure this is intended.'), 'admin/network/firewall' ]);
		else
			tips.push([ 'ok', _('Neither SSH nor the web interface is reachable from the Internet.'), null ]);
		if (httpOn)
			tips.push([ 'info', _('The web interface is also served over plain HTTP (port 80) without redirect to HTTPS. Inside the home network this is common; passwords are sent unencrypted though.'), null ]);

		return E('div', { 'class': 'ao' }, [
			E('style', {}, `
.ao { --ao-ok: var(--ok, #2da44e); --ao-err: var(--err, #e5534b); --ao-warn: var(--warn, #d29922); --ao-info: var(--info, #3b82f6);
	--ao-line: var(--line, rgba(127,127,127,.25)); --ao-surface: var(--s2, rgba(127,127,127,.05)); --ao-head: var(--s1, rgba(127,127,127,.08)); --ao-muted: var(--text-3, #888); }
.ao-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.ao-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: .8em; margin-bottom: 1em; }
.ao-card { background: var(--ao-surface); border: 1px solid var(--ao-line); border-radius: 8px; padding: .8em 1em; }
.ao-card h4 { margin: 0 0 .6em; font-size: .78em; text-transform: uppercase; letter-spacing: .05em; color: var(--ao-muted); display: flex; justify-content: space-between; }
.ao-card h4 a { text-transform: none; letter-spacing: 0; font-weight: normal; color: var(--ao-info); }
.ao-kv { display: grid; grid-template-columns: 11em 1fr; gap: .1em .8em; padding: .25em 0; border-top: 1px solid var(--ao-line); }
.ao-kv:first-of-type { border-top: 0; }
.ao-kv > span { color: var(--ao-muted); font-size: .9em; }
.ao-kv small { grid-column: 2; color: var(--ao-muted); font-size: .8em; }
.ao-yes { color: var(--ao-ok); } .ao-no { color: var(--ao-muted); } .ao-warn { color: var(--ao-warn); }
table.ao-table { width: 100%; border-collapse: collapse; }
table.ao-table th { position: static; height: auto; background: var(--ao-head); color: var(--ao-muted); font-size: .72em; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: .45em .7em; }
table.ao-table td { padding: .45em .7em; border-top: 1px solid var(--ao-line); }
.ao-pill { font-size: .8em; padding: .05em .65em; border-radius: 999px; cursor: help; }
.ao-pill.open { background: color-mix(in srgb, var(--ao-ok) 16%, transparent); color: var(--ao-ok); }
.ao-pill.closed { background: color-mix(in srgb, var(--ao-muted) 18%, transparent); color: var(--ao-muted); }
.ao-dim { color: var(--ao-muted); }
.ao-tips { display: grid; gap: .5em; }
.ao-tip { border: 1px solid var(--ao-line); border-left: 4px solid var(--ao-info); border-radius: 6px; padding: .55em .8em; background: var(--ao-surface); display: flex; gap: 1em; align-items: center; justify-content: space-between; }
.ao-tip.ok { border-left-color: var(--ao-ok); } .ao-tip.warn { border-left-color: var(--ao-warn); } .ao-tip.bad { border-left-color: var(--ao-err); }
.ao-tip a { white-space: nowrap; color: var(--ao-info); }
.ao-key { font-family: var(--v-mono, monospace); font-size: .85em; }
`),
			E('h2', {}, _('Administration')),
			E('p', { 'class': 'ao-descr' }, _('Who can log in to the router, how, and from which network. This page only reads the settings; change them in the tabs above.')),
			E('div', { 'class': 'ao-grid' }, [
				E('div', { 'class': 'ao-card' }, [
					E('h4', {}, [ _('SSH (command line)'), E('a', { 'href': L.url('admin/system/admin/dropbear') }, _('SSH Access →')) ]),
					this.row(_('Port'), '' + sshPort),
					this.row(_('Listens on'), db.Interface ? _('interface "%s"').format(db.Interface) : _('all interfaces')),
					this.row(_('Login with key'), E('span', { 'class': keys.length ? 'ao-yes' : 'ao-no' }, keys.length ? _('%d key(s) installed').format(keys.length) : _('no key'))),
					this.row(_('Login with password'), E('span', { 'class': pwAuth ? 'ao-warn' : 'ao-yes' }, pwAuth ? _('allowed') : _('disabled'))),
					this.row(_('Root with password'), E('span', { 'class': rootPw ? 'ao-warn' : 'ao-yes' }, rootPw ? _('allowed') : _('disabled')))
				]),
				E('div', { 'class': 'ao-card' }, [
					E('h4', {}, [ _('Web interface (LuCI)'), E('a', { 'href': L.url('admin/system/admin/password') }, _('Router Password →')) ]),
					this.row(_('Web server'), nginx ? 'nginx' : 'uhttpd', nginx ? _('the "HTTP(S) Access" (uhttpd) settings are not used and that tab is hidden') : ''),
					this.row(_('HTTPS'), E('span', { 'class': httpsOn ? 'ao-yes' : 'ao-no' }, httpsOn ? _('port 443 (self-signed certificate)') : _('off'))),
					this.row(_('HTTP'), E('span', { 'class': httpOn ? 'ao-warn' : 'ao-yes' }, httpOn ? _('port 80, no redirect to HTTPS') : _('off'))),
					this.row(_('User'), 'root', _('LuCI and SSH share the root password'))
				]),
				E('div', { 'class': 'ao-card' }, [
					E('h4', {}, [ _('SSH keys'), E('a', { 'href': L.url('admin/system/admin/sshkeys') }, _('SSH Keys →')) ]),
					keyInfo.length ? keyInfo.map(([ t, c ]) => this.row(t, E('span', { 'class': 'ao-key' }, c))) : E('p', { 'class': 'ao-dim' }, _('No authorized keys'))
				])
			]),
			E('div', { 'class': 'ao-card', 'style': 'margin-bottom:1em' }, [
				E('h4', {}, [ _('Reachable from'), E('a', { 'href': L.url('admin/network/firewall') }, _('Firewall →')) ]),
				E('table', { 'class': 'ao-table' }, [
					E('thead', {}, E('tr', {}, [ E('th', {}, _('Network (firewall zone)')), E('th', {}, _('SSH (%d)').format(sshPort)), E('th', {}, _('Web HTTPS (443)')), E('th', {}, _('Web HTTP (80)')) ])),
					E('tbody', {}, zones.map(z => E('tr', {}, [
						E('td', {}, [ E('b', {}, z), zoneDesc[z] ? E('span', { 'class': 'ao-dim' }, ' · ' + zoneDesc[z]) : '' ]),
						this.cell(this.reach(z, sshPort)),
						this.cell(httpsOn ? this.reach(z, 443) : null),
						this.cell(httpOn ? this.reach(z, 80) : null)
					])))
				]),
				E('p', { 'class': 'ao-dim', 'style': 'font-size:.8em;margin:.5em 0 0' }, _('Based on firewall zone input policies and enabled traffic rules (hover for the reason). Port forwards and custom nftables rules are not considered.'))
			]),
			E('div', { 'class': 'ao-tips' }, tips.map(([ cls, text, link ]) => E('div', { 'class': 'ao-tip ' + cls }, [
				E('span', {}, text), link ? E('a', { 'href': L.url(link) }, _('Open →')) : ''
			])))
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
