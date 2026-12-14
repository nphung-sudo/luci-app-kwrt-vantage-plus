'use strict';
'require view';
'require rpc';
'require uci';
'require ui';
'require dom';
'require uqr';

// Quick Setup → Wi-Fi: each access point on its own (name, password, security, hidden, on/off) with a QR code to join.
// Changes go through the normal LuCI apply with rollback.

var callWifi = rpc.declare({ object: 'luci-rpc', method: 'getWirelessDevices', expect: { '': {} } });
var callAssoc = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: ['device'], expect: { results: [] } });

var QS_CSS = ".qs-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.qs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; margin-top: 14px; }\n.qs-card { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 12px; padding: 14px 16px; background: var(--s1, transparent); }\n.qs-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }\n.qs-title { font-weight: 600; }\n.qs-link { font-size: .85em; }\n.qs-sub { color: var(--text-3, #888); font-size: .82em; }\n.qs-k { color: var(--text-2, #999); }\n.qs-kv { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: .9em; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-kv .qs-v { text-align: right; overflow-wrap: anywhere; }\n.qs-state { display: flex; align-items: center; gap: 8px; font-size: 1.25em; font-weight: 600; }\n.qs-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--err, #e5534b); }\n.qs-state.ok .qs-dot { background: var(--ok, #3fb950); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok, #3fb950) 20%, transparent); }\n.qs-state.bad { color: var(--err, #e5534b); }\n.qs-rates { display: flex; gap: 32px; margin: 12px 0; }\n.qs-rates > div { display: flex; flex-direction: column; }\n.qs-rates b { font-size: 1.4em; font-variant-numeric: tabular-nums; }\n.qs-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); column-gap: 28px; }\n.qs-big { font-size: 2em; font-weight: 600; margin-bottom: 6px; }\n.qs-ap { padding: 6px 0; border-top: 1px solid var(--line, rgba(127,127,127,.12)); }\n.qs-ap:first-child { border-top: 0; }\n.qs-off { opacity: .55; }\n.qs-section { padding: 12px 16px; }\n.qs-bad { color: var(--err, #e5534b); }\n.qs-warn { color: var(--warn, #d29922); }\n.qs-note { margin: 10px 0; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.qs-qr { display: inline-block; background: #fff; padding: 10px; border-radius: 8px; }\n.qs-qr svg { display: block; width: 180px; height: 180px; }\n.qs-pw { display: flex; gap: 6px; }\n.qs-pw input { flex: 1; min-width: 0; }\n.qs-actions { margin-top: 10px; display: flex; justify-content: flex-end; }\n.qs-card .cbi-value { padding-left: 0; padding-right: 0; }";
var ENC = [
	['sae-mixed', _('WPA2/WPA3 (recommended)')],
	['psk2', _('WPA2')],
	['sae', _('WPA3 only')],
	['none', _('Open (no password)')]
];

function bandOf(dev) {
	var b = uci.get('wireless', dev, 'band');
	return b == '2g' ? '2.4 GHz' : b == '5g' ? '5 GHz' : b == '6g' ? '6 GHz' : dev;
}
// same payload as the stock Wireless page (password percent-encoded), SSID escaped for ; , : \ "
function wifiQR(ssid, enc, key, hidden) {
	var pct = function(s) {
		var out = '';
		new TextEncoder().encode(s).forEach(function(b) {
			out += ((b >= 0x20 && b <= 0x3A) || (b >= 0x3C && b <= 0x7E)) ? String.fromCharCode(b) : '%' + b.toString(16).toUpperCase().padStart(2, '0');
		});
		return out;
	};
	var open = enc == 'none' || !key;
	return 'WIFI:' + (open ? 'T:nopass;' : 'T:WPA;') + (enc == 'sae' ? 'R:0;' : '') + 'S:' + ssid.replace(/([\\;,:"])/g, '\\$1') + ';' +
		(hidden ? 'H:true;' : '') + (open ? '' : 'P:' + pct(key) + ';') + ';';
}

return view.extend({
	load: function() {
		return Promise.all([uci.load('wireless'), L.resolveDefault(callWifi(), {})]);
	},

	qsAps: function() {
		return (uci.sections('wireless', 'wifi-iface') || []).filter(function(s) { return (s.mode || 'ap') == 'ap'; });
	},

	render: function(data) {
		var self = this, live = data[1] || {}, ifname = {};
		if (!document.getElementById('quick-setup-style')) document.head.appendChild(E('style', { 'id': 'quick-setup-style' }, QS_CSS));
		Object.keys(live).forEach(function(r) { (live[r].interfaces || []).forEach(function(i) { ifname[i.section] = { ifname: i.ifname, ch: i.iwinfo && i.iwinfo.channel }; }); });
		this.forms = {};
		var cards = this.qsAps().map(function(s) { return self.qsCard(s, ifname[s['.name']] || {}); });
		window.setTimeout(function() { self.qsCounts(ifname); }, 0);
		return E('div', { 'class': 'qs-root' }, [
			E('h2', {}, _('Wi-Fi')),
			E('p', { 'class': 'qs-intro' }, [_('Each Wi-Fi network on its own. Save & Apply uses the normal LuCI apply: if the router becomes unreachable, the change is rolled back after 90 s. More options in'), ' ',
				E('a', { 'href': L.url('admin/network/wireless') }, _('Network → Wireless')), '.']),
			cards.length ? E('div', { 'class': 'qs-grid' }, cards) : E('em', {}, _('No Wi-Fi network is set up.'))
		]);
	},

	qsCounts: function(ifname) {
		var self = this;
		Object.keys(this.forms).forEach(function(sid) {
			var f = self.forms[sid], dev = (ifname[sid] || {}).ifname;
			if (!dev) { f.count.textContent = _('not running'); return; }
			L.resolveDefault(callAssoc(dev), []).then(function(l) { f.count.textContent = _('%d connected').format(l.length); });
		});
	},

	qsCard: function(s, live) {
		var self = this, sid = s['.name'], dev = s.device, radioOff = uci.get('wireless', dev, 'disabled') == '1';
		var on = E('input', { 'type': 'checkbox', 'checked': (s.disabled != '1' && !radioOff) ? '' : null });
		var ssid = E('input', { 'class': 'cbi-input-text', 'type': 'text', 'value': s.ssid || '', 'maxlength': 32 });
		var key = E('input', { 'class': 'cbi-input-password', 'type': 'password', 'value': s.key || '', 'autocomplete': 'new-password' });
		var eye = E('button', { 'class': 'btn', 'type': 'button', 'title': _('Show / hide'), 'click': function() { key.type = key.type == 'password' ? 'text' : 'password'; } }, '👁');
		var encs = ENC.slice();
		if (s.encryption && !encs.some(function(e) { return e[0] == s.encryption; })) encs.push([s.encryption, _('%s (current)').format(s.encryption)]);
		var enc = E('select', { 'class': 'cbi-input-select' }, encs.map(function(e) { return E('option', { 'value': e[0], 'selected': e[0] == (s.encryption || 'none') ? '' : null }, e[1]); }));
		var hidden = E('input', { 'type': 'checkbox', 'checked': s.hidden == '1' ? '' : null });
		var msg = E('div', {});
		var count = E('span', { 'class': 'qs-sub' }, '…');
		var row = function(label, field) { return E('div', { 'class': 'cbi-value' }, [E('label', { 'class': 'cbi-value-title' }, label), E('div', { 'class': 'cbi-value-field' }, field)]); };
		var f = { sid: sid, dev: dev, s: s, on: on, ssid: ssid, key: key, enc: enc, hidden: hidden, msg: msg, count: count, radioOff: radioOff };
		this.forms[sid] = f;
		var card = E('div', { 'class': 'qs-card' }, [
			E('div', { 'class': 'qs-head' }, [
				E('span', {}, [E('span', { 'class': 'qs-title' }, bandOf(dev)), ' ', E('span', { 'class': 'qs-sub' }, (live.ch ? _('channel %d').format(live.ch) + ' · ' : '') + (s.network ? _('network %s').format(s.network) + ' · ' : '')), count]),
				E('label', { 'class': 'qs-sub' }, [on, ' ', _('On')])
			]),
			row(_('Name (SSID)'), ssid),
			row(_('Password'), E('div', { 'class': 'qs-pw' }, [key, eye])),
			row(_('Security'), enc),
			row(_('Hidden'), E('label', {}, [hidden, ' ', _('do not broadcast the name')])),
			msg,
			E('div', { 'class': 'qs-actions' }, [
				E('button', { 'class': 'btn cbi-button-action', 'type': 'button', 'click': function() { self.qsShowQR(f); } }, _('QR code to join'))
			])
		]);
		card.addEventListener('input', function() { self.qsCheck(f); });
		card.addEventListener('change', function() { self.qsCheck(f); });
		this.qsCheck(f);
		return card;
	},

	qsCheck: function(f) {
		var notes = [], err = null, e = f.enc.value, k = f.key.value;
		f.key.disabled = e == 'none';
		if (!f.ssid.value.trim()) err = _('Enter a network name.');
		else if (new TextEncoder().encode(f.ssid.value).length > 32) err = _('Name is longer than 32 bytes.');
		else if (e != 'none' && (k.length < 8 || k.length > 63)) err = _('Password must be 8–63 characters.');
		if (e == 'none') notes.push([2, _('Open network: anyone nearby can join and use your LAN.')]);
		if (e == 'sae') notes.push([1, _('WPA3 only: older phones, TVs and IoT devices may not connect.')]);
		if (f.hidden.checked) notes.push([1, _('Hidden: devices must add this network by typing its name.')]);
		if (!f.on.checked && (f.s.disabled != '1' && !f.radioOff)) notes.push([1, _('Turning off: devices on this network disconnect, including this browser if it uses it.')]);
		if (f.on.checked && f.radioOff) notes.push([1, _('The %s radio is off; it will be turned on.').format(bandOf(f.dev))]);
		if (f.s.key != null && k != f.s.key && e != 'none' && !err) notes.push([1, _('New password: every device on this network must reconnect.')]);
		f.err = err;
		dom.content(f.msg, (err ? [E('div', { 'class': 'qs-bad' }, err)] : []).concat(notes.map(function(n) { return E('div', { 'class': n[0] > 1 ? 'qs-bad' : 'qs-warn' }, n[1]); })));
	},

	qsShowQR: function(f) {
		var e = f.enc.value, svg;
		try { svg = uqr.renderSVG(wifiQR(f.ssid.value, e, e == 'none' ? '' : f.key.value, f.hidden.checked), { pixelSize: 4, ecc: 'M' }); }
		catch (x) { ui.addNotification(null, E('p', String(x))); return; }
		ui.showModal(_('Join “%s”').format(f.ssid.value), [
			E('div', { 'style': 'text-align:center' }, [E('div', { 'class': 'qs-qr' }, (function(n) { n.setAttribute('viewBox', '0 0 ' + n.getAttribute('width') + ' ' + n.getAttribute('height')); return n; })(E(svg))), E('p', { 'class': 'qs-sub' }, _('Scan with the phone camera. Shows the form values, including changes not saved yet.'))]),
			E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Close')))
		]);
	},

	handleSave: function() {
		var self = this, bad = Object.keys(this.forms).map(function(k) { return self.forms[k]; }).filter(function(f) { return f.err; });
		if (bad.length) {
			ui.addNotification(null, E('p', _('Not saved: %s on %s.').format(bad[0].err, bandOf(bad[0].dev))));
			return Promise.reject(new Error('invalid'));
		}
		Object.keys(this.forms).forEach(function(k) {
			var f = self.forms[k], s = f.s, sid = f.sid;
			var set = function(o, v) { if ((uci.get('wireless', sid, o) || '') !== (v || '')) { if (v) uci.set('wireless', sid, o, v); else uci.unset('wireless', sid, o); } };
			set('ssid', f.ssid.value);
			set('encryption', f.enc.value);
			if (f.enc.value != 'none') set('key', f.key.value);
			set('hidden', f.hidden.checked ? '1' : '');
			set('disabled', f.on.checked ? '' : '1');
			if (f.on.checked && f.radioOff) uci.unset('wireless', f.dev, 'disabled');
		});
		return uci.save();
	},

	handleSaveApply: function(ev, mode) {
		return this.handleSave().then(function() { return ui.changes.apply(mode == '0'); }).catch(function() {});
	},

	handleReset: null
});
