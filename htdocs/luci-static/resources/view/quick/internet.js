'use strict';
'require view';
'require rpc';
'require uci';
'require ui';
'require fs';
'require poll';
'require dom';

// Quick Setup → Internet: status of the interface that really carries the Internet (not just "wan"),
// reconnect, and the PPPoE login of that interface. Saved with the normal LuCI apply (rollback).

var callIfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { 'interface': [] } });
var QS_CSS = ".qs-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.qs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; margin-top: 14px; }\n.qs-card { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 12px; padding: 14px 16px; background: var(--s1, transparent); }\n.qs-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }\n.qs-title { font-weight: 600; }\n.qs-link { font-size: .85em; }\n.qs-sub { color: var(--text-3, #888); font-size: .82em; }\n.qs-k { color: var(--text-2, #999); }\n.qs-kv { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: .9em; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-kv .qs-v { text-align: right; overflow-wrap: anywhere; }\n.qs-state { display: flex; align-items: center; gap: 8px; font-size: 1.25em; font-weight: 600; }\n.qs-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--err, #e5534b); }\n.qs-state.ok .qs-dot { background: var(--ok, #3fb950); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok, #3fb950) 20%, transparent); }\n.qs-state.bad { color: var(--err, #e5534b); }\n.qs-rates { display: flex; gap: 32px; margin: 12px 0; }\n.qs-rates > div { display: flex; flex-direction: column; }\n.qs-rates b { font-size: 1.4em; font-variant-numeric: tabular-nums; }\n.qs-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); column-gap: 28px; }\n.qs-big { font-size: 2em; font-weight: 600; margin-bottom: 6px; }\n.qs-ap { padding: 6px 0; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-ap:first-child { border-top: 0; }\n.qs-off { opacity: .55; }\n.qs-section { padding: 12px 16px; }\n.qs-bad { color: var(--err, #e5534b); }\n.qs-warn { color: var(--warn, #d29922); }\n.qs-note { margin: 10px 0; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.qs-qr { display: inline-block; background: #fff; padding: 10px; border-radius: 8px; }\n.qs-qr svg { display: block; width: 180px; height: 180px; }\n.qs-pw { display: flex; gap: 6px; }\n.qs-pw input { flex: 1; min-width: 0; }\n.qs-actions { margin-top: 10px; display: flex; justify-content: flex-end; }\n.qs-card .cbi-value { padding-left: 0; padding-right: 0; }";

function fmtDur(s) {
	s = Math.max(0, Math.floor(s || 0));
	var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return d ? _('%dd %dh %dm').format(d, h, m) : h ? _('%dh %dm').format(h, m) : _('%dm').format(m);
}

return view.extend({
	load: function() {
		return Promise.all([uci.load('network'), L.resolveDefault(callIfaces(), [])]);
	},

	// uplink = interface with the default route; when down, the first enabled PPPoE/DHCP interface that is not lan
	qsPick: function(ifs) {
		var up = null;
		ifs.forEach(function(i) {
			if (up || !i.up) return;
			(i.route || []).forEach(function(r) { if (r.target == '0.0.0.0' && r.mask == 0) up = i.interface; });
		});
		if (up) return up;
		var c = (uci.sections('network', 'interface') || []).filter(function(s) {
			return /^(pppoe|dhcp|static)$/.test(s.proto) && s.auto != '0' && s['.name'] != 'lan' && s['.name'] != 'loopback' && (s.proto != 'static' || s.gateway);
		});
		return c.length ? c[0]['.name'] : null;
	},

	render: function(data) {
		var self = this;
		if (!document.getElementById('quick-setup-style')) document.head.appendChild(E('style', { 'id': 'quick-setup-style' }, QS_CSS));
		this.iface = this.qsPick(data[1] || []);
		this.statusBox = E('div', { 'class': 'qs-card' });
		this.qsStatus(data[1] || []);
		poll.add(function() { return L.resolveDefault(callIfaces(), []).then(function(l) { self.qsStatus(l); }); }, 5);
		return E('div', { 'class': 'qs-root' }, [
			E('h2', {}, _('Internet')),
			E('p', { 'class': 'qs-intro' }, [_('The connection that carries your Internet traffic. Other settings (VLAN, MTU, IPv6) are in'), ' ',
				E('a', { 'href': L.url('admin/network/network') }, _('Network → Interfaces')), '.']),
			this.statusBox,
			this.iface ? this.qsForm() : ''
		]);
	},

	qsStatus: function(ifs) {
		var self = this, i = ifs.filter(function(x) { return x.interface == self.iface; })[0];
		var kv = function(k, v) { return E('div', { 'class': 'qs-kv' }, [E('span', { 'class': 'qs-k' }, k), E('span', { 'class': 'qs-v' }, v)]); };
		if (!this.iface) { dom.content(this.statusBox, E('em', {}, _('No Internet interface found.'))); return; }
		var v4 = i && (i['ipv4-address'] || [])[0], gw = null;
		((i && i.route) || []).forEach(function(r) { if (r.target == '0.0.0.0' && r.mask == 0) gw = r.nexthop; });
		var up = i && i.up;
		dom.content(this.statusBox, [
			E('div', { 'class': 'qs-head' }, [
				E('div', { 'class': 'qs-state ' + (up ? 'ok' : 'bad') }, [E('span', { 'class': 'qs-dot' }), up ? _('Connected') : (i && i.pending ? _('Connecting…') : _('Not connected'))]),
				E('button', { 'class': 'btn cbi-button-action', 'disabled': L.hasViewPermission() ? null : true, 'click': function(ev) { self.qsReconnect(ev); } }, _('Reconnect'))
			]),
			kv(_('Interface'), this.iface + ' · ' + ((i && i.proto) || uci.get('network', this.iface, 'proto') || '?') + (i && i.l3_device ? ' · ' + i.l3_device : '')),
			kv(_('Connected for'), up ? fmtDur(i.uptime) : '—'),
			kv(_('Public IPv4'), v4 ? v4.address : '—'),
			kv(_('Gateway'), gw || '—'),
			kv(_('DNS'), i && (i['dns-server'] || []).length ? i['dns-server'].join(', ') : '—'),
			i && i.errors && i.errors.length ? kv(_('Last error'), E('span', { 'class': 'qs-bad' }, i.errors.map(function(e) { return e.code; }).join(', '))) : ''
		]);
	},

	qsReconnect: function(ev) {
		var self = this;
		ui.showModal(_('Reconnect %s?').format(this.iface), [
			E('p', {}, _('The Internet drops for about 10–30 seconds while the connection is redialled. The public IP address may change. Devices on the LAN stay connected to the router.')),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn cbi-button-action', 'click': function() {
					ui.hideModal();
					return fs.exec('/sbin/ifup', [self.iface]).then(function() {
						ui.addNotification(null, E('p', _('Reconnecting %s…').format(self.iface)), 'info');
					}).catch(function(e) { ui.addNotification(null, E('p', _('Reconnect failed: %s').format(e.message))); });
				} }, _('Reconnect'))
			])
		]);
	},

	qsForm: function() {
		var self = this, sid = this.iface, proto = uci.get('network', sid, 'proto');
		if (proto != 'pppoe')
			return E('div', { 'class': 'qs-card', 'style': 'margin-top:14px' }, [
				E('div', { 'class': 'qs-head' }, E('span', { 'class': 'qs-title' }, _('Login'))),
				E('p', { 'class': 'qs-sub' }, _('This connection uses %s: there is no login to set here.').format(proto))
			]);
		this.user = E('input', { 'class': 'cbi-input-text', 'type': 'text', 'value': uci.get('network', sid, 'username') || '', 'autocomplete': 'off' });
		this.pass = E('input', { 'class': 'cbi-input-password', 'type': 'password', 'value': uci.get('network', sid, 'password') || '', 'autocomplete': 'new-password' });
		var eye = E('button', { 'class': 'btn', 'type': 'button', 'title': _('Show / hide'), 'click': function() { self.pass.type = self.pass.type == 'password' ? 'text' : 'password'; } }, '👁');
		var row = function(label, field) { return E('div', { 'class': 'cbi-value' }, [E('label', { 'class': 'cbi-value-title' }, label), E('div', { 'class': 'cbi-value-field' }, field)]); };
		return E('div', { 'class': 'qs-card', 'style': 'margin-top:14px' }, [
			E('div', { 'class': 'qs-head' }, E('span', { 'class': 'qs-title' }, _('PPPoE login (%s)').format(sid))),
			row(_('Username'), this.user),
			row(_('Password'), E('div', { 'class': 'qs-pw' }, [this.pass, eye])),
			E('div', { 'class': 'qs-note' }, _('Only change these when your provider gives you a new account. A wrong login cuts the Internet, and rollback does not catch it (the router stays reachable): check the status above after Save & Apply.'))
		]);
	},

	handleSave: function() {
		if (!this.user) return Promise.resolve();
		var sid = this.iface, u = this.user.value.trim(), p = this.pass.value;
		if (!u || !p) {
			ui.addNotification(null, E('p', _('Not saved: username and password must not be empty.')));
			return Promise.reject(new Error('invalid'));
		}
		if (u !== (uci.get('network', sid, 'username') || '')) uci.set('network', sid, 'username', u);
		if (p !== (uci.get('network', sid, 'password') || '')) uci.set('network', sid, 'password', p);
		return uci.save();
	},

	handleSaveApply: function(ev, mode) {
		return this.handleSave().then(function() { return ui.changes.apply(mode == '0'); }).catch(function() {});
	},

	handleReset: null
});
