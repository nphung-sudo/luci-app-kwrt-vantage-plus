'use strict';
'require view';
'require fs';
'require poll';
'require ui';
'require rpc';

/* kwrt-vantage-plus: Services overview (admin/services/overview).
   One card per entry of the Services menu (read from the menu, so pages added by packages appear by themselves), grouped by purpose, with live state (running / off / on at boot),
   a plain-language line, the key facts (DDNS registered IP vs WAN IP, UPnP ports opened by LAN devices…) and
   warnings for conflicts. Read-only: data from /usr/libexec/services-plus-info (ucode); every change is made on the
   service's own page. */

const CSS = `
.vp-sv-grp { margin: 18px 0 8px; font-size: .75em; letter-spacing: .06em; text-transform: uppercase; color: var(--text-3, #888); font-weight: 600; }
.vp-sv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; align-items: stretch; }
.vp-sv-card { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--line, rgba(127,127,127,.3)); background: var(--bg-2, rgba(0,0,0,.15)); }
.vp-sv-head { display: flex; align-items: center; gap: 10px; }
.vp-sv-head h4 { margin: 0; font-size: 1.02em; flex: 1; }
.vp-sv-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex: none; }
.vp-sv-on { background: var(--ok, #3fb950); box-shadow: 0 0 6px var(--ok, #3fb950); }
.vp-sv-off { background: var(--text-3, #888); opacity: .5; }
.vp-sv-bad { background: var(--err, #e5534b); box-shadow: 0 0 6px var(--err, #e5534b); }
.vp-sv-state { font-size: .8em; color: var(--text-2, #aaa); white-space: nowrap; }
.vp-sv-desc { font-size: .88em; color: var(--text-2, #aaa); }
.vp-sv-facts { display: flex; flex-direction: column; gap: 4px; font-size: .88em; }
.vp-sv-facts .vp-mono { font-family: var(--v-mono, monospace); font-size: .92em; }
.vp-sv-ok { color: var(--ok, #3fb950); }
.vp-sv-warn { color: var(--warn, #d29922); }
.vp-sv-err { color: var(--err, #e5534b); }
.vp-sv-muted { color: var(--text-3, #888); }
.vp-sv-foot { margin-top: auto; display: flex; justify-content: flex-end; gap: 8px; }
.vp-sv-rm { opacity: .75; }
.vp-sv-gear { min-width: 0; padding-left: 10px; padding-right: 10px; font-size: 1.05em; line-height: 1; }
.vp-st-row { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0; }
.vp-st-state { padding: 8px 10px; border-radius: 6px; border: 1px solid var(--line, rgba(127,127,127,.3)); margin: 8px 0; }
.vp-sv-rm:hover { opacity: 1; }
.vp-rm-list { margin: 6px 0 12px; padding: 0; list-style: none; font-size: .92em; }
.vp-rm-list li { padding: 3px 0; display: flex; gap: 8px; align-items: baseline; }
.vp-rm-list code { font-family: var(--v-mono, monospace); }
.vp-rm-why { color: var(--text-3, #888); font-size: .88em; }
.vp-rm-out { max-height: 260px; overflow: auto; white-space: pre-wrap; font-family: var(--v-mono, monospace); font-size: .82em; padding: 8px; border-radius: 6px; background: rgba(0,0,0,.25); }
.vp-sv-foot a.btn { text-decoration: none; }
.vp-sv-sum { display: flex; flex-wrap: wrap; gap: 8px 26px; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--line, rgba(127,127,127,.3)); font-size: .9em; }
`;

const callInit = rpc.declare({ object: 'rc', method: 'init', params: [ 'name', 'action' ], expect: { '': {} } });

function ago(sec) {
	sec = Math.max(0, Math.round(sec));
	if (sec < 90) return _('%d s').format(sec);
	if (sec < 5400) return _('%d min').format(Math.round(sec / 60));
	if (sec < 172800) return _('%d h').format(Math.round(sec / 3600));
	return _('%d days').format(Math.round(sec / 86400));
}

return view.extend({
	info: null,

	entries: [],

	/* the cards follow the Services menu: whatever a package adds there shows up here */
	load: function() {
		const self = this;
		return Promise.all([ this.fetch(), L.resolveDefault(ui.menu.load(), null) ]).then(function(r) {
			const node = r[1] && r[1].children && r[1].children.admin && r[1].children.admin.children.services;
			self.entries = node ? ui.menu.getChildren(node).filter(function(m) { return m.name != 'overview'; }) : [];
			return r[0];
		});
	},

	fetch: function() {
		return L.resolveDefault(fs.exec_direct('/usr/libexec/services-plus-info', [], 'json'), null);
	},

	state: function(s) {
		s = s || {};
		if (!s.installed) return [ 'off', _('not installed') ];
		if (s.running) return [ 'on', s.boot ? _('running · starts at boot') : _('running · not at boot') ];
		if (s.boot) return [ 'bad', _('should run (on at boot) but is stopped') ];
		return [ 'off', _('off') ];
	},

	card: function(title, href, st, desc, facts, name, svc) {
		return E('div', { 'class': 'vp-sv-card' }, [
			E('div', { 'class': 'vp-sv-head' }, [
				E('span', { 'class': 'vp-sv-dot vp-sv-' + st[0] }),
				E('h4', {}, title),
				E('span', { 'class': 'vp-sv-state' }, st[1])
			]),
			E('div', { 'class': 'vp-sv-desc' }, desc),
			(facts && facts.length) ? E('div', { 'class': 'vp-sv-facts' }, facts) : '',
			E('div', { 'class': 'vp-sv-foot' }, [
				svc ? E('button', { 'class': 'btn cbi-button vp-sv-gear', 'title': _('Startup: start at boot, start / stop / restart'), 'click': ui.createHandlerFn(this, 'handleStartup', svc, title) }, '⚙') : '',
				name ? E('button', { 'class': 'btn cbi-button cbi-button-negative vp-sv-rm', 'click': ui.createHandlerFn(this, 'handleRemove', name, title) }, _('Remove…')) : '',
				E('a', { 'class': 'btn cbi-button', 'href': L.url(href) }, _('Open'))
			])
		]);
	},

	/* Remove: the router computes the exact package list (services-plus-remove-plan); packages are then removed
	   by name, in dependency order, without --autoremove and without --force-removal-of-dependent-packages. */
	handleRemove: function(name, title) {
		const self = this;
		return L.resolveDefault(fs.exec_direct('/usr/libexec/services-plus-remove-plan', [ name ], 'json'), null).then(function(p) {
			const close = E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel'));
			if (!p || p.error) {
				ui.showModal(_('Remove %s').format(title), [ E('p', {}, _('Could not work out which packages belong to this page.')), E('div', { 'class': 'right' }, close) ]);
				return;
			}
			if (!p.owner) {
				ui.showModal(_('Remove %s').format(title), [ E('p', {}, _('This page does not come from a package that can be removed here.')), E('div', { 'class': 'right' }, close) ]);
				return;
			}
			const li = function(x, cb) {
				return E('li', {}, [ cb || '', E('code', {}, x.name), E('span', { 'class': 'vp-rm-why' }, x.why + (x.rom ? ' · ' + _('built into the firmware') : '')) ]);
			};
			const boxes = (p.extra || []).map(function(x) { return E('input', { 'type': 'checkbox', 'checked': 'checked', 'data-pkg': x.name }); });
			const rom = (p.remove || []).concat(p.extra || []).some(function(x) { return x.rom; });
			const body = [
				E('p', {}, _('These packages will be removed:')),
				E('ul', { 'class': 'vp-rm-list' }, (p.remove || []).map(function(x) { return li(x); }))
			];
			if (boxes.length) {
				body.push(E('p', {}, _('Back-end packages that nothing else on the router uses (untick to keep):')));
				body.push(E('ul', { 'class': 'vp-rm-list' }, p.extra.map(function(x, i) { return li(x, boxes[i]); })));
			}
			body.push(E('p', { 'class': 'vp-rm-why' }, _('System packages are never included. Your settings in /etc/config are kept. The service is stopped by the removal; no reboot needed.')));
			if (rom) body.push(E('p', { 'class': 'vp-rm-why' }, _('Packages built into the firmware are only hidden: no flash space is freed, and a firmware upgrade brings them back.')));
			if ((p.protected_hit || []).length) {
				body.push(E('div', { 'class': 'alert-message warning' }, _('Refused: this would remove system packages (%s). Remove it from Software only if you know what you are doing.').format(p.protected_hit.join(', '))));
				body.push(E('div', { 'class': 'right' }, close));
				ui.showModal(_('Remove %s').format(title), body);
				return;
			}
			body.push(E('div', { 'class': 'right' }, [ close, ' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': function() {
					const keep = {};
					boxes.forEach(function(b) { if (!b.checked) keep[b.getAttribute('data-pkg')] = true; });
					const list = (p.order || []).filter(function(n) { return !keep[n]; });
					return self.doRemove(title, list);
				} }, _('Remove %d package(s)').format((p.order || []).length)) ]));
			ui.showModal(_('Remove %s').format(title), body);
			boxes.forEach(function(b) { b.addEventListener('change', function() {
				const n = boxes.filter(function(x) { return x.checked; }).length + (p.remove || []).length;
				const btn = b.closest('.modal').querySelector('.cbi-button-negative'); if (btn) btn.textContent = _('Remove %d package(s)').format(n);
			}); });
		});
	},

	/* Startup settings of the service's init script (/etc/init.d/<svc>) through ubus rc.init, like System → Startup. */
	stateText: function(s) {
		s = s || {};
		return [ s.running ? _('Running') : _('Stopped'), s.boot ? _('starts at boot') : _('does not start at boot') ].join(' · ');
	},

	handleStartup: function(svc, title) {
		const self = this;
		const cur = (this.last && this.last.svc && this.last.svc[svc]) || {};
		const state = E('div', { 'class': 'vp-st-state' }, this.stateText(cur));
		const boot = E('input', { 'type': 'checkbox', 'id': 'vp-st-boot' });
		boot.checked = !!cur.boot;
		const note = {
			miniupnpd: _('Stopping UPnP closes the ports that devices opened by themselves (games, P2P, Tailscale direct links).'),
			zapret: _('Stopping Zapret makes sites blocked by the ISP unreachable again; restart takes a few seconds.'),
			passwall: _('Starting PassWall while Zapret runs makes both handle the same traffic. Stopping it cuts traffic that goes through the proxy.'),
			ttyd: _('When running, anyone on %s who knows the root password gets a root shell in the browser.').format((this.last && this.last.ttyd_iface) || 'LAN'),
			ddns: _('While stopped, the domain names are not updated when your Internet address changes.'),
			fullconenat: _('Full Cone NAT is switched on or off by its mode on its own page; this only controls the script.')
		}[svc];
		const busy = function(on) { btns.forEach(function(b) { b.disabled = on; }); boot.disabled = on; };
		const act = function(action) {
			busy(true);
			state.textContent = _('Working…');
			return callInit(svc, action).catch(function(e) { ui.addNotification(null, E('p', {}, _('%s %s failed: %s').format(svc, action, e))); })
				.then(function() { return new Promise(function(r) { setTimeout(r, 1500); }); })
				.then(function() { return self.fetch(); })
				.then(function(d) {
					if (d) { self.last = d; const s = (d.svc || {})[svc] || {}; state.textContent = self.stateText(s); boot.checked = !!s.boot; self.refresh(d); }
					busy(false);
				});
		};
		boot.addEventListener('change', function() { act(boot.checked ? 'enable' : 'disable'); });
		const btns = [
			E('button', { 'class': 'btn cbi-button-action', 'click': function() { act('start'); } }, _('Start')),
			E('button', { 'class': 'btn cbi-button-action', 'click': function() { act('restart'); } }, _('Restart')),
			E('button', { 'class': 'btn cbi-button-negative', 'click': function() { act('stop'); } }, _('Stop'))
		];
		ui.showModal(_('Startup: %s').format(title), [
			E('p', { 'class': 'vp-rm-why' }, _('Init script %s').format('/etc/init.d/' + svc)),
			state,
			E('label', { 'class': 'cbi-checkbox', 'style': 'display:flex;gap:8px;align-items:center;margin:10px 0' }, [ boot, E('span', {}, _('Start automatically when the router boots')) ]),
			E('div', { 'class': 'vp-st-row' }, btns),
			note ? E('p', { 'class': 'vp-rm-why' }, note) : '',
			E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Close')))
		]);
	},

	doRemove: function(title, list) {
		ui.showModal(_('Removing %s…').format(title), [ E('p', { 'class': 'spinning' }, _('Removing %d package(s). This can take a minute; do not close the page.').format(list.length)) ]);
		return fs.exec('/usr/libexec/package-manager-call', [ 'remove' ].concat(list)).then(function(r) {
			let j = null;
			try { j = JSON.parse(r.stdout || '{}'); } catch (e) {}
			const ok = j && j.code == 0 && !j.stderr;
			return L.resolveDefault(fs.exec('/usr/bin/luci-menu-sort'), null).then(function() {
				ui.showModal(ok ? _('%s removed').format(title) : _('Removal reported a problem'), [
					ok ? E('p', {}, _('Done. The page reloads to update the menu.')) : E('div', { 'class': 'alert-message warning' }, _('opkg reported an error. Nothing outside the listed packages was touched.')),
					E('div', { 'class': 'vp-rm-out' }, [ (j && (j.stdout || '')) + (j && j.stderr ? '\n' + j.stderr : '') || r.stderr || '' ]),
					E('div', { 'class': 'right' }, E('button', { 'class': 'btn cbi-button-action', 'click': function() { location.reload(); } }, _('Reload page')))
				]);
			});
		}).catch(function(e) {
			ui.showModal(_('Removal failed'), [ E('p', {}, String(e)), E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': function() { location.reload(); } }, _('Reload page'))) ]);
		});
	},

	line: function(cls, txt) { return E('div', { 'class': cls ? 'vp-sv-' + cls : '' }, txt); },

	/* Extra knowledge for services we know. Anything else that a package puts under Services still gets a card
	   (title, state from its init script of the same name, Open), in the "Other" group: the list follows the menu. */
	known: function(d) {
		const self = this, now = d.now || Math.floor(Date.now() / 1000), S = d.svc || {};
		const zr = S.zapret && S.zapret.running, pr = (S.passwall && S.passwall.running) || d.passwall_enabled;
		const clash = function() { return zr && pr ? [ self.line('warn', _('⚠ Zapret and PassWall both handle outgoing traffic; running both can break sites. Use one at a time.')) ] : []; };
		return {
			ddns: { g: 'net', desc: _('Keeps a domain name pointing at your home Internet address, which changes from time to time.'), facts: function() {
				return (d.ddns || []).map(function(x) {
					if (!x.enabled) return self.line('muted', _('%s: disabled').format(x.domain || x.name));
					const okIp = x.ip && d.wan_ip && x.ip == d.wan_ip;
					const parts = [ E('span', { 'class': 'vp-mono' }, x.domain || x.name), ' → ', E('span', { 'class': 'vp-mono' }, x.ip || '?'), ' ' ];
					parts.push(okIp ? E('span', { 'class': 'vp-sv-ok' }, '✓ ' + _('= WAN'))
						: E('span', { 'class': 'vp-sv-warn' }, x.ip ? _('⚠ WAN address is now %s').format(d.wan_ip || '?') : _('⚠ not registered yet')));
					const when = [];
					if (x.updated) when.push(_('updated %s ago').format(ago(now - x.updated)));
					if (x.next) when.push(x.next > now ? _('next check in %s').format(ago(x.next - now)) : _('check due'));
					if (!x.alive) when.push(_('updater not running'));
					const rows = [ E('div', {}, parts), E('div', { 'class': 'vp-sv-muted' }, when.join(' · ')) ];
					if (x.err) rows.push(self.line('err', x.err));
					return E('div', {}, rows);
				});
			} },
			upnp: { g: 'net', svc: 'miniupnpd', desc: _('Lets games, consoles, VPN and P2P apps on your network open incoming ports by themselves, without manual port forwarding.'), facts: function() {
				const up = d.upnp || [], uf = [];
				if (up.length) {
					uf.push(self.line('', _('%d port(s) opened to the Internet by devices on your network:').format(up.length)));
					up.forEach(function(m) {
						uf.push(E('div', { 'class': 'vp-mono' }, '%s %d → %s%s:%d'.format(m.proto, m.ext, m.host ? m.host + ' ' : '', m.host ? '(' + m.ip + ')' : m.ip, m.int)
							+ (m.expires > now ? ' · ' + _('%s left').format(ago(m.expires - now)) : '')));
					});
				}
				else if (S.miniupnpd && S.miniupnpd.running) uf.push(self.line('muted', _('No ports opened right now.')));
				return uf;
			} },
			fullconenat: { g: 'net', desc: _('Makes outgoing UDP connections reachable from any Internet host (helps games and calls). Details and checks are on the Firewall page.'), state: function() {
				const on = (d.fullcone_mode && d.fullcone_mode != 'disable') || d.fw_fullcone == '1';
				return on ? [ 'on', _('on') ] : [ 'off', _('off (normal NAT)') ];
			}, facts: function() {
				const on = (d.fullcone_mode && d.fullcone_mode != 'disable') || d.fw_fullcone == '1';
				return [ self.line('muted', on ? _('Mode: %s').format(d.fullcone_mode || 'fw4') : _('Normal (symmetric) NAT is used.')) ];
			} },
			zapret: { g: 'net', desc: _('Gets around the ISP\'s blocking of some sites by reshaping outgoing packets (DPI bypass). No VPN server needed.'), facts: clash },
			passwall: { g: 'net', desc: _('Proxy client (Xray / sing-box): sends chosen traffic through a proxy server you provide.'), state: function() {
				return S.passwall && S.passwall.running ? [ 'on', _('running') ] : (d.passwall_enabled ? [ 'bad', _('enabled but not running') ] : [ 'off', _('installed, off') ]);
			}, facts: clash },
			ttyd: { g: 'tools', desc: _('A root shell of the router in the browser (ttyd).'), facts: function() {
				const on = S.ttyd && S.ttyd.running;
				return [ self.line(on ? 'warn' : 'muted', on ? _('Open on %s: anyone there who knows the root password gets a full shell.').format(d.ttyd_iface || '?') : _('Off. When on, it listens on %s only.').format(d.ttyd_iface || '?')) ];
			} },
			wolplus: { g: 'tools', desc: _('Wakes up a computer on your network that supports Wake-on-LAN.'), facts: function() { return [ self.line('muted', _('%d saved computer(s).').format(d.wol_hosts || 0)) ]; } },
			store: { g: 'tools', desc: _('App store for this firmware. It installs packages: the same cautions as the Software page apply.') },
			irqbalance: { g: 'sys', desc: _('Spreads hardware interrupts over the CPU cores.'), facts: function() {
				return d.nss ? [ self.line('muted', _('On this router the NSS engine already handles most network work, so the effect is small. Harmless either way.')) ] : [];
			} }
		};
	},

	cards: function(d) {
		const self = this, S = d.svc || {}, K = this.known(d), out = { net: [], tools: [], sys: [], other: [] };
		(this.entries || []).forEach(function(m) {
			const k = K[m.name] || {}, svc = k.svc || m.name;
			const st = k.state ? k.state() : (S[svc] ? self.state(S[svc]) : [ 'on', _('tool') ]);
			out[k.g || 'other'].push(self.card(m.title, 'admin/services/' + m.name, st,
				k.desc || (S[svc] ? _('Service %s.').format(svc) : _('Page added by an installed package.')), k.facts ? k.facts() : [], m.name, S[svc] && S[svc].installed ? svc : null));
		});
		return out;
	},

	summary: function(d) {
		const S = d.svc || {}, K = this.known(d);
		const names = (this.entries || []).map(function(m) { return (K[m.name] && K[m.name].svc) || m.name; }).filter(function(n) { return S[n]; });
		const run = names.filter(function(n) { return S[n].running; }).length;
		const bad = names.filter(function(n) { return S[n].boot && !S[n].running && n != 'passwall'; });
		return E('div', { 'class': 'vp-sv-sum' }, [
			E('span', {}, [ _('Running') + ': ', E('strong', {}, String(run)) ]),
			E('span', {}, [ _('WAN address') + ': ', E('strong', { 'class': 'vp-mono' }, d.wan_ip || '?') ]),
			E('span', {}, [ _('UPnP ports open') + ': ', E('strong', {}, String((d.upnp || []).length)) ]),
			bad.length ? E('span', { 'class': 'vp-sv-err' }, _('Stopped but should run: %s').format(bad.join(', '))) : ''
		]);
	},

	body: function(d) {
		if (!d) return E('div', { 'class': 'alert-message warning' }, _('Could not read the service status (/usr/libexec/services-plus-info).'));
		const c = this.cards(d), G = [ [ 'net', _('Internet access') ], [ 'tools', _('Tools') ], [ 'sys', _('System tuning') ], [ 'other', _('Other') ] ];
		return E('div', {}, [ this.summary(d) ].concat(G.filter(function(g) { return c[g[0]].length; }).map(function(g) {
			return E('div', {}, [ E('div', { 'class': 'vp-sv-grp' }, g[1]), E('div', { 'class': 'vp-sv-grid' }, c[g[0]]) ]);
		})));
	},

	/* same height for every card on the page: the tallest one sets it */
	equalize: function(root) {
		window.requestAnimationFrame(function() {
			const cards = root.querySelectorAll('.vp-sv-card');
			cards.forEach(function(c) { c.style.minHeight = ''; });
			let h = 0;
			cards.forEach(function(c) { h = Math.max(h, c.offsetHeight); });
			if (h) cards.forEach(function(c) { c.style.minHeight = h + 'px'; });
		});
	},

	refresh: function(d) {
		if (!this.holder || !d) return;
		this.holder.replaceChild(this.body(d), this.holder.firstChild);
		this.equalize(this.holder);
	},

	render: function(d) {
		const self = this, holder = E('div', { 'class': 'vp-sv' }, this.body(d));
		this.holder = holder;
		this.last = d;
		let rt = null;
		window.addEventListener('resize', function() { clearTimeout(rt); rt = setTimeout(function() { self.equalize(holder); }, 150); });
		window.setTimeout(function() { self.equalize(holder); }, 0);
		poll.add(function() {
			return self.fetch().then(function(n) { if (n) { self.last = n; self.refresh(n); } });
		}, 15);
		return E('div', {}, [
			E('style', {}, CSS),
			E('h2', {}, _('Services')),
			E('div', { 'class': 'cbi-map-descr' }, _('What each service does and whether it is running. Open a service to change it; nothing on this page changes anything.')),
			holder
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
