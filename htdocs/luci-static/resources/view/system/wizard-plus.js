/* wizard-plus: luci-app-wizard view + current setup card, WAN fields hidden when the uplink is not interface wan, change list with warnings before Save & Apply. Built by build.js. Classic: admin/system/wizard/classic */
'use strict';'require view';'require form';'require uci';'require fs';'require ui';'require rpc';var callWzIfaces=rpc.declare({object:'network.interface',method:'dump',expect:{interface:[]}});var WZ_CSS=".wz-now { padding: 12px 16px; margin-bottom: 14px; }\n.wz-now h3 { margin: 0 0 .4em; font-size: 1em; }\n.wz-table td { padding-top: 6px; padding-bottom: 6px; }\n.wz-table td.wz-k { width: 8em; color: var(--text-2, inherit); }\n.wz-sub { color: var(--text-3, #888); font-size: .82em; }\n.wz-foot { margin-top: 8px; }\n.wz-warn { color: var(--warn, #d29922); }\n.wz-bad { color: var(--err, #e5534b); }\n.wz-note { margin-top: 10px; padding: 8px 12px; border-radius: 8px; font-size: .9em; border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.wz-warns { margin: 0 0 12px 1.2em; padding: 0; }\n.wz-warns li { margin: 4px 0; }\n.wz-list { max-height: 40vh; overflow: auto; margin-bottom: 12px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line, rgba(127,127,127,.3)); font-size: .85em; }\n.wz-ch { margin: 2px 0; }\n.wz-list code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); padding: 0 4px; border-radius: 4px; }";function toArray(val){if(Array.isArray(val))return val.filter(Boolean);return typeof val==='string'?val.trim().split(/\s+/).filter(Boolean):[];}
function getFirstIp(val,defaultVal){if(Array.isArray(val))val=val[0];if(typeof val==='string')return val.split('/')[0].trim();return defaultVal||'';}
function isEqual(a,b){if(Array.isArray(a)||Array.isArray(b)){var arrA=toArray(a).sort(),arrB=toArray(b).sort();return arrA.length===arrB.length&&arrA.every(function(v,i){return v===arrB[i];});}
return String(a==null?'':a)===String(b==null?'':b);}
function has(arr,item){return Array.isArray(arr)&&arr.indexOf(item)!==-1;}
function safeUnset(conf,sid,opt){try{if(uci.get(conf,sid,opt)!=null){uci.unset(conf,sid,opt);return true;}}catch(e){}
return false;}
function getRadioBand(devName){if(!devName)return'2.4G';var b=uci.get('wireless',devName,'band');if(b==='6g')return'6G';if(b==='5g')return'5G';if(b==='2g')return'2.4G';var ch=parseInt(uci.get('wireless',devName,'channel'),10);if(!isNaN(ch)){if(ch>=1&&ch<=14)return'2.4G';if(ch>=32&&ch<=196)return'5G';if(ch>196)return'6G';}
var hw=(uci.get('wireless',devName,'hwmode')||'').toLowerCase();if(hw.indexOf('a')!==-1)return'5G';if(hw.indexOf('b')!==-1||hw.indexOf('g')!==-1)return'2.4G';var dl=devName.toLowerCase();if(dl.indexOf('6g')!==-1)return'6G';if(dl.indexOf('5g')!==-1)return'5G';return'2.4G';}
return view.extend({initialValues:{},initialShortcuts:[],originalLanIp:null,hasWireless:false,hasNginx:false,map:null,fields:null,optMap:null,load:function(){var pkgs=['network','wireless','dhcp','uhttpd','firewall','luci','wizard'];var tasks=pkgs.map(function(p){return uci.load(p).catch(function(){return null;});});tasks.push(L.resolveDefault(callWzIfaces(),[]));tasks.push(fs.stat('/etc/nginx/uci.conf').then(function(){return true;}).catch(function(){return false;}));return Promise.all(tasks).then(function(res){var wifiSecs=(res&&res)?(uci.sections('wireless','wifi-device')||[]):[];return{hasWireless:wifiSecs.length>0,hasNginx:!!res[8],ifaces:res[7]||[]};});},getSystemConfig:function(){var lanGw=getFirstIp(uci.get('network','lan','gateway'),'');var wanSec=uci.get('network','wan');var isWanDisabled=!wanSec||uci.get('network','wan','auto')==='0'||uci.get('network','wan','disabled')==='1'||uci.get('network','wan','proto')==='none';var isSideRouter=!!lanGw&&isWanDisabled;var ap=null;if(this.hasWireless){var ifaces=uci.sections('wireless','wifi-iface')||[];for(var i=0;i<ifaces.length;i++){if(ifaces[i].mode==='ap'||!ifaces[i].mode){ap=ifaces[i];break;}}}
var rawSsid=(ap&&ap.ssid)||(this.hasWireless?'Kwrt':'');var baseSsid=rawSsid.replace(/_(2\.4G|5G|6G)$/i,'').trim();return{wan_proto:isSideRouter?'siderouter':(uci.get('network','wan','proto')||'dhcp'),wan_pppoe_user:uci.get('network','wan','username')||'',wan_pppoe_pass:uci.get('network','wan','password')||'',lan_ipaddr:getFirstIp(uci.get('network','lan','ipaddr'),'10.0.0.1'),lan_gateway:lanGw,lan_dns:toArray(uci.get('network','lan','dns')),dhcp:uci.get('dhcp','lan','ignore')==='1'?'0':'1',ipv6:uci.get('network','wan6','auto')==='0'?'0':'1',https:uci.get('wizard','default','https')||'0',cookie_p:uci.get('luci','main','persistent_cookies')||'1',landing_page:uci.get('luci','main','landing_page')||'auto',autoupgrade_fm:uci.get('luci','main','autoupgrade_fm')||'0',coremark:uci.get('wizard','default','coremark')||'0',wifi_ssid:baseSsid||(this.hasWireless?'Kwrt':''),wifi_key:(ap&&ap.key)||''};},render:function(data){this.hasWireless=!!data.hasWireless;this.hasNginx=!!data.hasNginx;this.wzIfaces=data.ifaces||[];this.wzInfo=this.wzAnalyze();this.wzApList=this.wzAps();var sys=this.getSystemConfig();this.initialValues=Object.assign({},sys);this.originalLanIp=sys.lan_ipaddr;var shortcuts=uci.sections('wizard','shortcuts')||[];this.initialShortcuts=shortcuts.map(function(sec){return{shortcut:sec.shortcut||'',to_url:sec.to_url||'',comments:sec.comments||''};});var m=new form.Map('wizard',_('Setup Wizard'),_('Quickly configure common network, wireless, and system settings.'));var s=m.section(form.NamedSection,'default','wizard');s.anonymous=true;s.addremove=false;s.tab('netsetup',_('Net Settings'));s.tab('firmware',_('Firmware Settings'));if(this.hasWireless)s.tab('wifisetup',_('Wireless Settings'));if(this.hasNginx){s.tab('shortcuts',_('Shortcuts'),_('Example: shortcut g to https://google.com, then typing g/ in a browser on this network opens it.'));}
var opt,fields=[{tab:'netsetup',type:form.ListValue,id:'wan_proto',title:_('WAN Protocol / Mode'),choices:{dhcp:_('DHCP Client (Default Router)'),pppoe:_('PPPoE Dial-up'),siderouter:_('Side-Router Mode (Bypass Gateway)')}},{tab:'netsetup',type:form.Value,id:'wan_pppoe_user',title:_('PPPoE Username'),depends:{wan_proto:'pppoe'}},{tab:'netsetup',type:form.Value,id:'wan_pppoe_pass',title:_('PPPoE Password'),depends:{wan_proto:'pppoe'},password:true},{tab:'netsetup',type:form.Value,id:'lan_ipaddr',title:_('LAN IPv4 Address'),datatype:'ip4addr',placeholder:'10.0.0.1'},{tab:'netsetup',type:form.DynamicList,id:'lan_dns',title:_('Custom DNS Server(s)'),datatype:'ipaddr',placeholder:'223.5.5.5',desc:_('Leave empty for ISP DNS.')},{tab:'netsetup',type:form.Value,id:'lan_gateway',title:_('Gateway Address'),datatype:'ip4addr',placeholder:'',depends:{wan_proto:'siderouter'},desc:_('Primary router IP address used when operating in side-router mode.')},{tab:'netsetup',type:form.Flag,id:'dhcp',title:_('Enable DHCP Server'),desc:_("If this DHCP is enabled, disable the main router's DHCP. If disabled, manually set client devices' gateway and DNS to this bypass router's IP.")},{tab:'netsetup',type:form.Flag,id:'ipv6',title:_('IPv6 Support'),desc:_('Enable or disable IPv6 router advertisements and DHCPv6.')},{tab:'firmware',type:form.Flag,id:'autoupgrade_fm',title:_('Firmware Upgrade Notice'),desc:_('Check and display notices for newer firmware versions.')},{tab:'firmware',type:form.Flag,id:'coremark',title:_('Run CoreMark on Boot'),desc:_('Run CPU benchmark asynchronously upon router initialization.')},{tab:'firmware',type:form.Flag,id:'cookie_p',title:_('Persistent Cookie Session'),desc:_('Maintain persistent login sessions in the web browser.')},{tab:'firmware',type:form.Flag,id:'https',title:_('Enforce HTTPS Access'),desc:_('Automatically redirect HTTP requests to secure HTTPS.')},{tab:'firmware',type:form.ListValue,id:'landing_page',title:_('Landing Dashboard Mode'),choices:{'auto':_('Auto'),'overview':_('Overview'),'istoreos':_('iStoreOS'),'dashboard':_('Dashboard'),routerdog:_('RouterDog'),nas:_('NAS'),'next-nas':_('Next-NAS'),router:_('Router')}}];if(this.hasWireless){fields.push({tab:'wifisetup',type:form.Value,id:'wifi_ssid',title:_('Wireless Network Name (SSID)'),placeholder:'Kwrt'},{tab:'wifisetup',type:form.Value,id:'wifi_key',title:_('Wireless Password (Key)'),password:true,placeholder:_('Leave empty for open network or 8+ characters')});}
fields=this.wzFields(fields);var optMap={};fields.forEach(function(f){opt=s.taboption(f.tab,f.type,f.id,f.title,f.desc);opt.cfgvalue=function(){return sys[f.id];};opt.default=sys[f.id];opt.write=function(){};opt.remove=function(){};if(f.password)opt.password=true;if(f.datatype)opt.datatype=f.datatype;if(f.placeholder)opt.placeholder=f.placeholder;if(f.choices)Object.keys(f.choices).forEach(function(k){opt.value(k,f.choices[k]);});if(f.depends)Object.keys(f.depends).forEach(function(k){opt.depends(k,f.depends[k]);});if(f.id==='wifi_key'){opt.validate=function(section_id,value){if(!value)return true;if(value.length<8||value.length>64){return _('Wireless key must be between 8 and 64 characters long');}
return true;};}
optMap[f.id]=opt;});if(this.hasNginx){var so=s.taboption('shortcuts',form.SectionValue,'_shortcuts',form.GridSection,'shortcuts',null,_('Shortcuts'));var ss=so.subsection;ss.addremove=true;ss.anonymous=true;ss.sortable=true;var o_sc=ss.option(form.Value,'shortcut',_('Shortcut'));o_sc.rmempty=false;o_sc.placeholder='g';o_sc.validate=function(section_id,value){if(!value)
return _('Shortcut phrase cannot be empty');if(!value.match(/^[a-zA-Z0-9_-]+$/))
return _('Only alphanumeric characters, dashes and underscores are allowed');return true;};var o_url=ss.option(form.Value,'to_url',_('Target URL'));o_url.rmempty=false;o_url.placeholder='https://example.com';o_url.validate=function(section_id,value){if(value&&value.match(/^https?:\/\/.+/i)){return true;}
return _('Please enter a valid URL starting with http:// or https://');};var o_comm=ss.option(form.Value,'comments',_('Comments'));o_comm.optional=true;o_comm.placeholder=_('Optional');}
this.map=m;this.fields=fields;this.optMap=optMap;var wzSelf=this;return m.render().then(function(n){return wzSelf.wzPage(n);});},handleSave:function(ev){var self=this;if(!this.map)return Promise.resolve(false);return this.map.parse().then(function(){var cur={};self.fields.forEach(function(f){var v=self.optMap[f.id].formvalue('default');if(f.type===form.Flag){cur[f.id]=(v=='1')?'1':'0';}else{cur[f.id]=(v!=null)?v:'';}});cur.lan_dns=toArray(cur.lan_dns);var changed=self.fields.map(function(f){return f.id;}).filter(function(id){return!isEqual(cur[id],self.initialValues[id]);});var curShortcuts=(uci.sections('wizard','shortcuts')||[]).map(function(sec){return{shortcut:sec.shortcut||'',to_url:sec.to_url||'',comments:sec.comments||''};});var shortcutsChanged=JSON.stringify(curShortcuts)!==JSON.stringify(self.initialShortcuts);if(changed.length===0&&!shortcutsChanged){ui.addNotification(null,E('p',_('There are no changes to apply')),'info');return false;}
if(self.hasWireless&&(has(changed,'wifi_ssid')||has(changed,'wifi_key'))){var rawInputSsid=(cur.wifi_ssid||'').trim();var baseSsid=rawInputSsid.replace(/_(2\.4G|5G|6G)$/i,'').trim();if(!baseSsid)baseSsid=rawInputSsid;var ifaces=uci.sections('wireless','wifi-iface')||[];ifaces.forEach(function(ifc){if(ifc.mode==='ap'||!ifc.mode){var band=getRadioBand(ifc.device);var autoSsid=baseSsid?(baseSsid+'_'+band):'';if(has(changed,'wifi_ssid')&&autoSsid){uci.set('wireless',ifc['.name'],'ssid',autoSsid);}
if(has(changed,'wifi_key')){if(cur.wifi_key){uci.set('wireless',ifc['.name'],'key',cur.wifi_key);var enc=ifc.encryption||uci.get('wireless',ifc['.name'],'encryption')||'';if(enc.indexOf('psk')===-1&&enc.indexOf('sae')===-1){uci.set('wireless',ifc['.name'],'encryption','psk2');}}else{safeUnset('wireless',ifc['.name'],'key');uci.set('wireless',ifc['.name'],'encryption','none');}}
if(ifc.device){safeUnset('wireless',ifc.device,'disabled');}
safeUnset('wireless',ifc['.name'],'disabled');}});}
if(has(changed,'wan_proto')||has(changed,'wan_pppoe_user')||has(changed,'wan_pppoe_pass')){var zones=uci.sections('firewall','zone')||[];var lanZone=null;for(var zi=0;zi<zones.length;zi++){if(zones[zi].name==='lan'){lanZone=zones[zi];break;}}
var hasWanSec=!!uci.get('network','wan');if(cur.wan_proto==='siderouter'){if(hasWanSec)uci.set('network','wan','auto','0');if(lanZone)uci.set('firewall',lanZone['.name'],'masq','1');}else{if(hasWanSec){uci.set('network','wan','auto','1');uci.set('network','wan','proto',cur.wan_proto);if(cur.wan_proto==='pppoe'){uci.set('network','wan','username',cur.wan_pppoe_user);uci.set('network','wan','password',cur.wan_pppoe_pass);}else{safeUnset('network','wan','username');safeUnset('network','wan','password');}}
if(lanZone)safeUnset('firewall',lanZone['.name'],'masq');}}
if(has(changed,'lan_ipaddr')&&cur.lan_ipaddr){var origIpRaw=uci.get('network','lan','ipaddr');var firstIp=Array.isArray(origIpRaw)?origIpRaw[0]:origIpRaw;var mask='';if(typeof firstIp==='string'){var slashIdx=firstIp.indexOf('/');if(slashIdx!==-1){mask='/'+firstIp.substring(slashIdx+1).trim();}}
var cleanIp=(typeof cur.lan_ipaddr==='string')?cur.lan_ipaddr.split('/')[0].trim():String(cur.lan_ipaddr);var targetVal=cleanIp+mask;if(Array.isArray(origIpRaw)){var newArr=origIpRaw.slice();newArr[0]=targetVal;uci.set('network','lan','ipaddr',newArr);}else{uci.set('network','lan','ipaddr',targetVal);if(!mask&&!uci.get('network','lan','netmask')){uci.set('network','lan','netmask','255.255.255.0');}}}
if(has(changed,'lan_dns')||has(changed,'wan_proto')||has(changed,'lan_gateway')){if(cur.wan_proto==='siderouter'){var effectiveDns=toArray(cur.lan_dns);if(effectiveDns.length===0){var cleanGw=getFirstIp(cur.lan_gateway,'');if(cleanGw){effectiveDns.push(cleanGw);}else{effectiveDns.push('223.5.5.5','119.29.29.29');}}
uci.set('network','lan','dns',effectiveDns);}else{if(cur.lan_dns&&cur.lan_dns.length>0){uci.set('network','lan','dns',cur.lan_dns);}else{safeUnset('network','lan','dns');}}}
if(has(changed,'lan_gateway')||has(changed,'wan_proto')){if(cur.wan_proto==='siderouter'){if(cur.lan_gateway){uci.set('network','lan','gateway',cur.lan_gateway);}else{safeUnset('network','lan','gateway');}}else{safeUnset('network','lan','gateway');}}
if(has(changed,'dhcp')||has(changed,'wan_proto')){if(cur.dhcp==='0'){uci.set('dhcp','lan','ignore','1');}else{safeUnset('dhcp','lan','ignore');}}
if(has(changed,'ipv6')){var enabled=(cur.ipv6==='1');if(uci.get('network','wan6')){uci.set('network','wan6','auto',enabled?'1':'0');}
uci.set('dhcp','lan','ra',enabled?'server':'disabled');uci.set('dhcp','lan','dhcpv6',enabled?'server':'disabled');uci.set('dhcp','lan','ndp',enabled?'server':'disabled');}
if(has(changed,'https')){uci.set('wizard','default','https',cur.https);}
if(has(changed,'cookie_p')){uci.set('luci','main','persistent_cookies',cur.cookie_p);}
if(has(changed,'landing_page')){uci.set('luci','main','landing_page',cur.landing_page);}
if(has(changed,'autoupgrade_fm')){uci.set('luci','main','autoupgrade_fm',cur.autoupgrade_fm);}
if(has(changed,'coremark')){uci.set('wizard','default','coremark',cur.coremark);}
self.initialValues=Object.assign({},cur);self.initialShortcuts=curShortcuts;return uci.save().then(function(){return true;});});},handleSaveApply:function(ev,mode){var self=this;var oldIp=(self.originalLanIp||self.initialValues.lan_ipaddr||'').split('/')[0].trim();var newIp=(self.optMap['lan_ipaddr']?self.optMap['lan_ipaddr'].formvalue('default'):'')||'';newIp=newIp.split('/')[0].trim();var ipChanged=!!(newIp&&oldIp&&(newIp!==oldIp));return this.wzConfirm(ev).then(function(hasChanges){if(!hasChanges)return false;if(ipChanged){var sec=15;var targetUrl=window.location.protocol+'//'+newIp+(window.location.pathname||'/cgi-bin/luci/');var countSpan=E('strong',{},String(sec));L.post(L.url('admin','uci','apply_unchecked')).catch(function(){});ui.showModal(_('LAN IP Address Changed'),[E('p',{},[_('LAN IP has been changed to '),E('strong',{},newIp),'.']),E('p',{},[_('Applying changes without rollback. Redirecting to the new address in '),countSpan,_(' seconds...')]),E('p',{'class':'alert-message notice','style':'margin-top: 1em;'},_('If the new page does not load, replug the cable or reconnect Wi-Fi to get an address in the new range.')),E('div',{'class':'spinning','style':'margin: 1.5em auto;'}),E('div',{'class':'right'},[E('button',{'class':'cbi-button cbi-button-action','click':function(){window.location.href=targetUrl;}},_('Redirect Now'))])]);var timer=window.setInterval(function(){sec--;countSpan.textContent=String(sec);if(sec<=0){window.clearInterval(timer);window.location.href=targetUrl;}},1000);return true;}else{return ui.changes.apply(mode=='0');}});},wzAnalyze:function(){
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
},handleReset:null});