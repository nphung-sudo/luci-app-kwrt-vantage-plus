/* kwrt-vantage-plus: switch-style VLANs for the Interfaces page (Devices tab + per-port Configure dialog).
   Works on the router's bridge (br-lan) with bridge VLAN filtering, the same config the stock
   "Bridge VLAN filtering" tab writes (network.bridge-vlan sections, ports 'name:u*' / 'name:u' / 'name:t').
   Every edit only stages UCI changes in the page; nothing reaches the router until Save & Apply,
   which uses LuCI's apply-with-rollback. */
const vpVl={
	ver:0,shown:-1,edit:{},
	bridge(){
		const b=uci.sections('network','device').filter(function(s){return s.type=='bridge'&&s.name;});
		return b.filter(function(s){return s.name=='br-lan';})[0]||b[0]||null;
	},
	vlans(br){
		return uci.sections('network','bridge-vlan').filter(function(s){return s.device==br.name&&s.vlan;})
			.sort(function(a,b){return (+a.vlan)-(+b.vlan);});
	},
	on(br){return !!br&&this.vlans(br).length>0;},
	parse(spec){const m=String(spec).match(/^([^:]+)(?::([ut*]+))?$/);if(!m)return null;const f=m[2]||'';return {port:m[1],t:/t/.test(f),pvid:/\*/.test(f)};},
	/* '' (not member) | 'u*' | 'u' | 't' */
	state(v,port){
		const self=this;let st='';
		L.toArray(v.ports).forEach(function(s){const p=self.parse(s);if(p&&p.port==port)st=p.t?'t':(p.pvid?'u*':'u');});
		return st;
	},
	setState(v,port,st){
		const self=this,keep=L.toArray(v.ports).filter(function(s){const p=self.parse(s);return !p||p.port!=port;});
		if(st)keep.push(port+':'+st);
		uci.set('network',v['.name'],'ports',keep.length?keep:null);
		v.ports=keep;
	},
	brPorts(br){return L.toArray(uci.get('network',br['.name'],'ports'));},
	addToBridge(br,port){const p=this.brPorts(br);if(p.indexOf(port)<0){p.push(port);uci.set('network',br['.name'],'ports',p);}},
	dropFromBridge(br,port){const p=this.brPorts(br).filter(function(x){return x!=port;});uci.set('network',br['.name'],'ports',p.length?p:null);},
	ifaces(){return uci.sections('network','interface').filter(function(s){return s['.name']!='loopback';});},
	isWanPort(port){
		return this.ifaces().some(function(s){return s.device==port&&/^(pppoe|dhcp|dhcpv6|pppoa|l2tp|pptp)$/.test(s.proto||'')&&(vpIf.roles[s['.name']]=='wan'||/^wan/.test(s['.name']));});
	},
	directUsers(port){return this.ifaces().filter(function(s){return s.device==port;}).map(function(s){return s['.name'];});},
	vlanUsers(br,vid){return this.ifaces().filter(function(s){return s.device==br.name+'.'+vid;}).map(function(s){return s['.name'];});},
	/* ports that can take part: bridge members + free ethernet ports (not WAN, not Wi-Fi) */
	ports(br){
		const self=this,set={};
		this.brPorts(br).forEach(function(p){set[p]=1;});
		this.vlans(br).forEach(function(v){L.toArray(v.ports).forEach(function(s){const p=self.parse(s);if(p)set[p.port]=1;});});
		(vpIf.devs||[]).forEach(function(d){
			const n=d.getName(),t=d.getType();
			if(t=='ethernet'&&!d.isBridge()&&!/[.@]/.test(n)&&!vpIf.SYSRE.test(n)&&!vpIf.AUTORE.test(n)&&!vpIf.wifi[n]&&!self.isWanPort(n)&&/^(lan|eth|port)/.test(n))set[n]=1;
		});
		return Object.keys(set).filter(function(n){return !vpIf.wifi[n];}).sort(L.naturalCompare);
	},
	bump(){this.ver++;const sec=document.querySelector('#cbi-network-device');if(sec)this.render(sec);},
	staged(){ui.addNotification(null,E('p',_('Staged. Nothing changes on the router until you press Save & Apply. Expect LAN and Wi-Fi to drop for a few seconds then; LuCI undoes the change if this page cannot reach the router afterwards.')),'info');},

	/* ---- turn on: keep today's layout as VLAN 1 ---- */
	enable(br){
		const self=this,ports=this.brPorts(br),users=this.ifaces().filter(function(s){return s.device==br.name;}).map(function(s){return s['.name'];});
		return this.ask(_('Turn on VLANs for %s?').format(br.name),[
			E('p',{},_('Today %s is one flat network (%s). This keeps it exactly as it is, as VLAN 1:').format(br.name,ports.join(', ')||'-')),
			E('ul',{},[
				E('li',{},_('VLAN 1 gets every current port untagged (%s), so plugged-in devices see no difference.').format(ports.map(function(p){return p+' U';}).join(', ')||'-')),
				E('li',{},_('Interface %s moves from %s to %s.%d. Wi-Fi on that interface follows it.').format(users.join(', ')||'-',br.name,br.name,1)),
				E('li',{},_('VLAN filtering is switched on for %s.').format(br.name))
			]),
			E('p',{'class':'vp-iss vp-warn'},_('This router offloads bridging to its NSS engine. VLAN filtering with NSS has not been tried here yet: apply it when you are at home, so you can restore the backup if LAN or Wi-Fi misbehaves.'))
		],_('Turn on')).then(function(ok){
			if(!ok)return;
			uci.set('network',br['.name'],'vlan_filtering','1');
			const sid=uci.add('network','bridge-vlan');
			uci.set('network',sid,'device',br.name);uci.set('network',sid,'vlan','1');
			if(ports.length)uci.set('network',sid,'ports',ports.map(function(p){return p+':u*';}));
			users.forEach(function(n){uci.set('network',n,'device',br.name+'.1');});
			self.bump();self.staged();
		});
	},
	addVlan(br,vid){
		vid=+vid;
		if(!(vid>=1&&vid<=4094))return ui.addNotification(null,E('p',_('VLAN ID must be 1–4094.')),'warning');
		if(this.vlans(br).some(function(v){return +v.vlan==vid;}))return ui.addNotification(null,E('p',_('VLAN %d already exists.').format(vid)),'warning');
		const sid=uci.add('network','bridge-vlan');
		uci.set('network',sid,'device',br.name);uci.set('network',sid,'vlan',String(vid));
		this.bump();
	},
	removeVlan(br,v){
		const self=this,users=this.vlanUsers(br,v.vlan);
		return this.ask(_('Remove VLAN %s?').format(v.vlan),[
			E('p',{},_('Ports lose this VLAN: %s.').format(L.toArray(v.ports).join(', ')||_('none'))),
			users.length?E('p',{'class':'vp-iss vp-warn'},_('Interface %s uses it (%s.%s) and loses its network until you give it another device.').format(users.join(', '),br.name,v.vlan)):''
		],_('Remove')).then(function(ok){if(!ok)return;uci.remove('network',v['.name']);self.bump();});
	},
	setCell(br,v,port,st){
		const self=this,direct=this.directUsers(port),inBr=this.brPorts(br).indexOf(port)>=0;
		const go=function(move){
			if(st=='u*')self.vlans(br).forEach(function(o){if(o!==v&&self.state(o,port)=='u*')self.setState(o,port,'u');});
			self.setState(v,port,st);
			if(st&&!inBr)self.addToBridge(br,port);
			if(move)move.forEach(function(n){uci.set('network',n,'device',br.name+'.'+v.vlan);});
			self.bump();
		};
		if(st&&!inBr&&direct.length){
			const cb=E('input',{'type':'checkbox','checked':''});
			return this.ask(_('Add %s to %s?').format(port,br.name),[
				E('p',{},_('%s is used directly by interface %s. To be a VLAN port it joins %s, so %s needs to move onto a VLAN too.').format(port,direct.join(', '),br.name,direct.join(', '))),
				E('label',{},[cb,' ',_('Move %s onto VLAN %s (device %s.%s)').format(direct.join(', '),v.vlan,br.name,v.vlan)])
			],_('Add port')).then(function(ok){if(ok)go(cb.checked?direct:null);else self.bump();});
		}
		go(null);
	},
	setNet(br,v,name){
		const self=this;
		this.vlanUsers(br,v.vlan).forEach(function(n){if(n!=name)uci.set('network',n,'device',null);});
		if(name){
			const old=uci.get('network',name,'device');
			uci.set('network',name,'device',br.name+'.'+v.vlan);
			if(old&&old!=br.name+'.'+v.vlan&&!/\./.test(old)&&self.brPorts(br).indexOf(old)<0)
				ui.addNotification(null,E('p',_('%s used port %s before. That port is now free; put it in a VLAN if you still want it.').format(name,old)),'info');
		}
		this.bump();
	},
	issues(br){
		const self=this,out=[],vl=this.vlans(br);
		this.ports(br).forEach(function(p){
			const inBr=self.brPorts(br).indexOf(p)>=0,sts=vl.map(function(v){return self.state(v,p);});
			if(!inBr)return;
			const du=self.directUsers(p);if(du.length)out.push(['err',_('%s is in the bridge but interface %s still uses it directly. Give %s a VLAN in the Network column.').format(p,du.join(', '),du.join(', '))]);
			if(!sts.some(function(s){return s;}))out.push(['warn',_('%s is in the bridge but in no VLAN: anything plugged in gets no network.').format(p)]);
			else if(!sts.some(function(s){return s=='u*';})&&sts.some(function(s){return s=='t';}))out.push(['info',_('%s is tagged only (no native VLAN): only VLAN-aware devices (switch, AP, server) work there.').format(p)]);
		});
		vl.forEach(function(v){
			const u=self.vlanUsers(br,v.vlan),has=L.toArray(v.ports).length;
			if(!u.length)out.push(['info',_('VLAN %s has no interface: the router has no address in it (pure layer-2 VLAN between ports).').format(v.vlan)]);
			if(!has&&!u.length)out.push(['warn',_('VLAN %s has no ports and no interface.').format(v.vlan)]);
		});
		this.ifaces().forEach(function(s){if(s.device==br.name)out.push(['err',_('Interface %s still uses %s directly. With VLANs on, give it %s.<VLAN> (pick it in the Network column).').format(s['.name'],br.name,br.name)]);});
		if(uci.get('network',br['.name'],'vlan_filtering')!='1')out.push(['warn',_('VLAN filtering is not switched on for %s (option vlan_filtering).').format(br.name)]);
		return out;
	},
	ask(title,body,okLabel){
		return new Promise(function(resolve){
			ui.showModal(title,[].concat(body,[E('div',{'class':'right'},[
				E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
				E('button',{'class':'btn cbi-button cbi-button-action important','click':function(){ui.hideModal();resolve(true);}},okLabel)
			])]));
		});
	},
	CELL(){return [['',_('—','VLAN port')],['u*',_('U · native')],['u',_('U')],['t',_('T')]];},
	cellSel(br,v,port){
		const self=this,cur=this.state(v,port);
		const sel=E('select',{'class':'cbi-input-select vp-cell vp-c-'+(cur.replace('*','p')||'no'),'title':port+' / VLAN '+v.vlan},this.CELL().map(function(c){return E('option',{'value':c[0],'selected':c[0]==cur?'':null},c[1]);}));
		sel.addEventListener('change',function(){self.setCell(br,v,port,sel.value);});
		return sel;
	},
	netSel(br,v){
		const self=this,cur=this.vlanUsers(br,v.vlan)[0]||'';
		const opts=[E('option',{'value':''},_('— none —'))].concat(this.ifaces().filter(function(s){return !(vpIf.roles[s['.name']]=='wan'||vpIf.roles[s['.name']]=='vpn');}).map(function(s){
			const d=s.device||'';return E('option',{'value':s['.name'],'selected':s['.name']==cur?'':null},s['.name']+(d&&s['.name']!=cur?' ('+_('now on %s').format(d)+')':''));
		}));
		const sel=E('select',{'class':'cbi-input-select'},opts);
		sel.addEventListener('change',function(){self.setNet(br,v,sel.value);});
		return sel;
	},
	render(sec){
		const self=this,br=this.bridge();
		let box=sec.querySelector(':scope > .vp-vlan');
		if(!br){if(box)box.remove();return;}
		if(box&&this.shown==this.ver&&box.getAttribute('data-br')==br.name)return;
		this.shown=this.ver;
		const n=E('div',{'class':'vp-vlan','data-br':br.name});
		n.appendChild(E('h4',{},_('VLANs (switch-style) on %s').format(br.name)));
		if(!this.on(br)){
			n.appendChild(E('p',{'class':'vp-muted vp-sm'},_('VLANs are off: %s is one flat network. Turn them on to split ports like a managed switch: each port is Access (one VLAN, untagged) or Trunk (one native VLAN plus tagged VLANs), and each VLAN can carry an interface (its own subnet, DHCP and firewall zone).').format(br.name)));
			n.appendChild(E('button',{'class':'cbi-button cbi-button-action','click':ui.createHandlerFn(this,'enable',br)},_('Turn on VLANs for %s…').format(br.name)));
		}
		else{
			const ports=this.ports(br),vl=this.vlans(br);
			const head=E('tr',{},[E('th',{},_('VLAN')),E('th',{},_('Network'))].concat(ports.map(function(p){
				const inBr=self.brPorts(br).indexOf(p)>=0,d=self.directUsers(p);
				return E('th',{'title':inBr?'':_('Not in %s yet').format(br.name)},[p,!inBr?E('div',{'class':'vp-muted vp-sm'},d.length?_('now %s').format(d.join(', ')):_('not in bridge')):'']);
			})).concat([E('th',{},'')]));
			const rows=vl.map(function(v){
				return E('tr',{},[E('td',{'class':'vp-vid'},v.vlan),E('td',{},self.netSel(br,v))].concat(ports.map(function(p){return E('td',{},self.cellSel(br,v,p));}))
					.concat([E('td',{},E('button',{'class':'cbi-button cbi-button-remove vp-quiet','click':ui.createHandlerFn(self,'removeVlan',br,v)},_('Remove')))]));
			});
			n.appendChild(E('div',{'class':'vp-vtw'},E('table',{'class':'vp-vt'},[E('thead',{},head),E('tbody',{},rows)])));
			const next=(vl.reduce(function(m,v){return Math.max(m,+v.vlan);},1)+(vl.some(function(v){return +v.vlan==10;})?1:0)),
				suggest=vl.some(function(v){return +v.vlan==10;})?next:10;
			const inp=E('input',{'type':'number','min':1,'max':4094,'value':suggest,'class':'cbi-input-text vp-vin'});
			n.appendChild(E('div',{'class':'vp-vadd'},[inp,' ',E('button',{'class':'cbi-button cbi-button-add','click':function(){self.addVlan(br,inp.value);}},_('Add VLAN'))]));
			n.appendChild(E('div',{'class':'vp-muted vp-sm vp-legend'},_('U · native = untagged and the port\'s default VLAN (PVID): what a normal device plugged in uses. One per port. U = also untagged (rare). T = tagged, for switches, access points or servers that understand VLANs. Access port = one "U · native". Trunk port = one "U · native" (optional) plus "T" in the others.')));
			const iss=this.issues(br);
			if(iss.length)n.appendChild(E('div',{'class':'vp-warns'},iss.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})));
			n.appendChild(E('div',{'class':'vp-muted vp-sm'},_('Changes are staged only; press Save & Apply to use them. Reset discards them.')));
		}
		if(box)box.parentNode.replaceChild(n,box);else sec.appendChild(n);
	},

	/* ---- per-port Configure dialog ---- */
	mode(br,port){
		const self=this;
		if(!br||this.brPorts(br).indexOf(port)<0)return {mode:'off',access:'',nat:'',tag:[]};
		const vl=this.vlans(br),nat=vl.filter(function(v){return self.state(v,port)=='u*';})[0],tag=vl.filter(function(v){return self.state(v,port)=='t';}).map(function(v){return v.vlan;});
		return {mode:(!tag.length&&nat)?'access':(tag.length?'trunk':'none'),access:nat?nat.vlan:'',nat:nat?nat.vlan:'',tag:tag};
	},
	addPortTab(s,dev){
		const self=this,name=dev?dev.getName():null;
		if(name&&vpIf.portNet(name)&&s.tabs&&s.tabs.devgeneral){
			const ip=s.taboption('devgeneral',form.DummyValue,'_vpip',_('Network (IP)'));
			ip.modalonly=true;
			ip.renderWidget=function(){const ns=vpIf.netSummary(name);return ns?E('div',{'class':'vp-ipbox'},[E('div',{},[E('span',{'class':'vp-badge vp-r-'+ns.role},ns.name),' ',ns.text]),E('div',{'class':'vp-muted vp-sm'},[ns.via?_('This port is part of %s; the address belongs to that network, not to the port.').format(ns.via)+' ':_('The address belongs to the network on this port, not to the port itself.')+' ',vpIf.ipLink(ns)])]):E('em',{},_('No network on this port.'));};
			ip.parse=function(){return Promise.resolve();};
			[s.tabs.devgeneral.children,s.children].forEach(function(ch){const i=ch.indexOf(ip);if(i>0){ch.splice(i,1);ch.unshift(ip);}});
		}
		if(!name||dev.isBridge()||dev.getType()=='wifi'||/[.@]/.test(name)||vpIf.SYSRE.test(name)||vpIf.AUTORE.test(name))return;
		s.tab('vpvlan',_('VLAN (switch-style)'));
		const o=s.taboption('vpvlan',form.DummyValue,'_vpvlan');
		o.modalonly=true;
		o.renderWidget=function(){return self.portEditor(name);};
		o.parse=function(){return Promise.resolve(self.commitPort(name));};
	},
	portEditor(name){
		const self=this,br=this.bridge();
		delete this.edit[name];
		if(this.isWanPort(name))return E('p',{'class':'vp-muted'},_('%s carries the Internet connection. Keep it out of the VLAN bridge.').format(name));
		if(!br||!this.on(br))return E('div',{},[
			E('p',{},_('VLANs are off.')),
			E('p',{'class':'vp-muted vp-sm'},_('Turn them on first in the VLAN table at the bottom of the Devices tab; then this port can be set to Access or Trunk here.'))
		]);
		const cur=this.mode(br,name),vl=this.vlans(br),st={mode:cur.mode=='none'?'access':cur.mode,access:cur.access||(vl[0]?vl[0].vlan:''),nat:cur.nat,tag:cur.tag.slice()};
		this.edit[name]={st:st,orig:JSON.stringify(cur)};
		const lab=function(v){const u=self.vlanUsers(br,v.vlan);return 'VLAN '+v.vlan+(u.length?' · '+u.join(', '):'');};
		const radio=function(val,txt,help){
			const r=E('input',{'type':'radio','name':'vpm-'+name,'value':val,'checked':st.mode==val?'':null});
			r.addEventListener('change',function(){st.mode=val;draw();});
			return E('label',{'class':'vp-mrow'},[r,' ',E('strong',{},txt),E('div',{'class':'vp-muted vp-sm'},help)]);
		};
		const body=E('div',{'class':'vp-pbody'});
		const draw=function(){
			body.innerHTML='';
			if(st.mode=='access'){
				const sel=E('select',{'class':'cbi-input-select'},vl.map(function(v){return E('option',{'value':v.vlan,'selected':v.vlan==st.access?'':null},lab(v));}));
				sel.addEventListener('change',function(){st.access=sel.value;});
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('VLAN')),sel]));
			}
			else if(st.mode=='trunk'){
				const nsel=E('select',{'class':'cbi-input-select'},[E('option',{'value':''},_('none (tagged only)'))].concat(vl.map(function(v){return E('option',{'value':v.vlan,'selected':v.vlan==st.nat?'':null},lab(v));})));
				nsel.addEventListener('change',function(){st.nat=nsel.value;draw();});
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('Native VLAN (untagged)')),nsel]));
				body.appendChild(E('div',{'class':'vp-kvrow'},[E('span',{},_('Tagged VLANs')),E('div',{'class':'vp-tags'},vl.filter(function(v){return v.vlan!=st.nat;}).map(function(v){
					const cb=E('input',{'type':'checkbox','checked':st.tag.indexOf(v.vlan)>=0?'':null});
					cb.addEventListener('change',function(){st.tag=st.tag.filter(function(x){return x!=v.vlan;});if(cb.checked)st.tag.push(v.vlan);});
					return E('label',{},[cb,' ',lab(v)]);
				}))]));
			}
			const d=self.directUsers(name);
			if(st.mode!='off'&&d.length)body.appendChild(E('p',{'class':'vp-iss vp-warn'},_('%s is used directly by interface %s. It joins %s now; move %s onto a VLAN in the Network column of the VLAN table, or it loses its port.').format(name,d.join(', '),br.name,d.join(', '))));
			if(st.mode=='off'&&cur.mode!='off')body.appendChild(E('p',{'class':'vp-iss vp-warn'},_('%s leaves %s and all VLANs: devices on it lose their network until it is used again.').format(name,br.name)));
		};
		draw();
		return E('div',{'class':'vp-pv'},[
			radio('access',_('Access'),_('One VLAN, untagged. For a normal device: PC, TV, camera, printer.')),
			radio('trunk',_('Trunk'),_('Several VLANs, tagged, plus an optional native (untagged) one. For another switch, an access point or a server with VLANs.')),
			radio('off',_('Not in the switch'),_('Standalone port, outside %s. An interface can use it directly (like lan3 for iot today).').format(br.name)),
			body,
			E('p',{'class':'vp-muted vp-sm'},_('Saved with this dialog, applied with Save & Apply.'))
		]);
	},
	commitPort(name){
		const e=this.edit[name],br=this.bridge();
		if(!e||!br)return;
		const st=e.st,self=this,vl=this.vlans(br);
		const want=st.mode=='access'?{mode:'access',access:st.access,nat:st.access,tag:[]}:st.mode=='trunk'?{mode:'trunk',access:st.nat,nat:st.nat,tag:st.tag.filter(function(t){return t!=st.nat;})}:{mode:'off',access:'',nat:'',tag:[]};
		const cur=JSON.parse(e.orig);
		if(cur.mode==want.mode&&cur.nat==want.nat&&cur.tag.slice().sort().join()==want.tag.slice().sort().join()){delete this.edit[name];return;}
		vl.forEach(function(v){
			const st2=v.vlan==want.nat?'u*':(want.tag.indexOf(v.vlan)>=0?'t':(self.state(v,name)=='u'&&want.mode!='off'?'u':''));
			self.setState(v,name,st2);
		});
		if(want.mode=='off')this.dropFromBridge(br,name);else this.addToBridge(br,name);
		delete this.edit[name];
		this.ver++;
	}
};
