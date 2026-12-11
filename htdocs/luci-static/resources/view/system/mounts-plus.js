/* mounts-plus: stock system/mounts.js + 'In use now' (mounts, swap and who set it up), confirm before Generate Config / Unmount, global settings moved last. Built by build.js. Classic: admin/system/mounts/classic */
'use strict';'require view';'require fs';'require ui';'require uci';'require rpc';'require form';const MP_CSS="#cbi-fstab > h2 { display: none; }\n#cbi-fstab .mp-now h3 { margin: .2em 0 .5em; font-size: 1em; }\n#cbi-fstab .mp-now h3 + table { margin-bottom: 1.2em; }\n#cbi-fstab .mp-table td { vertical-align: middle; }\n#cbi-fstab .mp-table code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); font-size: .9em; padding: 1px 5px; border-radius: 4px; }\n#cbi-fstab .mp-sub { color: var(--text-3, #888); font-size: .82em; margin-top: 2px; }\n#cbi-fstab .mp-dev { color: var(--text-2, inherit); font-size: .9em; }\n#cbi-fstab .mp-use { min-width: 180px; }\n#cbi-fstab .mp-act { text-align: right; white-space: nowrap; }\n#cbi-fstab .mp-bar { height: 6px; border-radius: 3px; background: var(--s3, rgba(127,127,127,.2)); overflow: hidden; }\n#cbi-fstab .mp-bar > div { height: 100%; background: var(--ok, #3fb950); }\n#cbi-fstab .mp-bar.mp-bar-warn > div { background: var(--warn, #d29922); }\n#cbi-fstab .mp-note { border: 1px solid color-mix(in srgb, var(--info, #4c8dff) 40%, transparent); background: color-mix(in srgb, var(--info, #4c8dff) 8%, transparent); border-radius: 10px; padding: 10px 14px; font-size: .9em; }\n#cbi-fstab .mp-note ul { margin: 6px 0 0 1.2em; padding: 0; }\n#cbi-fstab .tr.placeholder .td, #cbi-fstab .tr.placeholder td { width: auto !important; white-space: nowrap; }\n.mp-warn { color: var(--warn, #d29922); }";const callBlockDevices=rpc.declare({object:'luci',method:'getBlockDevices',expect:{'':{}}});const callMountPoints=rpc.declare({object:'luci',method:'getMountPoints',expect:{result:[]}});const callBlockDetect=rpc.declare({object:'luci',method:'setBlockDetect',expect:{result:false}});function device_textvalue(devices,section_id){let v=(uci.get('fstab',section_id,'uuid')||'').toLowerCase();let e=Object.keys(devices).filter(function(dev){return(devices[dev].uuid||'-').toLowerCase()==v})[0];if(v){this.section.devices[section_id]=devices[e];if(e&&devices[e].size)
return E('span','UUID: %h (%s, %1024.2mB)'.format(v,devices[e].dev,devices[e].size));else if(e)
return E('span','UUID: %h (%s)'.format(v,devices[e].dev));else
return E('span','UUID: %h (<em>%s</em>)'.format(v,_('not present')));}
v=uci.get('fstab',section_id,'label');e=Object.keys(devices).filter(function(dev){return devices[dev].label==v})[0];if(v){this.section.devices[section_id]=this.section.devices[section_id]||devices[e];if(e&&devices[e].size)
return E('span','Label: %h (%s, %1024.2mB)'.format(v,devices[e].dev,devices[e].size));else if(e)
return E('span','Label: %h (%s)'.format(v,devices[e].dev));else
return E('span','Label: %h (<em>%s</em>)'.format(v,_('not present')));}
v=uci.get('fstab',section_id,'device');e=Object.keys(devices).filter(function(dev){return devices[dev].dev==v})[0];if(v){this.section.devices[section_id]=this.section.devices[section_id]||devices[e];if(e&&devices[e].size)
return E('span','%h (%1024.2mB)'.format(v,devices[e].size));else if(e)
return E('span','%h'.format(v));else
return E('span','%h (<em>%s</em>)'.format(v,_('not present')));}}
return view.extend({mpWhat:function(mp){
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
},mpDoDetect(m){return callBlockDetect().then(L.bind(uci.unload,uci,'fstab')).then(L.bind(m.render,m));},handleMountAll(m,ev){return fs.exec('/sbin/block',['mount']).then(function(res){if(res.code!=0)
ui.addNotification(null,E('p',_('The <em>block mount</em> command failed with code %d').format(res.code)));}).then(L.bind(uci.unload,uci,'fstab')).then(L.bind(m.render,m));},mpDoUmount(m,path){return fs.exec('/bin/umount',[path]).then(L.bind(uci.unload,uci,'fstab')).then(L.bind(m.render,m)).catch(function(e){ui.addNotification(null,E('p',e.message))});},load(){return Promise.all([callBlockDevices(),fs.lines('/proc/filesystems'),fs.lines('/etc/filesystems'),uci.load('fstab'),]);},render([devices,procfs,etcfs]){let m,s,o;const mpView=this;if(!document.getElementById('mounts-plus-style'))document.head.appendChild(E('style',{'id':'mounts-plus-style'},MP_CSS));let filesystems={};for(let p of procfs)
if(p.match(/\S/)&&!p.match(/^nodev\t/))
filesystems[p.trim()]=true;for(let e of etcfs)
if(e.match(/\S/))
filesystems[e.trim()]=true;filesystems=Object.keys(filesystems).sort();if(!uci.sections('fstab','global').length)
uci.add('fstab','global');m=new form.Map('fstab',_('Mount Points'));s=m.section(form.TypedSection,'global',_('In use now'));s.anonymous=true;s.addremove=false;o=s.option(form.DummyValue,'_mpnow');o.load=function(){return mpView.mpLoadNow().then(function(n){mpView.mpNow=n;});};o.render=function(){return mpView.mpRenderNow(mpView,m,devices);};s=m.section(form.TypedSection,'global',_('Global settings'));s.addremove=false;s.anonymous=true;o=s.option(form.Button,'_detect',_('Generate Config'),_('Find all currently attached filesystems and swap and replace configuration with defaults based on what was detected'));o.onclick=this.handleDetect.bind(this,m);o.inputstyle='reload';o=s.option(form.Button,'_mountall',_('Mount attached devices'),_('Attempt to enable configured mount points for attached devices'));o.onclick=this.handleMountAll.bind(this,m);o.inputstyle='reload';o=s.option(form.Flag,'anon_swap',_('Anonymous Swap'),_('Mount swap not specifically configured'));o.default=o.disabled;o.rmempty=false;o=s.option(form.Flag,'anon_mount',_('Anonymous Mount'),_('Mount filesystems not specifically configured'));o.default=o.disabled;o.rmempty=false;o=s.option(form.Flag,'auto_swap',_('Automount Swap'),_('Automatically mount swap on hotplug'));o.default=o.enabled;o.rmempty=false;o=s.option(form.Flag,'auto_mount',_('Automount Filesystem'),_('Automatically mount filesystems on hotplug'));o.default=o.enabled;o.rmempty=false;o=s.option(form.Flag,'check_fs',_('Check filesystems before mount'),_('Automatically check filesystem for errors before mounting'));o.default=o.disabled;o.rmempty=false;o=s.option(form.DummyValue,'_mtab');o.load=function(section_id){return callMountPoints().then(L.bind(function(mounts){this.mounts=mounts;},this));};o.render=L.bind(function(view,section_id){const table=E('table',{'class':'table'},[E('tr',{'class':'tr table-titles'},[E('th',{'class':'th'},_('Filesystem')),E('th',{'class':'th'},_('Mount Point')),E('th',{'class':'th center'},_('Available')),E('th',{'class':'th center'},_('Used')),E('th',{'class':'th'},_('Unmount'))])]);const rows=[];for(let tm of this.mounts){var used=tm.size-tm.free,umount=true;if(/^\/(overlay|rom|tmp(?:\/.+)?|dev(?:\/.+)?|)$/.test(tm.mount))
umount=false;rows.push([tm.device,tm.mount,'%1024.2mB / %1024.2mB'.format(tm.avail,tm.size),'%.2f%% (%1024.2mB)'.format(100/tm.size*used,used),umount?E('button',{'class':'btn cbi-button-remove','click':ui.createHandlerFn(view,'handleUmount',m,tm.mount),'disabled':this.map.readonly||null},[_('Unmount')]):'-']);}
cbi_update_table(table,rows,E('em',_('Unable to obtain mount information')));return E([],[E('h3',_('Mounted file systems')),table]);},o,this);o.render=function(){return E([]);};s=m.section(form.GridSection,'mount',_('Mount Points'),_('Mount Points define at which point a memory device will be attached to the filesystem'));s.modaltitle=_('Mount Points - Mount Entry');s.anonymous=true;s.addremove=true;s.sortable=true;s.devices={};s.renderHeaderRows=function(){var trEls=form.GridSection.prototype.renderHeaderRows.apply(this,arguments);return trEls.childNodes[0];}
s.tab('general',_('General Settings'));s.tab('advanced',_('Advanced Settings'));o=s.taboption('general',form.Flag,'enabled',_('Enabled'));o.rmempty=false;o.default=true;o.editable=true;o=s.taboption('general',form.DummyValue,'_device',_('Device'));o.rawhtml=true;o.modalonly=false;o.write=function(){};o.remove=function(){};o.textvalue=device_textvalue.bind(o,devices);o=s.taboption('general',form.Value,'uuid',_('UUID'),_('If specified, mount the device by its UUID instead of a fixed device node'));o.modalonly=true;o.value('',_('-- match by uuid --'));const devs=Object.keys(devices).sort();for(let d of devs){const dev=devices[d];if(dev.uuid&&dev.size)
o.value(dev.uuid,'%s (%s, %1024.2mB)'.format(dev.uuid,dev.dev,dev.size));else if(dev.uuid)
o.value(dev.uuid,'%s (%s)'.format(dev.uuid,dev.dev));}
o=s.taboption('general',form.Value,'label',_('Label'),_('If specified, mount the device by the partition label instead of a fixed device node'));o.modalonly=true;o.depends('uuid','');o.value('',_('-- match by label --'));for(let d of devs){const dev=devices[d];if(dev.label&&dev.size)
o.value(dev.label,'%s (%s, %1024.2mB)'.format(dev.label,dev.dev,dev.size));else if(dev.label)
o.value(dev.label,'%s (%s)'.format(dev.label,dev.dev));}
o=s.taboption('general',form.Value,'device',_('Device'),_('The device file of the memory or partition (<abbr title="for example">e.g.</abbr> <code>/dev/sda1</code>)'));o.modalonly=true;o.depends({uuid:'',label:''});for(let d of devs){const dev=devices[d];if(dev.size)
o.value(dev.dev,'%s (%1024.2mB)'.format(dev.dev,dev.size));else
o.value(dev.dev);}
o=s.taboption('general',form.Value,'target',_('Mount point'),_('Specifies the directory the device is attached to'));o.value('/',_('Use as root filesystem (/)'));o.value('/overlay',_('Use as external overlay (/overlay)'));o.value('/opt',_('Use as Docker OPT (/opt)'));o.rmempty=false;o=s.taboption('general',form.DummyValue,'__notice',_('Root preparation'));o.depends('target','/');o.modalonly=true;o.rawhtml=true;o.default=''+'<p>%s</p>'.format(_('Make sure to clone the root filesystem using something like the commands below:'))+'<pre>'+'mkdir -p /tmp/introot\n'+'mkdir -p /tmp/extroot\n'+'mount --bind / /tmp/introot\n'+'mount /dev/sda1 /tmp/extroot\n'+'tar -C /tmp/introot -cvf - . | tar -C /tmp/extroot -xf -\n'+'umount /tmp/introot\n'+'umount /tmp/extroot\n'+'</pre>';o=s.taboption('advanced',form.ListValue,'fstype',_('Filesystem'));o.textvalue=function(section_id){const dev=this.section.devices[section_id];let text=this.cfgvalue(section_id)||'auto';if(dev&&dev.type&&dev.type!=text)
text+=' (%s)'.format(dev.type);return text;};o.value('','auto');for(let fs of filesystems)
o.value(fs);o=s.taboption('advanced',form.Value,'options',_('Mount options'),_('See "mount" manpage for details'));o.textvalue=function(section_id){return this.cfgvalue(section_id)||'defaults'};o.placeholder='defaults';s=m.section(form.GridSection,'swap',_('SWAP'),_('If your physical memory is insufficient unused data can be temporarily swapped to a swap-device resulting in a higher amount of usable <abbr title="Random Access Memory">RAM</abbr>. Be aware that swapping data is a very slow process as the swap-device cannot be accessed with the high datarates of the <abbr title="Random Access Memory">RAM</abbr>.'));s.modaltitle=_('Mount Points - Swap Entry');s.anonymous=true;s.addremove=true;s.sortable=true;s.devices={};s.renderHeaderRows=function(){var trEls=form.GridSection.prototype.renderHeaderRows.apply(this,arguments);trEls.childNodes[0].childNodes[1].style.width='90%';return trEls.childNodes[0];}
o=s.option(form.Flag,'enabled',_('Enabled'));o.rmempty=false;o.editable=true;o=s.option(form.DummyValue,'_device',_('Device'));o.modalonly=false;o.textvalue=device_textvalue.bind(o,devices);o=s.option(form.Value,'uuid',_('UUID'),_('If specified, mount the device by its UUID instead of a fixed device node'));o.modalonly=true;o.value('',_('-- match by uuid --'));for(let d of devs){const dev=devices[d];if(dev.dev.match(/^\/dev\/(mtdblock|ubi|ubiblock)\d/))
continue;if(dev.uuid&&dev.size)
o.value(dev.uuid,'%s (%s, %1024.2mB)'.format(dev.uuid,dev.dev,dev.size));else if(dev.uuid)
o.value(dev.uuid,'%s (%s)'.format(dev.uuid,dev.dev));}
o=s.option(form.Value,'label',_('Label'),_('If specified, mount the device by the partition label instead of a fixed device node'));o.modalonly=true;o.depends('uuid','');o.value('',_('-- match by label --'));for(let d of devs){const dev=devices[d];if(dev.dev.match(/^\/dev\/(mtdblock|ubi|ubiblock)\d/))
continue;if(dev.label&&dev.size)
o.value(dev.label,'%s (%s, %1024.2mB)'.format(dev.label,dev.dev,dev.size));else if(dev.label)
o.value(dev.label,'%s (%s)'.format(dev.label,dev.dev));}
o=s.option(form.Value,'device',_('Device'),_('The device file of the memory or partition (<abbr title="for example">e.g.</abbr> <code>/dev/sda1</code>)'));o.modalonly=true;o.depends({uuid:'',label:''});for(let d of devs){const dev=devices[d];if(dev.dev.match(/^\/dev\/(mtdblock|ubi|ubiblock)\d/))
continue;if(dev.size)
o.value(dev.dev,'%s (%1024.2mB)'.format(dev.dev,dev.size));else
o.value(dev.dev);}
m.children.push(m.children.splice(1,1)[0]);return m.render();}});