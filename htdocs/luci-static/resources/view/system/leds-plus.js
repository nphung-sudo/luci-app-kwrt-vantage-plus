/* leds-plus: stock system/leds.js + light overview, dead-rule warnings, no silent LED swap on edit. Built by build.js. Classic: admin/system/leds/classic */
'use strict';'require view';'require uci';'require rpc';'require form';'require fs';'require dom';const LP_CSS=".lp-root .cbi-map > h2 { display: none; }\n.lp-root .lp-intro { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.lp-root .lp-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; margin-bottom: 1.2em; }\n.lp-root .lp-card { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 10px; padding: 12px 14px; background: var(--s1, transparent); }\n.lp-root .lp-card-title { font-weight: 600; margin-bottom: 8px; }\n.lp-root .lp-ch { display: flex; gap: 10px; align-items: flex-start; padding: 5px 0; }\n.lp-root .lp-ch + .lp-ch { border-top: 1px dashed var(--line, rgba(127,127,127,.2)); }\n.lp-root .lp-dot { flex: none; width: 12px; height: 12px; margin-top: 4px; border-radius: 50%; border: 2px solid var(--lp-c); background: transparent; opacity: .55; }\n.lp-root .lp-dot.lp-dot-on { background: var(--lp-c); opacity: 1; box-shadow: 0 0 8px var(--lp-c); }\n.lp-root .lp-ch-main code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); font-size: .88em; padding: 1px 5px; border-radius: 4px; }\n.lp-root .lp-state { color: var(--text-2, inherit); font-size: .9em; }\n.lp-root .lp-sub { color: var(--text-3, #888); font-size: .82em; margin-top: 2px; }\n.lp-root .lp-sub-rule { color: var(--info, #4c8dff); }\n.lp-root .lp-alert { border: 1px solid color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 10%, transparent); border-radius: 10px; padding: 10px 14px; margin-bottom: 1.2em; }\n.lp-root .lp-alert > strong { color: var(--warn, #d29922); }\n.lp-root .lp-alert ul { margin: 6px 0 4px 1.2em; padding: 0; }\n.lp-root .lp-h { margin: .4em 0 .5em; font-size: 1em; }\n.lp-root .lp-bad { color: var(--warn, #d29922); }\n.lp-root .lp-none { color: var(--text-3, #888); }";const callLeds=rpc.declare({object:'luci',method:'getLEDs',expect:{'':{}}});return view.extend({load(){return Promise.all([callLeds(),L.resolveDefault(fs.list('/www'+L.resource('view/system/led-trigger')),[])]).then(function([leds,plugins]){const tasks=[];for(let p of plugins){const m=p.name.match(/^(.+)\.js$/);if(p.type!='file'||m==null)
continue;tasks.push(L.require('view.system.led-trigger.'+m[1]).then(L.bind(function(name){return L.resolveDefault(L.require('view.system.led-trigger.'+name)).then(function(form){return{name:name,form:form,};});},this,m[1])));}
return Promise.all(tasks).then(function(plugins){return[leds,plugins];});});},loadExtras:function(){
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
},render([leds,plugins]){let m,s,o;const lpView=this;const triggers=[];for(let k in leds)
for(let t of leds[k].triggers)
triggers.push(t);m=new form.Map('system',_('<abbr title="Light Emitting Diode">LED</abbr> Configuration'),null);s=m.section(form.GridSection,'led','');s.anonymous=true;s.addremove=true;s.sortable=true;s.addbtntitle=_('Add LED action');s.nodescriptions=true;s.option(form.Value,'name',_('Name'));o=s.option(form.ListValue,'sysfs',_('<abbr title="Light Emitting Diode">LED</abbr> Name'));Object.keys(leds).sort().forEach(function(name){o.value(name)});o.load=function(sid){var v=uci.get('system',sid,'sysfs');if(v&&!leds[v]&&(this.keylist||[]).indexOf(v)<0)this.value(v,_('%s (not on this router)').format(v));return v;};o.textvalue=function(sid){var v=this.cfgvalue(sid);if(!v)return E('span',{'class':'lp-none'},'\u2014');return leds[v]?E('code',{},v):E('span',{'class':'lp-bad'},['\u26a0 ',E('code',{},v),' ',_('not on this router')]);};o=s.option(form.ListValue,'trigger',_('Trigger'));for(let plugin of plugins){if(plugin.form.kernel==false){o.value(plugin.name,plugin.form.trigger);}
else{if(triggers.indexOf(plugin.name)>=0)
o.value(plugin.name,plugin.form.trigger);}}
o.onchange=function(ev,section,value){const nes=this.map.findElement('id','cbid.system.%s.trigger'.format(section)).nextElementSibling;for(let plugin of plugins){if(plugin.name===value&&nes)
nes.innerText=plugin.form.description||'';}}
o.load=function(section_id){const trigger=uci.get('system',section_id,'trigger');for(let plugin of plugins){if(plugin.name===trigger)
this.description=plugin.form.description||' ';}
return trigger;};o.textvalue=function(sid){var t=this.cfgvalue(sid);if(!t)return E('span',{'class':'lp-none'},'\u2014');var n=lpView.lpTriggerName(plugins,t);if(t==='netdev'){var dv=uci.get('system',sid,'dev');return E('span',{},[n+' \u00b7 ',dv?E('code',{},dv):'?']);}if(t==='timer')return n+' \u00b7 '+_('%s ms on / %s ms off').format(uci.get('system',sid,'delayon')||'?',uci.get('system',sid,'delayoff')||'?');if(t==='none')return n+' \u00b7 '+(uci.get('system',sid,'default')=='1'?_('On'):_('Off'));return n;};s.addModalOptions=function(s){for(let plugin of plugins){plugin.form.addFormOptions(s);}
const opts=s.getOption();const removeIfNoneActive=function(original_remove_fn,section_id){let isAnyActive=false;for(let optname in opts){if(opts[optname].ucioption!=this.ucioption)
continue;if(!opts[optname].isActive(section_id))
continue;isAnyActive=true;break;}
if(!isAnyActive)
original_remove_fn.call(this,section_id);};for(let optname in opts){if(!opts[optname].ucioption||optname==opts[optname].ucioption)
continue;opts[optname].remove=removeIfNoneActive.bind(opts[optname],opts[optname].remove);}};o=s.option(form.Value,'interval',_('Interval'),_('milliseconds'));o.placeholder='50';o.textvalue=function(sid){return uci.get('system',sid,'trigger')==='netdev'?(this.cfgvalue(sid)||'50')+' ms':E('span',{'class':'lp-none'},'\u2014');};o=s.option(form.Flag,'load_heartbeat',_('Faster blink under high load'),_('Heartbeat while CPU load is high (led-load service).'));o.modalonly=true;o.rmempty=true;const lpOrig=m.renderContents;m.renderContents=function(){return lpOrig.apply(this,arguments).then(function(el){lpView.lpRefresh();return el;});};return Promise.all([m.render(),this.loadExtras()]).then(L.bind(function(r){return this.renderPage(r[0],r[1],leds,plugins);},this));}});