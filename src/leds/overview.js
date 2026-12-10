loadExtras:function(){
	var DT='/sys/firmware/devicetree/base';
	var roles=['boot','failsafe','running','upgrade'];
	return Promise.all([
		L.resolveDefault(fs.list('/sys/class/net'),[]),
		Promise.all(roles.map(function(r){
			return L.resolveDefault(fs.read(DT+'/aliases/led-'+r),'').then(function(p){
				p=String(p||'').replace(/\0/g,'').trim();
				if(!p)return null;
				return L.resolveDefault(fs.read(DT+p+'/function'),'').then(function(fn){
					return L.resolveDefault(fs.read(DT+p+'/label'),'').then(function(lb){
						return{role:r,node:p.split('/').pop(),fn:String(fn||'').replace(/\0/g,'').trim(),label:String(lb||'').replace(/\0/g,'').trim()};
					});
				});
			});
		}))
	]).then(function(r){
		return{netdevs:r[0].map(function(e){return e.name;}),roles:r[1].filter(function(x){return x;})};
	});
},
lpTriggerName:function(plugins,name){
	for(var i=0;i<plugins.length;i++)
		if(plugins[i].name===name)
			return String(plugins[i].form.trigger).replace(/\s*\(kernel:[^)]*\)\s*$/,'');
	var m=String(name||'').match(/^(phy\d+)(rx|tx|assoc|radio)$/);
	if(m)return{rx:_('Wi-Fi %s receive'),tx:_('Wi-Fi %s transmit'),assoc:_('Wi-Fi %s client connected'),radio:_('Wi-Fi %s radio on')}[m[2]].format(m[1]);
	if(/^mmc\d+$/.test(name))return _('Storage activity (%s)').format(name);
	return name||_('none');
},
lpProblems:function(sid,leds,extra){
	var p=[];
	var led=uci.get('system',sid,'sysfs');
	if(!led)p.push(_('no LED selected'));
	else if(!leds[led])p.push(_('LED %s is not on this router').format('"'+led+'"'));
	if(uci.get('system',sid,'trigger')==='netdev'){
		var dev=uci.get('system',sid,'dev');
		if(!dev)p.push(_('no network device selected'));
		else if(extra.netdevs.indexOf(dev)<0)p.push(_('network device %s does not exist').format('"'+dev+'"'));
	}
	return p;
},
lpRoleLed:function(r,leds){
	var cands=[r.label,r.node+':'+r.fn,r.node];
	for(var i=0;i<cands.length;i++)if(cands[i]&&leds[cands[i]])return cands[i];
	return null;
},
renderOverview:function(leds,plugins,extra){
	var self=this;
	var COLORS={red:'#e5534b',green:'#3fb950',blue:'#4c8dff',amber:'#d29922',orange:'#f0883e',yellow:'#e3b341',white:'#e6e6e6',purple:'#a371f7',violet:'#a371f7',cyan:'#39c5cf'};
	var ROLE={boot:_('boot'),failsafe:_('failsafe'),running:_('normal running'),upgrade:_('firmware upgrade')};
	var roleOf={};
	extra.roles.forEach(function(r){var n=self.lpRoleLed(r,leds);if(n)(roleOf[n]=roleOf[n]||[]).push(r.role);});
	var rules=uci.sections('system','led');
	var ruleFor={};
	rules.forEach(function(s){if(s.sysfs)(ruleFor[s.sysfs]=ruleFor[s.sysfs]||[]).push(s);});
	var groups={},order=[];
	Object.keys(leds).sort().forEach(function(n){
		var parts=n.split(':'),color=null,fn=n,dev='';
		if(parts.length===2){color=parts[0];fn=parts[1];}
		else if(parts.length>=3){dev=parts[0];color=parts[1];fn=parts.slice(2).join(':');}
		if(!fn)fn=dev||n;
		var key=dev+'|'+fn;
		if(!groups[key]){groups[key]={fn:fn,dev:dev,ch:[]};order.push(key);}
		groups[key].ch.push({name:n,color:color,info:leds[n]});
	});
	var cards=order.map(function(key){
		var g=groups[key];
		var virtual=g.ch.every(function(c){return /^mmc\d+::$/.test(c.name);});
		var title=virtual?_('%s storage activity (no physical light)').format(g.dev||g.fn):(g.ch.length>1?_('%s light (%d colours)').format(g.fn.charAt(0).toUpperCase()+g.fn.slice(1),g.ch.length):_('%s light').format(g.fn.charAt(0).toUpperCase()+g.fn.slice(1)));
		var rows=g.ch.map(function(c){
			var i=c.info||{},on=(i.brightness||0)>0,trig=i.active_trigger||'none';
			var state=trig==='none'?(on?_('On'):_('Off')):(trig==='default-on'?_('On'):_('Follows: %s').format(self.lpTriggerName(plugins,trig)));
			var who=[];
			(roleOf[c.name]||[]).forEach(function(r){who.push(ROLE[r]);});
			var rs=ruleFor[c.name]||[];
			var dot=E('span',{'class':'lp-dot'+(on||trig!=='none'?' lp-dot-on':''),'style':'--lp-c:'+(COLORS[c.color]||'var(--text-2,#aaa)')});
			return E('div',{'class':'lp-ch'},[
				dot,
				E('div',{'class':'lp-ch-main'},[
					E('div',{},[E('code',{},c.name),' ',E('span',{'class':'lp-state'},state)]),
					who.length?E('div',{'class':'lp-sub'},_('System lights it during: %s').format(who.join(', '))):'',
					rs.length?E('div',{'class':'lp-sub lp-sub-rule'},_('Overridden by rule: %s').format(rs.map(function(s){return s.name||s['.name'];}).join(', '))):''
				])
			]);
		});
		return E('div',{'class':'lp-card'},[E('div',{'class':'lp-card-title'},title)].concat(rows));
	});
	var bad=[];
	rules.forEach(function(s){var p=self.lpProblems(s['.name'],leds,extra);if(p.length)bad.push({s:s,p:p});});
	var nodes=[
		E('div',{'class':'lp-cards'},cards)
	];
	if(bad.length)
		nodes.push(E('div',{'class':'lp-alert'},[
			E('strong',{},_('Rules that do nothing')),
			E('ul',{},bad.map(function(b){return E('li',{},[E('strong',{},b.s.name||b.s['.name']),': '+b.p.join('; ')+'.']);})),
			E('div',{'class':'lp-sub'},_('Delete these rules, or edit them and pick a light and device that exist.'))
		]));
	return E('div',{'class':'lp-overview'},nodes);
},
renderPage:function(node,extra,leds,plugins){
	if(!document.getElementById('led-plus-style'))
		document.head.appendChild(E('style',{'id':'led-plus-style'},LP_CSS));
	this.lpCtx={leds:leds,plugins:plugins,extra:extra};
	this.lpHost=E('div',{'class':'lp-host'},this.renderOverview(leds,plugins,extra));
	return E('div',{'class':'lp-root'},[
		E('p',{'class':'lp-intro'},_('Lights on this router and their state now. Rules override what the system shows.')),
		this.lpHost,
		E('h3',{'class':'lp-h'},_('Rules')),
		node
	]);
},
/* the map wipes and redraws its own element after Delete/Save; redraw the overview with it */
lpRefresh:function(){
	var self=this,ctx=this.lpCtx;
	if(!ctx||!this.lpHost)return;
	return L.resolveDefault(callLeds(),ctx.leds).then(function(leds){
		ctx.leds=leds;
		dom.content(self.lpHost,self.renderOverview(leds,ctx.plugins,ctx.extra));
	});
},
