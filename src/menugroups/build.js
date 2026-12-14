// node src/menugroups/build.js -> root/usr/share/kwrt-vantage-plus/menu-vantage.js  (Vantage sidebar: group headings inside a category)
// Input: menu-vantage.orig.js = /www/luci-static/resources/menu-vantage.js from luci-theme-vantage 1.0.4-r17.
// Edit VT_GROUPS below to change the groups; pages not listed fall into "Other" at the end.
const fs = require('fs'), path = require('path'), d = __dirname;
const OUT = process.argv[2] || path.join(d, '../../root/usr/share/kwrt-vantage-plus/menu-vantage.js');
let t = fs.readFileSync(path.join(d, 'menu-vantage.orig.js'), 'utf8');
function rep(a, b) {
	const n = t.split(a).length - 1;
	if (n != 1) throw new Error('expected 1 match, got ' + n + ': ' + a.slice(0, 80));
	t = t.replace(a, () => b);
}

// 1. group table + helper, after the rpc declarations
rep("const THEME_KEY = 'vantage.theme';",
`/* kwrt-vantage-plus: group headings in the sidebar. Category -> [ heading, [ page names ] ];
   pages keep their own order (luci-menu-sort: A-Z) inside a group; unlisted pages go last under "Other". */
const VT_GROUPS = {
	status: [
		[ 'General', [ 'overview', 'dashboard' ] ],
		[ 'Network', [ 'nftables', 'iptables', 'routesj', 'routes' ] ],
		[ 'Wireless', [ 'wifihistory', 'channel_analysis' ] ],
		[ 'Monitoring', [ 'processes', 'realtime', 'logs' ] ]
	],
	system: [
		[ 'General', [ 'system', 'admin' ] ],
		[ 'Storage', [ 'diskman', 'mounts', 'partexp', 'footstrap-files' ] ],
		[ 'Services & schedule', [ 'startup', 'crontab' ] ],
		[ 'Hardware', [ 'cpufreq', 'leds' ] ],
		[ 'Maintenance', [ 'syscontrol', 'gpsysupgrade', 'flash' ] ],
		[ 'Advanced', [ 'sysctl', 'advancedplus' ] ]
	]
};

function vtGroupPages(cat) {
	const groups = VT_GROUPS[cat.name];
	if (!groups) return;
	cat.pages = cat.pages.filter(p => p.title);	// hidden aliases (empty title) would show as blank rows
	const at = {};
	groups.forEach((g, i) => g[1].forEach(n => { at[n] = i; }));
	cat.pages.forEach((p, k) => {
		const i = (p.name in at) ? at[p.name] : groups.length;
		p.groupIndex = i;
		p.groupTitle = i < groups.length ? _(groups[i][0]) : _('Other');
		p.k = k;
	});
	cat.pages.sort((a, b) => (a.groupIndex - b.groupIndex) || (a.k - b.k));
}

function vtGroupHead(list, p, state, cls) {
	if (!p.groupTitle || p.groupTitle === state.last) return;
	state.last = p.groupTitle;
	list.appendChild(E('li', { 'class': cls + ' vt-gh', 'role': 'button', 'tabindex': '0', 'aria-expanded': 'false' }, [ E('span', {}, [ p.groupTitle ]) ]));
}

/* groups start closed; the one holding the current page starts open. Click (or Enter/Space) toggles. */
function vtGroupFold(list) {
	let head = null;
	const groups = [];
	for (const li of Array.from(list.children)) {
		if (li.classList.contains('vt-gh')) { head = { h: li, items: [] }; groups.push(head); }
		else if (head) head.items.push(li);
	}
	groups.forEach(g => {
		const set = open => {
			g.h.setAttribute('aria-expanded', open ? 'true' : 'false');
			g.items.forEach(li => { li.hidden = !open; });
		};
		set(g.items.some(li => li.querySelector('[aria-current]')));
		const toggle = ev => { ev.preventDefault(); ev.stopPropagation(); set(g.h.getAttribute('aria-expanded') !== 'true'); };
		g.h.addEventListener('click', toggle);
		g.h.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') toggle(ev); });
	});
}

if (!document.getElementById('vt-group-style'))
	document.head.appendChild(E('style', { 'id': 'vt-group-style' }, [
		'.vt-rail-sub .vt-group,.vt-fly-list .vt-fly-group{display:flex;align-items:center;gap:8px;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-3);cursor:pointer;user-select:none;white-space:nowrap;border-radius:4px}' +
		'.vt-gh:hover,.vt-gh:focus-visible{color:var(--text);outline:none}' +
		'.vt-gh::before{content:"";flex:none;width:0;height:0;border-left:4px solid currentColor;border-top:3.5px solid transparent;border-bottom:3.5px solid transparent;transition:transform .15s}' +
		'.vt-gh[aria-expanded=true]::before{transform:rotate(90deg)}' +
		'.vt-rail-sub li[hidden],.vt-fly-list li[hidden]{display:none!important}' +
		'.vt-rail-sub .vt-group::after,.vt-fly-list .vt-fly-group::after{content:"";flex:1 1 auto;height:1px;background:var(--line,rgba(127,127,127,.28))}' +
		'.vt-rail-sub .vt-group{margin:12px 8px 4px -5px}' +
		'.vt-rail-sub .vt-group:first-child{margin-top:6px}' +
		'.vt-fly-list .vt-fly-group{margin:14px 6px 4px 0;padding-left:8px}' +
		'.vt-fly-list .vt-fly-group:first-child{margin-top:4px}' +
		'.vt-fly-list .vt-fly-group + li .vt-fly-link,.vt-fly-list li:not(.vt-fly-group) > .vt-fly-link{padding-left:28px}'
	]));

const THEME_KEY = 'vantage.theme';`);

// 2. order the pages of grouped categories
rep("\t\t\t.filter(c => c.leaf || c.pages.length);\n",
	"\t\t\t.filter(c => c.leaf || c.pages.length);\n\t\tthis.cats.forEach(vtGroupPages);\n");

// 3. pinned rail: headings between groups
rep("\t\t\t\tconst sub = E('ul', { 'class': 'vt-rail-sub' });\n\t\t\t\tfor (const p of cat.pages) {\n\t\t\t\t\tconst cur",
	"\t\t\t\tconst sub = E('ul', { 'class': 'vt-rail-sub' });\n\t\t\t\tconst gs = {};\n\t\t\t\tfor (const p of cat.pages) {\n\t\t\t\t\tvtGroupHead(sub, p, gs, 'vt-group');\n\t\t\t\t\tconst cur");

// 5. fold groups after the lists are built
rep("\t\t\t\tli.appendChild(link);\n\t\t\t\tli.appendChild(sub);\n", "\t\t\t\tvtGroupFold(sub);\n\t\t\t\tli.appendChild(link);\n\t\t\t\tli.appendChild(sub);\n");
rep("\t\t\t\tul.appendChild(item);\n\t\t\t}\n\t\t\tfly.appendChild(ul);\n", "\t\t\t\tul.appendChild(item);\n\t\t\t}\n\t\t\tvtGroupFold(ul);\n\t\t\tfly.appendChild(ul);\n");

// 4. flyout: headings between groups
rep("\t\t\tconst ul = E('ul', { 'class': 'vt-fly-list', 'role': 'list' });\n\t\t\tfor (const p of cat.pages) {\n",
	"\t\t\tconst ul = E('ul', { 'class': 'vt-fly-list', 'role': 'list' });\n\t\t\tconst gs = {};\n\t\t\tfor (const p of cat.pages) {\n\t\t\t\tvtGroupHead(ul, p, gs, 'vt-fly-group');\n");

new Function(t.replace(/'(use strict|require [^']+)';/g, ''));
fs.writeFileSync(OUT, t);
console.log('built', t.length, '->', OUT);
