/* kwrt-vantage-plus: helpers for the Software page (package-manager-plus).
   Sorts each package into a risk group (app / customized on this router / core system / special),
   shows the group as a badge, adds a summary (lists age, updates per group), puts a warning in front of
   "Upgrade all" and of Upgrade/Remove on risky packages, quietens Remove on core packages and adds an
   Installed filter (all / installed by you / dependencies). Every package action still goes through the
   stock dialogs and /usr/libexec/package-manager-call. */
const vpSw={
	css:'@@CSS@@',
	listsAt:0,instFilter:'all',
	/* packages whose files this router's customizations replace or patch (kwrt-vantage-plus) */
	CUSTOM:{
		'luci-mod-network':'Interfaces, Routing, Wireless, DHCP, DNS and Diagnostics pages',
		'luci-mod-status':'Channel Analysis (and its tightened scan permissions), Routes, Processes and Firewall status pages',
		'luci-mod-system':'System, Startup, Scheduled Tasks, LEDs, Mount Points, Backup / Flash and SSH pages',
		'luci-app-firewall':'Firewall zones, port forwards and rules pages',
		'luci-app-package-manager':'this Software page',
		'luci-app-syscontrol':'the Reboot page fix and the RAM release schedule fix',
		'luci-app-sysctl':'the English sysctl page',
		'luci-app-cpufreq':'the CPU frequency page',
		'luci-app-footstrap-files':'the File Manager page',
		'luci-app-wizard':'the Quick Setup page',
		'luci-app-vantage':'the admin Overview page',
		'luci-mod-dashboard':'the Dashboard page',
		'luci-base':'the base of every LuCI page'
	},
	SPECIAL:{
		'adguardhome':function(){return E('span',{},[_('Upgrading it here has cut DNS before (the init script on this router is hand-made). Use the safe upgrade on '),E('a',{'href':L.url('admin/network/dns')},_('Network → DNS')),'.']);},
		'tailscale':function(){return _('Tailscale restarts during the upgrade: if you are connected to the router through Tailscale, the page and SSH drop until it is back.');}
	},
	CORE:/^(base-files|busybox|kernel|kmod-|.*-firmware|ath1[01]k|.*nss|qca-|opkg|apk|libc|libgcc|libpthread|procd|netifd|ubus|ubox|libubox|libubus|rpcd|uci|libuci|fstools|fwtool|mtd|ubi-utils|dnsmasq|odhcpd|odhcp6c|firewall4?|nftables|libnftnl|uhttpd|nginx|ucode|libucode|openssl|libopenssl|dropbear|openssh|logd|urandom|jshn|jsonfilter|jsonpath|wpad|hostapd|iw|iwinfo|libiwinfo|wireless-regdb|ppp|uclient|ca-bundle|ca-certificates|zlib|libnl|ip-full|iptables|xtables|libxtables|ecm|cgi-io)/,
	group(name){
		if(this.SPECIAL[name])return 'special';
		if(this.CUSTOM[name])return 'custom';
		if(this.CORE.test(name))return 'core';
		return 'app';
	},
	ORDER:{special:0,custom:1,core:2,app:3},
	G(){return {special:_('Special'),custom:_('Customized here'),core:_('System'),app:_('App')};},
	why(name){
		const g=this.group(name);
		if(g=='special')return this.SPECIAL[name]();
		if(g=='custom')return _('This router has its own version of %s. After upgrading, those pages go back to stock (they detect the change and fall back safely) until the customizations are rebuilt: run check-router.sh fix.').format(this.CUSTOM[name]);
		if(g=='core')return _('Core system package: upgrading restarts or replaces a part the router needs (network, web UI, firewall, DNS or Wi-Fi). Expect a short drop; a bad combination can leave the router unreachable. Firmware updates (System Upgrade) are the safe way to update these.');
		return '';
	},
	load(){
		const self=this;
		return L.resolveDefault(fs.list('/tmp/opkg-lists'),[]).then(function(l){
			self.listsAt=(l||[]).reduce(function(m,f){return Math.max(m,f.mtime||0);},0);
		});
	},
	label(html,raw){
		const g=this.group(raw);
		if(g=='app')return html;
		return html+' <span class="vp-swb vp-swb-'+g+'">'+'%h'.format(this.G()[g])+'</span>';
	},
	/* summary of the update list, by group */
	counts(){
		const self=this,c={special:0,custom:0,core:0,app:0};
		for(let name in packages.installed.pkgs){
			const pkg=packages.installed.pkgs[name],avail=packages.available.pkgs[name];
			if(!isPkgInstalled(pkg)||name.includes('busybox')||name.includes('base-files')||!avail||compareVersion(avail.version,pkg.version)<=0)continue;
			c[self.group(name)]++;
		}
		return c;
	},
	summary(){
		const old=document.querySelector('.vp-swsum'),c=this.counts(),tot=c.special+c.custom+c.core+c.app,G=this.G();
		const age=this.listsAt?Math.floor((Date.now()/1000-this.listsAt)/86400):null;
		const n=E('div',{'class':'cbi-section vp-swsum'},[
			E('div',{'class':'vp-swrow'},[
				E('div',{},[E('span',{'class':'vp-muted'},_('Package lists')+' '),E('strong',{},this.listsAt?new Date(this.listsAt*1000).toLocaleDateString()+(age>0?' · '+_('%d days old').format(age):' · '+_('today')):_('not downloaded'))]),
				E('div',{},[E('span',{'class':'vp-muted'},_('Updates')+' '),E('strong',{},String(tot))].concat(tot?[' — '].concat(
					[['app','vp-swb-app'],['custom','vp-swb-custom'],['core','vp-swb-core'],['special','vp-swb-special']].filter(function(x){return c[x[0]];}).map(function(x){return E('span',{'class':'vp-swb '+x[1]},'%d %s'.format(c[x[0]],G[x[0]]));})):[]))
			]),
			E('div',{'class':'vp-muted vp-sm'},_('This is a Kwrt build: the safe way to update the system is a new firmware image in System → Backup / Flash Firmware. Use this page to add apps or update single apps; avoid "Upgrade all".'))
		]);
		if(old)old.parentNode.replaceChild(n,old);
		else{const tabs=document.querySelector('ul.cbi-tabmenu.mode');if(tabs)tabs.parentNode.insertBefore(n,tabs);}
		this.chips();
	},
	chips(){
		const self=this,tabs=document.querySelector('ul.cbi-tabmenu.mode');if(!tabs)return;
		let box=document.querySelector('.vp-swchips');
		if(!box){
			box=E('div',{'class':'vp-swchips'});
			[['all',_('All')],['user',_('Installed by you')],['dep',_('Pulled in as dependency')]].forEach(function(x){
				box.appendChild(E('button',{'type':'button','class':'vp-chip','data-f':x[0],'click':function(){self.instFilter=x[0];display(document.querySelector('input[name="filter"]').value);}},x[1]));
			});
			tabs.parentNode.insertBefore(box,tabs.nextSibling);
		}
		box.style.display=currentDisplayMode==='installed'?'':'none';
		box.querySelectorAll('.vp-chip').forEach(function(b){b.classList.toggle('vp-on',b.getAttribute('data-f')==self.instFilter);});
	},
	skipInstalled(pkg){
		if(currentDisplayMode!=='installed'||this.instFilter=='all')return false;
		return this.instFilter=='user'?!pkg.user:!!pkg.user;
	},
	/* row action buttons */
	removeBtn(btn,name){
		if(this.group(name)=='core'){btn.classList.remove('cbi-button-negative');btn.classList.add('vp-quiet');btn.setAttribute('title',_('Core system package'));}
		return btn;
	},
	removeWarn(name){
		const g=this.group(name),pkg=packages.installed.pkgs[name]||{};
		const deps=[];
		for(let n in packages.installed.pkgs){const p=packages.installed.pkgs[n];if(isPkgInstalled(p)&&(p.depends||[]).some(function(d){return d.replace(/\s*\(.*$/,'').trim()==name;}))deps.push(n);}
		const out=[];
		if(g=='core')out.push(E('p',{'class':'vp-iss vp-err'},_('Core system package. Removing it can leave the router without network, web UI or the ability to boot. Do not remove it unless you know exactly why.')));
		else if(g=='custom')out.push(E('p',{'class':'vp-iss vp-warn'},_('Removes %s, including this router\'s customized version.').format(this.CUSTOM[name])));
		if(deps.length)out.push(E('p',{'class':'vp-iss vp-warn'},_('Installed packages that need it (they are removed too, because the stock dialog forces dependent removal): %s').format(deps.slice(0,12).join(', ')+(deps.length>12?' …':''))));
		if(!pkg.user&&g=='app')out.push(E('p',{'class':'vp-muted vp-sm'},_('Not installed by you: it came in as a dependency or with the firmware.')));
		return out.length?E('div',{'class':'vp-swwarn'},out):'';
	},
	ask(title,body,okLabel,danger){
		return new Promise(function(resolve){
			ui.showModal(title,[].concat(body,[E('div',{'class':'right'},[
				E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
				E('button',{'class':'btn cbi-button '+(danger?'cbi-button-negative':'cbi-button-action')+' important','click':function(){ui.hideModal();resolve(true);}},okLabel)
			])]));
		});
	},
	guardUpgrade(ev){
		const self=this,t=ev.currentTarget||ev.target,name=t.getAttribute('data-package'),g=this.group(name);
		if(g=='app')return handleInstall(ev);
		return this.ask(_('Upgrade %s?').format(name),[E('p',{'class':'vp-iss '+(g=='core'?'vp-err':'vp-warn')},this.why(name))],_('Continue'),g!='custom').then(function(ok){if(ok)handleInstall({target:t,currentTarget:t});});
	},
	upgradeAll(ev){
		const self=this,t=ev.currentTarget||ev.target,c=this.counts(),G=this.G();
		const list=function(g){const a=[];for(let n in packages.installed.pkgs){const p=packages.installed.pkgs[n],av=packages.available.pkgs[n];if(isPkgInstalled(p)&&av&&compareVersion(av.version,p.version)>0&&self.group(n)==g)a.push(n);}return a.sort();};
		const body=[E('p',{},_('This upgrades every package at once (opkg upgrade). On a Kwrt build that is the riskiest action on this page:'))];
		['special','custom','core'].forEach(function(g){const a=list(g);if(a.length)body.push(E('div',{'class':'vp-iss '+(g=='core'?'vp-err':'vp-warn')},[E('strong',{},'%s (%d): '.format(G[g],a.length)),a.join(', ')]));});
		body.push(E('p',{},_('Safer: upgrade single apps with their own Upgrade button (%d app updates), and update the system with a new firmware image.').format(c.app)));
		return this.ask(_('Upgrade all packages?'),body,_('Upgrade all anyway'),true).then(function(ok){if(ok)handlePkg({target:t});});
	}
};
