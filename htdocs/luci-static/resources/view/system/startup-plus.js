'use strict';
'require view';
'require rpc';
'require fs';
'require ui';
'require dom';

// startup-plus: System → Startup as grouped service cards (what each init script does, running state,
// start-at-boot switch, context actions with a confirm step for services that cut access) plus rc.local
// in a second tab with checks. Same rpc calls and files as the stock page (rc list/init, /etc/rc.local).

var isReadonlyView = !L.hasViewPermission() || null;
var SP_CSS = ".sp-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.sp-pane { padding: 12px 16px; }\n.sp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }\n.sp-bar input[type=search] { width: 16em; min-width: 0; }\n.sp-bar select { width: auto; min-width: 0; }\n.sp-count { color: var(--text-3, #888); font-size: .85em; }\n.sp-sub { color: var(--text-3, #888); font-size: .82em; margin-top: 3px; }\n.sp-sub a { font-size: inherit; }\n.sp-group { margin: 18px 0 4px; font-size: .95em; }\n.sp-table { table-layout: auto; }\n.sp-table td { vertical-align: middle; }\n.sp-table td.sp-boot { width: 3.5em; text-align: center; }\n.sp-table td.sp-state { width: 7em; white-space: nowrap; }\n.sp-table td.sp-act { width: 1%; white-space: nowrap; }\n.sp-table td.sp-act > div { display: flex; flex-wrap: nowrap; justify-content: flex-end; gap: 4px; }\n.sp-table td.sp-act .btn { margin: 0; }\n.sp-table tr.sp-off td.sp-name, .sp-table tr.sp-off td.sp-state { opacity: .55; }\n.sp-prio { margin-left: 8px; color: var(--text-3, #888); font-family: var(--v-mono, monospace); font-size: .8em; }\n.sp-badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: .78em; font-weight: 600; border: 1px solid transparent; }\n.sp-badge.sp-run { color: var(--ok, #3fb950); background: color-mix(in srgb, var(--ok, #3fb950) 14%, transparent); }\n.sp-badge.sp-stop { color: var(--err, #e5534b); background: color-mix(in srgb, var(--err, #e5534b) 12%, transparent); }\n.sp-badge.sp-once { color: var(--text-3, #888); border-color: var(--line, rgba(127,127,127,.35)); }\n.sp-warn { padding: 8px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--err, #e5534b) 45%, transparent); background: color-mix(in srgb, var(--err, #e5534b) 10%, transparent); }\n.sp-warnbox { margin: 0 0 10px; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 10%, transparent); }\n.sp-root textarea.sp-area { width: 100% !important; max-width: none !important; box-sizing: border-box; min-height: 40vh; font-family: var(--v-mono, monospace); font-size: 12.5px; }\n.sp-rcbar { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 10px; }\n.sp-dirty { color: var(--warn, #d29922); font-size: .85em; margin-right: auto; }\n@media (max-width: 700px) { .sp-table td.sp-act { width: auto; } .sp-table td.sp-state { width: auto; } }";
var RC_LOCAL = '/etc/rc.local';

var callRcList = rpc.declare({ object: 'rc', method: 'list', params: ['skip_running_check'], expect: { '': {} } });
var callRcInit = rpc.declare({ object: 'rc', method: 'init', params: ['name', 'action'] });
// rc list with the running check takes ~6 s (it runs every init script); procd's service list answers at once
var callServiceList = rpc.declare({ object: 'service', method: 'list', expect: { '': {} } });

var GROUPS = [
	['net', _('Internet & network')],
	['access', _('Web interface & remote access')],
	['core', _('System core')],
	['hw', _('Hardware & performance')],
	['addon', _('Add-ons')],
	['other', _('Other')]
];

// risk texts: shown in a confirm dialog before Stop / Restart / Reload / Disable
var R_CORE = _('Core boot step. Disabling it can leave the router unbootable or unreachable.');
var R_UI = _('Stopping it takes this web interface offline until the router reboots or it is started over SSH.');

// name: [group, description, flags, risk, link]   flags: o = runs once (no daemon)
var INFO = {
	network: ['net', _('Brings up all interfaces: LAN, IoT, PPPoE uplink, VPN.'), '', _('Restart drops the internet (PPPoE reconnects) and the LAN for 10–30 s. Stop or disable cuts every connection to the router.')],
	firewall: ['net', _('Loads firewall, NAT and port-forward rules into the kernel.'), 'o', _('Stop removes NAT and firewall rules: devices lose internet and the router is exposed.')],
	dnsmasq: ['net', _('DHCP and DNS for devices on LAN and IoT.'), '', _('While stopped, devices get no IP address and no DNS.')],
	odhcpd: ['net', _('DHCPv6 and IPv6 router advertisements.')],
	wpad: ['net', _('Wi-Fi access points and WPA login (hostapd).'), '', _('While stopped, every Wi-Fi network is off.')],
	miniupnpd: ['net', _('UPnP / NAT-PMP: lets games and apps open ports by themselves.')],
	fullconenat: ['net', _('Full-cone NAT for better game and P2P connectivity.'), 'o'],
	ddns: ['net', _('Dynamic DNS: keeps a host name pointed at the WAN address.')],
	zapret: ['net', _('zapret DPI bypass.')],
	adguardhome: ['net', _('AdGuard Home DNS filter.'), '', _('If devices use AdGuard Home for DNS, name lookups fail while it is stopped.')],
	'mdns-repeater': ['net', _('Repeats mDNS between LAN and IoT so devices can find each other.')],
	etherwake: ['net', _('Wake-on-LAN at boot (only when configured).'), 'o'],
	passwall: ['net', _('PassWall proxy client.')],
	passwall_server: ['net', _('PassWall proxy server.')],
	udpspeeder: ['net', _('UDPspeeder FEC tunnel.')],
	haproxy: ['net', _('HAProxy load balancer / reverse proxy.')],
	radius: ['net', _('RADIUS server for WPA-Enterprise Wi-Fi.')],
	startdhns: ['net', _('iStore Quick Start: reacts to network changes.'), 'o'],
	packet_steering: ['hw', _('Spreads packet processing across CPU cores.'), 'o'],

	nginx: ['access', _('Web server for this interface (LuCI).'), '', R_UI],
	uwsgi: ['access', _('Runs the LuCI backend behind nginx.'), '', R_UI],
	uhttpd: ['access', _('Alternative web server. Not used here: nginx serves LuCI.')],
	rpcd: ['access', _('ubus RPC backend: every page of this interface talks to it.'), '', R_UI],
	dropbear: ['access', _('SSH server.'), '', _('While stopped or disabled, SSH login is not possible.')],
	tailscale: ['access', _('Tailscale VPN for remote access.'), '', _('While stopped, remote access over Tailscale is lost.')],
	ttyd: ['access', _('Terminal in the browser.')],
	fail2ban: ['access', _('Bans IPs after repeated failed logins.')],
	'f2b-authlog': ['access', _('Feeds SSH login lines to fail2ban.')],

	boot: ['core', _('First boot step: mounts, /tmp, kernel modules.'), 'o', R_CORE],
	system: ['core', _('Applies host name, time zone and log settings.'), 'o', R_CORE],
	sysfixtime: ['core', _('Sets the clock from the last saved time until NTP syncs.'), 'o', R_CORE],
	urngd: ['core', _('Entropy source for random numbers (keys, Wi-Fi).'), '', R_CORE],
	urandom_seed: ['core', _('Saves and restores the random seed across reboots.'), 'o'],
	fstab: ['core', _('Mounts drives and swap (System → Mount Points).'), 'o', R_CORE],
	sysctl: ['core', _('Applies kernel settings from /etc/sysctl.conf.'), 'o'],
	log: ['core', _('System log (logd).'), '', _('While stopped, nothing is logged.')],
	openssl: ['core', _('Loads the OpenSSL engine configuration.'), 'o'],
	done: ['core', _('Last boot step: runs /etc/rc.local (Local Startup tab).'), 'o', R_CORE],
	ucitrack: ['core', _('Reloads services when their settings change.'), 'o', R_CORE],
	cron: ['core', _('Runs Scheduled Tasks.'), '', _('While stopped, scheduled tasks (reboot schedule, watchdog, RAM release) do not run.')],
	sysntpd: ['core', _('Keeps the clock in sync over NTP.')],
	bootcount: ['core', _('Tells the bootloader the last boot succeeded.'), 'o'],
	zram: ['core', _('Compressed swap in RAM.'), 'o'],
	mdadm: ['core', _('Software RAID monitor.')],
	ubihealthd: ['core', _('UBI flash health checker.'), 'o'],
	smartd: ['core', _('Disk health monitor (S.M.A.R.T.).')],

	cpufreq: ['hw', _('CPU frequency governor (System → CPU Freq).'), 'o'],
	irqbalance: ['hw', _('Spreads hardware interrupts across CPU cores.')],
	'set-irq-affinity': ['hw', _('Pins network and Wi-Fi interrupts to CPU cores.'), 'o'],
	smp_affinity: ['hw', _('Pins NSS interrupts to CPU cores.'), 'o'],
	skb_recycler: ['hw', _('Reuses network buffers to speed up NSS.'), 'o'],
	'qca-nss-drv': ['hw', _('Qualcomm NSS hardware offload driver.'), 'o', _('Without it, routing falls back to the CPU and gets much slower.')],
	'qca-nss-ecm': ['hw', _('NSS connection manager (hardware NAT offload).'), 'o'],
	'qca-nss-pbuf': ['hw', _('NSS packet buffer setup.'), 'o'],
	'qca-nss-netlink': ['hw', _('NSS netlink interface.'), 'o'],
	gpio_switch: ['hw', _('Sets GPIO pins at boot.'), 'o'],
	led: ['hw', _('Applies LED settings.'), 'o', '', ['System → LED Configuration', 'admin/system/leds']],
	'led-load': ['hw', _('LED traffic indicators (custom).'), '', '', ['System → LED Configuration', 'admin/system/leds']],
	'luci-fan': ['hw', _('Fan control.')],

	autoreboot: ['addon', _('Reboot schedule and 5 GHz watchdog cron lines.'), 'o', '', ['System Control → Reboot Schedule', 'admin/system/syscontrol/autoreboot']],
	ram_release: ['addon', _('Scheduled RAM cache release.'), '', '', ['System Control → Release RAM', 'admin/system/syscontrol/release-ram']],
	wizard: ['addon', _('Setup Wizard: applies its saved settings at boot.'), 'o', '', ['Quick Setup → Setup Wizard', 'admin/quick/wizard']],
	advancedplus: ['addon', _('Advanced Plus (Kwrt extra settings).'), 'o'],
	istore: ['addon', _('iStore app store: prepares its package metadata.'), 'o'],
	quickstart: ['addon', _('iStore Quick Start service.')],
	tasks: ['addon', _('iStore task runner.'), 'o'],
	wifihistory: ['addon', _('Records Wi-Fi client history.')],
	'luci-client-history': ['addon', _('Records online client history for LuCI.')]
};

function spInfo(name) {
	var i = INFO[name] || ['other', ''];
	return { group: i[0], desc: i[1], once: (i[2] || '').indexOf('o') >= 0, risk: i[3] || '', link: i[4] || null };
}

// running = procd has a live instance; scripts marked o in INFO only do their job at boot
function spState(s) {
	if (s.running === true) return ['run', _('Running')];
	if (s.info.once) return ['once', _('Runs once')];
	return ['stop', _('Stopped')];
}

return view.extend({
	load: function() {
		return Promise.all([L.resolveDefault(fs.read(RC_LOCAL), ''), callRcList(true), L.resolveDefault(callServiceList(), {})]);
	},

	spList: function(rc, svc) {
		var list = [];
		var up = function(name) {
			var inst = (svc[name] || {}).instances || {};
			for (var k in inst) if (inst[k].running) return true;
			return false;
		};
		for (var name in rc)
			if (rc[name].start < 100)
				list.push(Object.assign({ name: name, info: spInfo(name) }, rc[name], { running: up(name) }));
		list.sort(function(a, b) { return a.start - b.start || (a.name > b.name ? 1 : -1); });
		return list;
	},

	spRefresh: function() {
		var self = this;
		return Promise.all([callRcList(true), L.resolveDefault(callServiceList(), {})]).then(function(r) {
			self.spServices = self.spList(r[0], r[1]);
			self.spRender();
		});
	},

	spRun: function(s, action, ev) {
		var self = this, btn = ev && ev.currentTarget;
		if (btn) btn.classList.add('spinning');
		return callRcInit(s.name, action).then(function(ret) {
			if (ret) throw new Error(_('exit code %d').format(ret));
			if (/^(enable|disable)$/.test(action)) return;
			ui.addNotification(null, E('p', _('%s: %s done.').format(s.name, action)), 'info');
		}).catch(function(e) {
			ui.addNotification(null, E('p', _('Failed to execute "/etc/init.d/%s %s" action: %s').format(s.name, action, e.message || e)));
		}).then(function() {
			// procd needs a moment before the instance shows up (or goes away)
			return new Promise(function(r) { window.setTimeout(r, /^(enable|disable)$/.test(action) ? 0 : 1500); });
		}).then(function() { return self.spRefresh(); });
	},

	spAsk: function(s, action, ev) {
		var self = this, labels = {
			stop: _('Stop'), restart: _('Restart'), reload: _('Reload'), disable: _('Disable at boot')
		};
		if (!s.info.risk || !labels[action])
			return this.spRun(s, action, ev);
		ui.showModal(_('%s: %s?').format(s.name, labels[action]), [
			E('p', {}, s.info.desc),
			E('p', { 'class': 'sp-warn' }, s.info.risk),
			action == 'disable' ? E('p', {}, _('Takes effect at the next reboot.')) : '',
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')), ' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': function() { ui.hideModal(); self.spRun(s, action, ev); } }, labels[action])
			])
		]);
	},

	spActions: function(s) {
		var self = this, st = spState(s)[0], out = [];
		var b = function(action, label, cls, title) {
			out.push(E('button', { 'class': 'btn ' + cls, 'title': title || '', 'disabled': isReadonlyView,
				'click': function(ev) { return self.spAsk(s, action, ev); } }, label));
		};
		if (st == 'run') {
			b('restart', _('Restart'), 'cbi-button-action');
			b('reload', _('Reload'), 'cbi-button-action', _('Re-read settings without a full restart'));
			b('stop', _('Stop'), 'cbi-button-negative');
		} else if (st == 'once') {
			b('restart', _('Run again'), 'cbi-button-action', _('/etc/init.d/%s restart').format(s.name));
		} else {
			b('start', _('Start'), 'cbi-button-positive');
		}
		return out;
	},

	spRow: function(s) {
		var self = this, st = spState(s), i = s.info;
		var sw = E('input', { 'type': 'checkbox', 'checked': s.enabled ? '' : null, 'disabled': isReadonlyView,
			'title': _('Start at boot'),
			'change': function(ev) {
				ev.target.checked = s.enabled;	// show the real state until the call returns
				self.spAsk(s, s.enabled ? 'disable' : 'enable', ev);
			} });
		return E('tr', { 'class': 'tr' + (s.enabled ? '' : ' sp-off') }, [
			E('td', { 'class': 'td sp-boot' }, sw),
			E('td', { 'class': 'td sp-name' }, [
				E('div', {}, [E('b', {}, s.name), E('span', { 'class': 'sp-prio', 'title': _('Boot order: lower starts first') }, '#%02d'.format(s.start))]),
				i.desc ? E('div', { 'class': 'sp-sub' }, i.desc) : '',
				i.link ? E('div', { 'class': 'sp-sub' }, [_('Managed in') + ' ', E('a', { 'href': L.url(i.link[1]) }, i.link[0])]) : ''
			]),
			E('td', { 'class': 'td sp-state' }, E('span', { 'class': 'sp-badge sp-' + st[0] }, st[1])),
			E('td', { 'class': 'td cbi-section-actions sp-act' }, E('div', {}, this.spActions(s)))
		]);
	},

	spRender: function() {
		var self = this, q = (this.spSearch.value || '').trim().toLowerCase(), f = this.spFilter.value;
		var list = this.spServices.filter(function(s) {
			if (q && (s.name + ' ' + s.info.desc).toLowerCase().indexOf(q) < 0) return false;
			if (f == 'run') return s.running === true;
			if (f == 'on') return s.enabled;
			if (f == 'off') return !s.enabled;
			if (f == 'stop') return spState(s)[0] == 'stop' && s.enabled;
			return true;
		});
		var all = this.spServices;
		dom.content(this.spCount, _('%d services · %d running · %d start at boot · %d off').format(all.length,
			all.filter(function(s) { return s.running === true; }).length,
			all.filter(function(s) { return s.enabled; }).length,
			all.filter(function(s) { return !s.enabled; }).length));
		var out = [];
		GROUPS.forEach(function(g) {
			var rows = list.filter(function(s) { return s.info.group == g[0]; });
			if (!rows.length) return;
			out.push(E('h4', { 'class': 'sp-group' }, g[1]));
			out.push(E('table', { 'class': 'table sp-table' }, rows.map(function(s) { return self.spRow(s); })));
		});
		if (!out.length) out.push(E('p', { 'class': 'sp-sub' }, _('No service matches.')));
		dom.content(this.spBody, out);
	},

	// rc.local checks: missing exit 0, commands after exit 0, foreground long runners
	spCheck: function(text) {
		var lines = text.replace(/\r\n/g, '\n').split('\n'), exitAt = -1, after = [], warn = [];
		lines.forEach(function(l, n) {
			var t = l.trim();
			if (!t || t[0] == '#') return;
			if (exitAt < 0 && /^exit\s+0\s*$/.test(t)) exitAt = n;
			else if (exitAt >= 0) after.push(n + 1);
		});
		if (exitAt < 0) warn.push(_('No "exit 0" line. Add it as the last line.'));
		if (after.length) warn.push(_('Line %s comes after "exit 0" and never runs.').format(after.join(', ')));
		lines.forEach(function(l, n) {
			var t = l.replace(/#.*/, '').trim();
			if (/^(sleep\s+\d{2,}|while\b|tail\s+-f|ping\s(?!.*-c))/.test(t) && !/&\s*$/.test(t))
				warn.push(_('Line %d may run for a long time and hold up the end of boot. Add " &" to run it in the background.').format(n + 1));
		});
		return warn;
	},

	spUpdateRc: function() {
		var v = this.spArea.value, w = this.spCheck(v), dirty = v.replace(/\r\n/g, '\n').trim() != this.spRcSaved.trim();
		dom.content(this.spRcWarn, w.map(function(t) { return E('div', {}, t); }));
		this.spRcWarn.style.display = w.length ? '' : 'none';
		this.spRcSave.disabled = isReadonlyView || !dirty;
		this.spRcReset.disabled = !dirty;
		this.spRcDirty.style.display = dirty ? '' : 'none';
	},

	spSaveRc: function() {
		var self = this, value = (this.spArea.value || '').trim().replace(/\r\n/g, '\n') + '\n';
		return fs.write(RC_LOCAL, value).then(function() {
			self.spRcSaved = value;
			self.spArea.value = value;
			self.spUpdateRc();
			ui.addNotification(null, E('p', _('Saved. It runs at the end of the next boot.')), 'info');
		}).catch(function(e) {
			ui.addNotification(null, E('p', _('Unable to save contents: %s').format(e.message)));
		});
	},

	spShow: function(n) {
		this.spPanes.forEach(function(p, i) { p.style.display = i == n ? '' : 'none'; });
		this.spTabItems.forEach(function(li, i) { li.className = i == n ? 'cbi-tab' : 'cbi-tab-disabled'; });
	},

	render: function(data) {
		var self = this;
		if (!document.getElementById('startup-plus-style')) document.head.appendChild(E('style', { 'id': 'startup-plus-style' }, SP_CSS));
		this.spRcSaved = (data[0] || '').replace(/\r\n/g, '\n');
		this.spServices = this.spList(data[1] || {}, data[2] || {});

		this.spSearch = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Search services…'), 'input': function() { self.spRender(); } });
		this.spFilter = E('select', { 'class': 'cbi-input-select', 'change': function() { self.spRender(); } }, [
			E('option', { 'value': '' }, _('All')),
			E('option', { 'value': 'run' }, _('Running')),
			E('option', { 'value': 'stop' }, _('On at boot but stopped')),
			E('option', { 'value': 'on' }, _('On at boot')),
			E('option', { 'value': 'off' }, _('Off at boot'))
		]);
		this.spCount = E('span', { 'class': 'sp-count' });
		this.spBody = E('div', {});

		this.spArea = E('textarea', { 'class': 'sp-area', 'rows': 18, 'spellcheck': 'false', 'disabled': isReadonlyView,
			'input': function() { self.spUpdateRc(); } }, [this.spRcSaved]);
		this.spRcWarn = E('div', { 'class': 'sp-warnbox', 'style': 'display:none' });
		this.spRcDirty = E('span', { 'class': 'sp-dirty', 'style': 'display:none' }, _('Unsaved changes'));
		this.spRcSave = E('button', { 'class': 'btn cbi-button-save', 'click': ui.createHandlerFn(this, 'spSaveRc') }, _('Save'));
		this.spRcReset = E('button', { 'class': 'btn cbi-button-reset', 'click': function() { self.spArea.value = self.spRcSaved; self.spUpdateRc(); } }, _('Reset'));

		this.spPanes = [
			E('div', { 'class': 'cbi-section sp-pane' }, [
				E('div', { 'class': 'sp-bar' }, [this.spSearch, this.spFilter, this.spCount]),
				E('p', { 'class': 'sp-sub' }, _('The switch decides whether a service starts at the next boot. The buttons act right now. Running services can be restarted or stopped; services marked "Runs once" do their job at boot and exit.')),
				this.spBody
			]),
			E('div', { 'class': 'cbi-section sp-pane', 'style': 'display:none' }, [
				E('p', { 'class': 'sp-sub' }, _('Shell commands in %s run once, at the end of every boot (after all services above). Put them before "exit 0". End a command that keeps running with " &".').format(RC_LOCAL)),
				this.spRcWarn,
				this.spArea,
				E('div', { 'class': 'sp-rcbar' }, [this.spRcDirty, this.spRcReset, ' ', this.spRcSave])
			])
		];
		this.spTabItems = [_('Services'), _('Local Startup (rc.local)')].map(function(t, i) {
			return E('li', { 'class': i ? 'cbi-tab-disabled' : 'cbi-tab' }, E('a', { 'href': '#', 'click': function(ev) { ev.preventDefault(); self.spShow(i); } }, t));
		});

		this.spRender();
		this.spUpdateRc();
		return E('div', { 'class': 'sp-root' }, [
			E('h2', {}, _('Startup')),
			E('p', { 'class': 'sp-intro' }, _('Services (init scripts in /etc/init.d) the router starts at boot, in boot order, and your own boot commands.')),
			E('ul', { 'class': 'cbi-tabmenu' }, this.spTabItems)
		].concat(this.spPanes));
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
