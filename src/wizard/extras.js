// wizard-plus methods, inserted into the stock view by build.js
wzAnalyze:function(){
	var inet=null;
	(this.wzIfaces||[]).forEach(function(i){
		if(inet||!i.up)return;
		(i.route||[]).forEach(function(r){if(r.target=='0.0.0.0'&&r.mask==0)inet=i;});
	});
	// the wizard only knows interface "wan" (or LAN gateway for side-router); another uplink means its WAN fields would start a second connection
	return {inet:inet,locked:!!(inet&&inet.interface!='wan'&&inet.interface!='lan')};
},
wzAps:function(){
	return (uci.sections('wireless','wifi-iface')||[]).filter(function(s){return s.mode==='ap'||!s.mode;}).map(function(s){
		return {name:s['.name'],ssid:s.ssid||'',band:getRadioBand(s.device),enc:s.encryption||'none',network:s.network||'',
			off:s.disabled==='1'||uci.get('wireless',s.device,'disabled')==='1',device:s.device};
	});
},
wzFields:function(fields){
	var n=this.wzApList.length, locked=this.wzInfo.locked, ids=['wan_proto','wan_pppoe_user','wan_pppoe_pass','lan_gateway','ipv6'];
	fields.forEach(function(f){
		if(f.id==='wifi_ssid')f.desc=_('Renames all %d Wi-Fi networks to this name + _2.4G / _5G.').format(n);
		if(f.id==='wifi_key')f.desc=_('Same password on all Wi-Fi networks; turns on any that are off.');
		if(f.id==='lan_ipaddr')f.desc=_('Applied without rollback: reconnect to the new address.');
	});
	return locked?fields.filter(function(f){return ids.indexOf(f.id)<0;}):fields;
},
wzPage:function(node){
	if(!document.getElementById('wizard-plus-style'))document.head.appendChild(E('style',{'id':'wizard-plus-style'},WZ_CSS));
	var info=this.wzInfo,inet=info.inet,ifs=this.wzIfaces||[];
	var addr=function(i){var a=i&&(i['ipv4-address']||[])[0];return a?a.address+'/'+a.mask:'';};
	var proto={pppoe:'PPPoE',dhcp:_('DHCP client'),static:_('Static'),dhcpv6:'DHCPv6',wireguard:'WireGuard'};
	var lan=ifs.filter(function(i){return i.interface==='lan';})[0];
	var v6on=ifs.some(function(i){return i.up&&(i['ipv6-address']||[]).length&&i.interface!=='lan'&&i.interface!=='loopback';});
	var row=function(k,v){return E('tr',{'class':'tr'},[E('td',{'class':'td wz-k'},k),E('td',{'class':'td'},v)]);};
	var rows=[
		row(_('Internet'),inet?[E('b',{},inet.interface),' · '+(proto[inet.proto]||inet.proto)+' · '+addr(inet),
			inet.interface!=='wan'?E('div',{'class':'wz-sub'},_('The wizard\'s “WAN” is interface wan, which is %s here.').format(uci.get('network','wan','auto')==='0'?_('switched off'):_('not the Internet link'))):'']
			:E('span',{'class':'wz-bad'},_('no default route: the router has no Internet now'))),
		row(_('LAN'),[addr(lan)||uci.get('network','lan','ipaddr')||'?',' · ',uci.get('dhcp','lan','ignore')==='1'?E('span',{'class':'wz-warn'},_('DHCP server off')):_('DHCP server on')]),
		row('IPv6',v6on?_('has a public IPv6 address'):_('no IPv6 address on the uplink'))
	];
	if(this.hasWireless)rows.push(row(_('Wi-Fi'),this.wzApList.map(function(ap){
		return E('div',{},[ap.ssid||'?',' ',E('span',{'class':'wz-sub'},ap.band+' · '+(ap.enc==='none'?_('open'):ap.enc)+(ap.network?' · '+ap.network:'')+(ap.off?' · '+_('off'):''))]);
	})));
	var card=E('div',{'class':'cbi-section wz-now'},[
		E('h3',{},_('Current setup')),
		E('table',{'class':'table wz-table'},rows),
		info.locked?E('div',{'class':'wz-note'},[
			_('WAN mode, PPPoE login, gateway and IPv6 are hidden: here they would start a second connection next to “%s”. Change the Internet link in').format(inet.interface),' ',
			E('a',{'href':L.url('admin/network/network')},_('Network → Interfaces')),'.']):'',
		E('div',{'class':'wz-sub wz-foot'},_('Only the fields you change are written. Save & Apply lists every change before it is applied.'))
	]);
	var d=node.querySelector('.cbi-map-descr')||node.querySelector('h2');
	if(d)d.parentNode.insertBefore(card,d.nextSibling);else node.insertBefore(card,node.firstChild);
	return node;
},
wzLine:function(c,x,warn,apBy){
	var op=x[0],sid=x[1],opt=x[2],val=x[3],secret=/^(password|key)$/.test(opt||'');
	var shown=Array.isArray(val)?val.join(' '):val;
	if(secret&&shown)shown='••••••';
	var ap=c==='wireless'?apBy[sid]:null,who=ap?'“'+ap.ssid+'”':sid;
	if(c==='network'&&sid==='lan'&&opt==='ipaddr'&&op==='set')warn.push([2,_('LAN address becomes %s. This is applied without rollback: if it is wrong, connect to the new address by cable.').format(shown)]);
	if(c==='network'&&sid==='wan'&&opt==='auto'&&val==='0')warn.push([2,_('Interface wan is switched off (side-router mode).')]);
	if(c==='network'&&sid==='wan'&&opt==='proto')warn.push([2,_('Interface wan switches to %s.').format(shown)]);
	if(c==='network'&&sid==='lan'&&opt==='gateway'&&op==='set')warn.push([1,_('LAN gets gateway %s: Internet traffic goes to that router.').format(shown)]);
	if(c==='dhcp'&&sid==='lan'&&opt==='ignore'&&val==='1')warn.push([2,_('DHCP server off: LAN devices stop getting addresses from this router.')]);
	if(c==='wireless'&&opt==='ssid')warn.push([1,_('Wi-Fi %s is renamed to “%s”; devices must join the new name.').format(who,shown)]);
	if(c==='wireless'&&opt==='encryption'&&val==='none')warn.push([2,_('Wi-Fi %s becomes an open network with no password.').format(who)]);
	if(c==='wireless'&&opt==='key')warn.push([1,_('Wi-Fi %s gets a new password; devices must reconnect.').format(who)]);
	if(c==='wireless'&&opt==='disabled'&&op==='remove')warn.push([1,_('Turns on %s, which is off now.').format(who)]);
	if(c==='firewall'&&opt==='masq')warn.push([1,_('LAN masquerading changes (firewall).')]);
	var what=c+'.'+sid+(opt?'.'+opt:'');
	var verb={'set':'=','list-add':'+=','list-del':'-=','remove':_('removed'),'add':_('added'),'rename':_('renamed to'),'order':_('moved')}[op]||op;
	var kids=[E('code',{},what),' '+verb];if(shown!=null&&op!=='remove'){kids.push(' ');kids.push(E('code',{},String(shown)));}return E('div',{'class':'wz-ch'},kids);
},
wzConfirm:function(ev){
	var self=this,mine=['network','wireless','dhcp','firewall','luci','wizard','uhttpd'];
	return this.handleSave(ev).then(function(){return L.resolveDefault(uci.changes(),{});}).then(function(ch){
		var confs=Object.keys(ch||{}).filter(function(c){return (ch[c]||[]).length;});
		if(!confs.length)return false;
		var warn=[],lines=[],other=[],apBy={};
		self.wzApList.forEach(function(a){apBy[a.name]=a;});
		(uci.sections('wireless','wifi-device')||[]).forEach(function(d){apBy[d['.name']]={ssid:d['.name']+' ('+getRadioBand(d['.name'])+' radio)'};});
		confs.forEach(function(c){
			if(mine.indexOf(c)<0)other.push(c);
			ch[c].forEach(function(x){lines.push(self.wzLine(c,x,warn,apBy));});
		});
		if(other.length)warn.push([1,_('Also applies changes left unsaved on other pages: %s.').format(other.join(', '))]);
		warn.sort(function(a,b){return b[0]-a[0];});
		return new Promise(function(resolve){
			var close=function(ok){ui.hideModal();if(!ok)ui.addNotification(null,E('p',_('Not applied. The changes stay in “Unsaved changes” at the top of the page, where you can apply or revert them.')),'info');resolve(ok);};
			ui.showModal(_('Apply these changes?'),[
				warn.length?E('ul',{'class':'wz-warns'},warn.map(function(w){return E('li',{'class':w[0]>1?'wz-bad':'wz-warn'},w[1]);})):E('p',{},_('Nothing risky found.')),
				E('div',{'class':'wz-list'},lines),
				E('div',{'class':'right'},[
					E('button',{'class':'btn','click':function(){close(false);}},_('Cancel')),' ',
					E('button',{'class':'btn '+(warn.some(function(w){return w[0]>1;})?'cbi-button-negative':'cbi-button-positive'),'click':function(){close(true);}},_('Apply'))
				])
			]);
		});
	});
},
