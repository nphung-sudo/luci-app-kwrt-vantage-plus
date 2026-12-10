'use strict';
'require view';
'require form';
'require fs';
'require rpc';
'require tools.widgets as widgets';

/* dropbear-plus: SSH Access with a status header and clearer labels.
 * Same uci options and semantics as the stock view (system/dropbear); only one instance is shown/edited. */

const callServiceList = rpc.declare({ object: 'service', method: 'list', params: [ 'name' ], expect: { '': {} } });

return view.extend({
	load() {
		return Promise.all([
			L.resolveDefault(fs.lines('/etc/dropbear/authorized_keys'), []),
			L.resolveDefault(callServiceList('dropbear'), {})
		]);
	},

	render([ keyLines, svc ]) {
		const keys = (keyLines || []).filter(l => /^\s*[^#\s]/.test(l)).length;
		const inst = svc?.dropbear?.instances || {};
		const running = Object.values(inst).some(i => i.running);

		let m, s, o;
		m = new form.Map('dropbear');
		s = m.section(form.TypedSection, 'dropbear');
		s.anonymous = true;
		s.addremove = false;

		s.tab('listen', _('Where SSH listens'));
		s.tab('login', _('How users log in'));

		o = s.taboption('listen', form.Flag, 'enable', _('SSH server'), _('Turn the SSH server on or off.'));
		o.default = o.enabled;

		o = s.taboption('listen', form.Value, 'Port', _('Port'), _('TCP port, normally 22.'));
		o.datatype = 'port';
		o.placeholder = 22;

		o = s.taboption('listen', form.Flag, '_direct', _('Strict interface binding'),
			_('Off: listen on the addresses of the interface below (or everywhere if none is chosen). On: bind to the interface itself, so SSH is only reachable through it.'));
		o.default = o.disabled;

		o = s.taboption('listen', widgets.NetworkSelect, 'DirectInterface', _('Interface'), _('Only this interface. Leave empty for all interfaces.'));
		o.nocreate = true;
		o.depends('_direct', '1');

		o = s.taboption('listen', widgets.NetworkSelect, 'Interface', _('Interface'), _('Listen on up to 10 addresses of this interface. Leave empty for all interfaces. The firewall still decides which networks may connect.'));
		o.nocreate = true;
		o.depends('_direct', '0');

		o = s.taboption('login', form.Flag, 'PasswordAuth', _('Password login'),
			keys ? _('Off = only SSH keys work (%d key installed). Recommended once your key login works.').format(keys)
			     : _('Off = only SSH keys work. No key is installed yet – add one under SSH Keys before turning this off.'));
		o.enabled = 'on';
		o.disabled = 'off';
		o.default = o.enabled;
		o.rmempty = false;

		o = s.taboption('login', form.Flag, 'RootPasswordAuth', _('Root password login'), _('Allow the <em>root</em> user to log in with the password (only matters while password login is on).'));
		o.enabled = 'on';
		o.disabled = 'off';
		o.default = o.enabled;

		o = s.taboption('login', form.Flag, 'GatewayPorts', _('Gateway ports'), _('Advanced: let other hosts connect to ports forwarded with <code>ssh -R</code>. Leave off unless you need it.'));
		o.enabled = 'on';
		o.disabled = 'off';
		o.default = o.disabled;

		return m.render().then(node => {
			const sec = uci_first();
			const pw = sec ? sec.PasswordAuth != 'off' : true;
			return E('div', { 'class': 'sp' }, [
				E('style', {}, `
.sp-head { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: .7em; margin: .2em 0 1em; }
.sp-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; }
.sp-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.sp-card b { font-size: 1.1em; }
.sp-card.ok b { color: var(--ok, #2da44e); } .sp-card.warn b { color: var(--warn, #d29922); } .sp-card.bad b { color: var(--err, #e5534b); }
.sp-card a { font-size: .8em; margin-left: .5em; }
.sp .cbi-section > h3:empty { display: none; }
`),
				E('p', { 'class': 'cbi-map-descr' }, _('The SSH server (Dropbear) gives command-line access to the router and SCP/SFTP file transfer. Which networks may connect is decided by the firewall – see Administration → Overview.')),
				E('div', { 'class': 'sp-head' }, [
					E('div', { 'class': 'sp-card ' + (running ? 'ok' : 'bad') }, [ E('small', {}, _('Status')), E('b', {}, running ? _('Running') : _('Not running')) ]),
					E('div', { 'class': 'sp-card ' + (keys ? 'ok' : 'warn') }, [ E('small', {}, _('SSH keys')), E('b', {}, keys ? _('%d installed').format(keys) : _('none')),
						E('a', { 'href': L.url('admin/system/admin/sshkeys') }, _('Manage →')) ]),
					E('div', { 'class': 'sp-card ' + (pw ? (keys ? 'warn' : '') : 'ok') }, [ E('small', {}, _('Password login')), E('b', {}, pw ? _('allowed') : _('keys only')) ])
				]),
				node
			]);

			function uci_first() {
				try { return m.data.sections('dropbear', 'dropbear')[0]; } catch (e) { return null; }
			}
		});
	}
});
