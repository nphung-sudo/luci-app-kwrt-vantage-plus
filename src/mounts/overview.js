mpWhat:function(mp){
	if(mp==='/rom')return[_('Firmware image'),_('read-only, always 100% full: normal')];
	if(mp==='/overlay')return[_('Your settings and installed packages'),''];
	if(mp==='/')return[_('System root'),_('firmware + your changes, combined')];
	if(mp==='/tmp'||mp.indexOf('/tmp/')===0)return[_('RAM disk'),_('cleared on reboot')];
	if(mp==='/dev'||mp.indexOf('/dev/')===0)return[_('Device files'),_('in RAM')];
	return[_('Data disk'),''];
},
mpLoadNow:function(){
	return Promise.all([
		callMountPoints(),
		L.resolveDefault(fs.lines('/proc/swaps'),[]),
		L.resolveDefault(fs.read('/etc/rc.local'),'')
	]).then(function(r){
		var swaps=[];
		r[1].slice(1).forEach(function(l){
			var p=l.trim().split(/\s+/);
			if(p.length>=5)swaps.push({dev:p[0],type:p[1],size:+p[2]*1024,used:+p[3]*1024,prio:+p[4]});
		});
		return{mounts:r[0],swaps:swaps,rclocal:String(r[2]||'')};
	});
},
mpSwapOrigin:function(sw){
	if(/^\/dev\/zram\d+$/.test(sw.dev))return _('ZRam (System → System → ZRam settings)');
	var hit=uci.sections('fstab','swap').filter(function(s){return s.device===sw.dev;});
	if(hit.length)return _('this page (SWAP below)');
	if(sw.type!=='file'){
		var bl=uci.sections('fstab','swap').filter(function(s){return s.uuid||s.label;});
		if(bl.length)return _('this page (SWAP below)');
	}
	var esc=sw.dev.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
	if(new RegExp('^[^#\\n]*swapon[^\\n]*'+esc,'m').test(this.mpNow.rclocal))return _('/etc/rc.local (not managed by this page)');
	return _('outside this page');
},
/* the mount that owns a path: longest mount point that is a prefix of it */
mpOwner:function(p,mounts){
	var best=null;
	mounts.forEach(function(tm){var mp=tm.mount==="/"?"/":tm.mount.replace(/\/$/,"")+"/";if(p.indexOf(mp)===0&&(!best||mp.length>best.length))best=mp;});
	return best;
},
mpSwapsOn:function(mount,now){
	var mp=mount==="/"?"/":mount.replace(/\/$/,"")+"/",self=this;
	return now.swaps.filter(function(s){return s.type==="file"&&self.mpOwner(s.dev,now.mounts)===mp;});
},
mpBar:function(pct,warn){
	return E('div',{'class':'mp-bar'+(warn?' mp-bar-warn':'')},E('div',{'style':'width:'+Math.max(0,Math.min(100,pct)).toFixed(1)+'%'}));
},
mpRenderNow:function(view,m,devices){
	var now=this.mpNow||{mounts:[],swaps:[]};
	var rows=now.mounts.map(function(tm){
		var used=tm.size-tm.free,pct=tm.size?100*used/tm.size:0;
		var w=view.mpWhat(tm.mount);
		var fixed=/^\/(overlay|rom|tmp(?:\/.+)?|dev(?:\/.+)?|)$/.test(tm.mount);
		var swapHere=view.mpSwapsOn(tm.mount,now);
		if(swapHere.length)w=[w[0],_('holds active swap file %s').format(swapHere.map(function(s){return s.dev.slice(tm.mount.replace(/\/$/,"").length+1);}).join(', '))];
		return E('tr',{'class':'tr'},[
			E('td',{'class':'td'},E('code',{},tm.mount)),
			E('td',{'class':'td'},[E('div',{},w[0]),w[1]?E('div',{'class':'mp-sub'},w[1]):'']),
			E('td',{'class':'td mp-dev'},tm.device),
			E('td',{'class':'td mp-use'},[
				view.mpBar(pct,pct>=90&&tm.mount!=='/rom'),
				E('div',{'class':'mp-sub'},_('%1024.1mB free of %1024.1mB').format(tm.avail,tm.size))
			]),
			E('td',{'class':'td mp-act'},fixed?'':E('button',{'class':'btn cbi-button cbi-button-remove','click':ui.createHandlerFn(view,'handleUmount',m,tm.mount),'disabled':m.readonly||null},_('Unmount')))
		]);
	});
	var mt=E('table',{'class':'table mp-table'},[E('tr',{'class':'tr table-titles'},[
		E('th',{'class':'th'},_('Mount point')),E('th',{'class':'th'},_('What it is')),E('th',{'class':'th'},_('Device')),E('th',{'class':'th'},_('Space')),E('th',{'class':'th'},'')
	])].concat(rows.length?rows:[E('tr',{'class':'tr'},E('td',{'class':'td'},E('em',{},_('Unable to obtain mount information'))))]));
	var srows=now.swaps.map(function(sw){
		var pct=sw.size?100*sw.used/sw.size:0;
		var kind=/^\/dev\/zram\d+$/.test(sw.dev)?_('Compressed RAM'):(sw.type==='file'?_('Swap file on disk'):_('Swap partition'));
		return E('tr',{'class':'tr'},[
			E('td',{'class':'td'},E('code',{},sw.dev)),
			E('td',{'class':'td'},[E('div',{},kind),E('div',{'class':'mp-sub'},_('priority %d').format(sw.prio)+(sw.prio>=0?' · '+_('used first'):''))]),
			E('td',{'class':'td mp-use'},[view.mpBar(pct,false),E('div',{'class':'mp-sub'},_('%1024.1mB used of %1024.1mB').format(sw.used,sw.size))]),
			E('td',{'class':'td'},view.mpSwapOrigin(sw))
		]);
	});
	var st=E('table',{'class':'table mp-table'},[E('tr',{'class':'tr table-titles'},[
		E('th',{'class':'th'},_('Swap')),E('th',{'class':'th'},_('Type')),E('th',{'class':'th'},_('Usage')),E('th',{'class':'th'},_('Set up by'))
	])].concat(srows.length?srows:[E('tr',{'class':'tr'},E('td',{'class':'td'},E('em',{},_('No swap in use'))))]));
	/* fstab entries that point at something not attached */
	var miss=[];
	uci.sections('fstab','mount').forEach(function(s){
		var v=(s.uuid||'').toLowerCase(),found;
		if(v)found=Object.keys(devices).some(function(d){return(devices[d].uuid||'-').toLowerCase()===v;});
		else if(s.label)found=Object.keys(devices).some(function(d){return devices[d].label===s.label;});
		else if(s.device)found=Object.keys(devices).some(function(d){return devices[d].dev===s.device;});
		else return;
		if(found)return;
		var on=s.enabled!=='0';
		miss.push(E('li',{},[E('code',{},s.target||'?'),' – ',on?_('enabled: mounts by itself when that disk is attached'):_('disabled: does nothing; likely left over from an earlier firmware or disk')]));
	});
	var nodes=[E('h3',{},_('Mounted file systems')),mt,E('h3',{},_('Swap in use')),st];
	if(miss.length)nodes.push(E('div',{'class':'mp-note'},[E('strong',{},_('Mount entries for disks that are not attached')),E('ul',{},miss)]));
	return E('div',{'class':'mp-now'},nodes);
},
mpModal:function(title,body,okLabel,okClass){
	return new Promise(function(resolve){
		ui.showModal(title,[
			E('div',{},body),
			E('div',{'class':'right'},[
				E('button',{'class':'btn','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
				E('button',{'class':'btn '+(okClass||'cbi-button-negative'),'click':function(){ui.hideModal();resolve(true);}},okLabel)
			])
		]);
	});
},
handleDetect:function(m,ev){
	var n=uci.sections('fstab','mount').length,k=uci.sections('fstab','swap').length;
	return this.mpModal(_('Generate config?'),[
		E('p',{},_('This replaces every mount and swap entry on this page (%d mount, %d swap) with defaults for the disks attached right now. Your current entries, mount options and targets are lost.').format(n,k)),
		E('p',{},_('Disks that are unplugged now lose their entries.'))
	],_('Replace config')).then(L.bind(function(ok){if(ok)return this.mpDoDetect(m);},this));
},
handleUmount:function(m,path,ev){
	var now=this.mpNow||{swaps:[]};
	var sw=now.swaps.length?this.mpSwapsOn(path,now):[];
	var body=[E('p',{},_('Unmount %s? Programs that keep files there lose access until it is mounted again or the router reboots.').format(path))];
	if(sw.length)body.push(E('p',{'class':'mp-warn'},_('Swap file %s on this disk is in use, so unmount will fail with "busy" until that swap is turned off.').format(sw.map(function(s){return s.dev;}).join(', '))));
	return this.mpModal(_('Unmount?'),body,_('Unmount')).then(L.bind(function(ok){if(ok)return this.mpDoUmount(m,path);},this));
},
