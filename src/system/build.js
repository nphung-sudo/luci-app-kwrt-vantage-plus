// Builds system-plus.js and flash-plus.js from the stock luci-mod-system views (exact-match patches; fails loudly).
const fs = require('fs');
const [ src, out ] = [ process.argv[2], process.argv[3] ];

function patch(t, from, to) {
	const n = t.split(from).length - 1;
	if (n != 1) throw new Error(`patch target found ${n}x: ${from.slice(0, 90)}`);
	return t.replace(from, () => to);
}

const SAFE_E = `
const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();
const callBoard = rpc.declare({ object: 'system', method: 'board' });
const callInfo = rpc.declare({ object: 'system', method: 'info' });
function fmtUptime(s) { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + m + 'm'; }
function fmtBytes(b) { return b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(0) + ' MB' : (b / 1024).toFixed(0) + ' KB'; }
function card(label, value, sub, cls) {
	return E('div', { 'class': 'sx-card' + (cls ? ' ' + cls : '') }, [ E('small', {}, label), E('b', {}, value), sub ? E('span', {}, sub) : '' ]);
}
const SX_CSS = \`
.sx-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .7em; margin: .2em 0 1em; }
.sx-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; min-width: 0; }
.sx-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.sx-card b { display: block; font-size: 1.05em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sx-card span { display: block; font-size: .78em; color: var(--text-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sx-card.ok b { color: var(--ok, #2da44e); } .sx-card.warn b { color: var(--warn, #d29922); }
\`;
`;

let t = fs.readFileSync(src, 'utf8');

if (/system\.orig/.test(src)) {
	t = patch(t, "'require tools.widgets as widgets';", "'require tools.widgets as widgets';" + SAFE_E);
	t = patch(t, "L.hasSystemFeature('zram')?L.resolveDefault(fs.read('/sys/block/zram0/comp_algorithm'),''):'']);}",
		"L.hasSystemFeature('zram')?L.resolveDefault(fs.read('/sys/block/zram0/comp_algorithm'),''):'',L.resolveDefault(callBoard(),{}),L.resolveDefault(callInfo(),{})]);}");
	t = patch(t, "render([ntpd_enabled,timezones,unixtime,_luci,_system,_firewall,zram_algorithms]){",
		"render([ntpd_enabled,timezones,unixtime,_luci,_system,_firewall,zram_algorithms,board,info]){");
	t = patch(t, "_('Here you can configure the basic aspects of your device like its hostname or the timezone.')",
		"_('Name, clock, time sync, logging, language and compressed swap (ZRam) of the router. Changes take effect after Save & Apply.')");
	t = patch(t, "s=m.section(form.TypedSection,'system',_('System Properties'));", "s=m.section(form.TypedSection,'system');");
	t = patch(t, "s.tab('general',_('General Settings'));s.tab('logging',_('Logging'));s.tab('timesync',_('Time Synchronization'));s.tab('language',_('Language and Style'));",
		"s.tab('general',_('General'));s.tab('timesync',_('Time sync (NTP)'));s.tab('logging',_('Logging'));s.tab('language',_('Language & theme'));");
	t = patch(t, "o=s.taboption('general',form.Value,'hostname',_('Hostname'));",
		"o=s.taboption('general',form.Value,'hostname',_('Hostname'),_('Name of the router on the network and in the browser tab.'));");
	t = patch(t, "_('Notes'),_('Optional, free-form notes about this device'));o.optional=true;",
		"_('Notes'),_('Optional, free-form notes about this device'));o.optional=true;o.rows=3;");
	t = patch(t, "_('Full TimeZone Name'),_('Unchecked means the timezone offset (E.g. GMT+1) is displayed')",
		"_('Show timezone name'),_('On: the clock shows the zone name (e.g. \"Indochina Time\"). Off: the offset (e.g. \"GMT+7\").')");
	t = patch(t, "_('System log buffer size'),\"kiB\"",
		"_('Log buffer size (KiB)'),_('The System Log lives in RAM (default 128 KiB) and is lost on reboot. A bigger buffer keeps more history but uses RAM.')");
	t = patch(t, "o=s.taboption('logging',form.Value,'log_ip',_('External system log server'));",
		"o=s.taboption('logging',form.Value,'log_ip',_('Remote log server'),_('Send a copy of every log line to another machine (syslog / Loki collector). Empty = off.'));");
	t = patch(t, "_('External system log server port')", "_('Remote log port')");
	t = patch(t, "_('External system log server protocol')", "_('Remote log protocol')");
	t = patch(t, "_('Write system log to file'));",
		"_('Also write log to file'),_('A file under /tmp is still lost on reboot; a path on eMMC (e.g. /mnt/mmcblk0p27/system.log) keeps the log across reboots.'));");
	t = patch(t, "_('Log output level'),_('Only affects dmesg kernel log')",
		"_('Kernel console level'),_('Which kernel messages are printed to the serial console. The Kernel Log page always keeps everything.')");
	t = patch(t, "_('Cron Log Level')", "_('Cron log level'),_('Normal logs each job start; Disabled keeps cron quiet.')");
	t = patch(t, "s.tab('zram',_('ZRam Settings'));o=s.taboption('zram',form.Flag,'zram_enabled',_('Enable'));",
		"s.tab('zram',_('ZRam swap'));o=s.taboption('zram',form.Flag,'zram_enabled',_('Enable ZRam'),_('Compressed swap inside RAM: the router can keep more in memory at the cost of some CPU. Changing it restarts ZRam.'));");
	t = patch(t, "_('ZRam Size'),_('Size of the ZRam device in megabytes')", "_('Size (MB)'),_('Uncompressed size of the ZRam device.')");
	t = patch(t, "o=s.taboption('zram',form.ListValue,'zram_comp_algo',_('ZRam Compression Algorithm'));o.optional=true;",
		"o=s.taboption('zram',form.ListValue,'zram_comp_algo',_('Compression algorithm'));o.optional=true;o.placeholder=_('Kernel default');");
	t = patch(t, "if(!supported_algorithms.length){['lzo','lz4','zstd'].forEach(algo=>o.value(algo,algo));}",
		"if(!supported_algorithms.length){['lzo','lz4','zstd'].forEach(algo=>o.value(algo,algo));if(current_algorithm&&['lzo','lz4','zstd'].indexOf(current_algorithm)<0)o.value(current_algorithm,current_algorithm);}");
	t = patch(t, "_('Design')", "_('Theme')");
	t = patch(t, "_('Table Filters'));", "_('Table filters'),_('Show a filter box above large tables.'));");
	t = patch(t, "_('Use DHCP advertised servers'));", "_('Use DHCP advertised servers'),_('Also use NTP servers announced by the upstream (WAN) DHCP server.'));");
	t = patch(t,
		"return m.render().then(function(mapEl){poll.add(function(){return callGetUnixtime().then(function(t){mapEl.querySelector('#localtime').value=formatTime(t);});});return mapEl;});}",
		`const zn=uci.get('system','@system[0]','zonename')||'UTC';
const timeB=E('b',{},formatTime(unixtime));
const upS=E('span',{},'');
const rel=(board&&board.release)||{};
const ntpOn=ntpd_enabled==1&&uci.get('system','ntp')!=null&&uci.get('system','ntp','enabled')!=0;
const cards=E('div',{'class':'sx-cards'},[
	card(_('Device'),board.hostname||'?',board.model||''),
	card(_('Firmware'),(rel.distribution||'')+' '+(rel.version||''),_('kernel %s · built %s').format(board.kernel||'?',rel.builddate?new Date(+rel.builddate*1000).toLocaleDateString():(rel.revision||'?'))),
	E('div',{'class':'sx-card'},[E('small',{},_('Local time')),timeB,E('span',{},zn+(ntpOn?' · '+_('NTP on'):' · '+_('NTP off')))]),
	E('div',{'class':'sx-card'},[E('small',{},_('Uptime')),E('b',{'id':'sx-uptime'},info.uptime?fmtUptime(info.uptime):'?'),upS])
]);
if(info.memory)upS.textContent=_('RAM %s free of %s').format(fmtBytes(info.memory.available||info.memory.free),fmtBytes(info.memory.total));
return m.render().then(function(mapEl){
	poll.add(function(){return Promise.all([callGetUnixtime(),L.resolveDefault(callInfo(),{})]).then(function([t,i]){const tz=mapEl.querySelector('#localtime');if(tz)tz.value=formatTime(t);timeB.textContent=formatTime(t);if(i.uptime)cards.querySelector('#sx-uptime').textContent=fmtUptime(i.uptime);if(i.memory)upS.textContent=_('RAM %s free of %s').format(fmtBytes(i.memory.available||i.memory.free),fmtBytes(i.memory.total));});});
	const d=mapEl.querySelector('.cbi-map-descr');
	if(d)d.after(cards);else mapEl.prepend(cards);
	mapEl.prepend(E('style',{},SX_CSS));
	return mapEl;
});}`);
}
else {
	t = patch(t, "'require ui';", "'require ui';" + SAFE_E);
	t = patch(t, "fs.trimmed('/proc/mounts')];return Promise.all(tasks);}",
		"fs.trimmed('/proc/mounts')];tasks.push(L.resolveDefault(callBoard(),{}),L.resolveDefault(callInfo(),{}),L.resolveDefault(fs.read('/etc/sysupgrade.conf'),''),L.resolveDefault(fs.list('/lib/upgrade/keep.d'),[]),L.resolveDefault(fs.stat('/usr/lib/lua/luci/controller/gpsysupgrade.lua'),null));return Promise.all(tasks);}");
	const i = t.indexOf('render([p_fstat,hostname,procmtd,procpart,procmounts]){');
	if (i < 0) throw new Error('flash render not found');
	t = t.slice(0, i) + fs.readFileSync(__dirname + '/flash-render.js', 'utf8');
}

new Function(t.replace(/^'use strict';/, '').replace(/'require [^']+';/g, ''));
fs.writeFileSync(out, t);
console.log('built', out, t.length, 'bytes');
