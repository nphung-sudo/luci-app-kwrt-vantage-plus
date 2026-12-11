/* partexp-plus: luci-app-partexp 2.0.5 view + disk table, live preview of what Execute will do (mirrors /usr/bin/partexp), type-to-confirm before formatting a partition in use, config saved before autopart starts. Built by build.js. Classic: admin/system/partexp/classic */
'use strict';'require form';'require fs';'require rpc';'require uci';'require ui';'require view';'require dom';var callPartExpAutopart=rpc.declare({object:'partexp',method:'autopart'});var callPartExpGetLog=rpc.declare({object:'partexp',method:'get_log',params:['position']});var callPartExpGetDevices=rpc.declare({object:'partexp',method:'get_devices'});var callPartExpGetStatus=rpc.declare({object:'partexp',method:'get_status'});var callPartExpSaveConfig=rpc.declare({object:'partexp',method:'save_config',params:['target_function','target_disk','keep_config','format_type']});var callPPMounts=rpc.declare({object:'luci',method:'getMountPoints',expect:{result:[]}});var PP_CSS=".pp-root > h2 { display: none; }\n.pp-root .pp-descr { margin: .2em 0 1em; color: var(--text-2, inherit); font-size: .9em; }\n.pp-root .pp-descr .info-note { padding: 0; margin: 0; }\n.pp-section { padding: 12px 16px; }\n.pp-section h3 { margin: 0 0 .5em; font-size: 1em; }\n.pp-table code { background: var(--s2, rgba(127,127,127,.12)); font-family: var(--v-mono, monospace); font-size: .9em; padding: 1px 5px; border-radius: 4px; }\n.pp-sub { color: var(--text-3, #888); font-size: .82em; margin-top: 2px; }\n.pp-badge { margin-left: 6px; font-size: .75em; padding: 1px 6px; border-radius: 8px; background: color-mix(in srgb, var(--warn, #d29922) 18%, transparent); color: var(--warn, #d29922); }\n.pp-plan { margin: 14px 0 4px; border-radius: 10px; padding: 10px 14px; font-size: .9em; border: 1px solid var(--line, rgba(127,127,127,.3)); }\n.pp-plan ol { margin: 6px 0 0 1.3em; padding: 0; }\n.pp-plan li { margin: 2px 0; }\n.pp-plan.pp-warn { border-color: color-mix(in srgb, var(--warn, #d29922) 45%, transparent); background: color-mix(in srgb, var(--warn, #d29922) 8%, transparent); }\n.pp-plan.pp-danger { border-color: color-mix(in srgb, var(--err, #e5534b) 55%, transparent); background: color-mix(in srgb, var(--err, #e5534b) 10%, transparent); }\n.pp-plan.pp-ok { border-color: color-mix(in srgb, var(--ok, #3fb950) 40%, transparent); }\n.pp-red { color: var(--err, #e5534b); font-weight: 600; }\n.pp-root #log-view, .pp-root textarea.log-view { background: var(--s1, rgba(127,127,127,.08)); color: inherit; border-color: var(--line, rgba(127,127,127,.3)); }\n.pp-tabs { margin-bottom: 12px; }\n.pp-tabs a.pp-running::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--warn, #d29922); vertical-align: middle; }\n.pp-logpane { padding: 12px 16px; }\n.pp-logpane #log-section .cbi-value { display: block; }\n.pp-logpane #log-section .cbi-value-title { display: none; }\n.pp-logpane #log-section .cbi-value-field { width: 100%; max-width: none; margin: 0; }\n.pp-logpane #log-view { width: 100%; max-width: none; height: 60vh; min-height: 300px; box-sizing: border-box; }";return view.extend({load:function(){return Promise.all([L.resolveDefault(fs.stat('/usr/bin/partexp'),null),L.resolveDefault(fs.stat('/tmp/partexp.log'),null)]);},render:function(data){var container=E('div',{class:'cbi-map pp-root'});var htmlParts=['<style>','.state-ctl .state { display: none !important; }','.state-ctl.state-ctl-ready .state.state-ready,','.state-ctl.state-ctl-executing .state.state-executing {','    display: block !important;','}','.progress-container {','    width: 100%;','    height: 20px;','    background: rgba(0,0,0,0.2);','    border-radius: 10px;','    display: inline-block;','    margin: 10px 0;','    vertical-align: middle;','    position: relative;','    overflow: hidden;','}','.progress-bar {','    height: 100%;','    background: linear-gradient(90deg, #4CAF50, #8BC34A);','    transition: width 0.3s ease-out;','    position: absolute;','    left: 0;','    top: 0;','}','.progress-text {','    position: absolute;','    width: 100%;','    text-align: center;','    line-height: 20px;','    font-size: 12px;','    font-weight: bold;','    color: #eee;','    z-index: 1;','    text-shadow: 1px 1px 2px rgba(0,0,0,0.5);','}','.error-message {','    color: #dc3545;','}','.info-note {','    padding: 10px;','    margin: 10px 0;','    border-radius: 4px;','}','.log-view {','    font-family: "Courier New", monospace;','    font-size: 12px;','    height: 300px;','    overflow-y: auto;','    white-space: pre-wrap;','}','</style>','<h2 name="content">'+_('One click partition expansion mounting tool')+'</h2>','<div class="pp-descr">','    <div class="info-note">','        '+_('Automatically format and mount the target device partition. If there are multiple partitions, it is recommended to manually delete all partitions before using this tool.')+'<br>','        '+_('For specific usage, see:')+' ','        <a href="https://github.com/sirpdboy/luci-app-partexp.git" target="_blank">','            GitHub @partexp','        </a>','    </div>','</div>','<div class="state-ctl state-ctl-ready" id="state-container">','    <div class="cbi-section cbi-section-node">','        <div class="state state-ready">','            <form id="partexp-form">','                <div class="cbi-value">','                    <label class="cbi-value-title" for="target_function">'+_('Select function')+'</label>','                    <div class="cbi-value-field">','                        <select class="cbi-input-select" id="target_function" name="target_function">','                            <option value="/">'+_('Used to extend to the root directory of EXT4 firmware(Ext4 /)')+'</option>','                            <option value="/overlay">'+_('Expand application space overlay (/overlay)')+'</option>','                            <option value="/opt">'+_('Used as Docker data disk (/opt)')+'</option>','                            <option value="/mnt">'+_('Normal mount and use by device name(/mnt/x1)')+'</option>','                        </select>','                        <div class="cbi-value-description">'+_('Select the function to be performed')+'</div>','                    </div>','                </div>','                <div class="cbi-value">','                    <label class="cbi-value-title" for="target_disk">'+_('Destination hard disk')+'</label>','                    <div class="cbi-value-field">','                        <select class="cbi-input-select" id="target_disk" name="target_disk">','                            <option value="">'+_('Loading devices...')+'</option>','                        </select>','                        <div class="cbi-value-description">'+_('Select the hard disk device to operate')+'</div>','                    </div>','                </div>','                <div class="cbi-value">','                    <label class="cbi-value-title" for="keep_config">'+_('Keep configuration')+'</label>','                    <div class="cbi-value-field">','                        <input type="checkbox" class="cbi-input-checkbox" id="keep_config" name="keep_config" value="1" />','                        <label for="keep_config">'+_('Tick means to retain the settings')+'</label>','                    </div>','                </div>','                <div class="cbi-value">','                    <label class="cbi-value-title" for="format_type">'+_('Format system type')+'</label>','                    <div class="cbi-value-field">','                        <select class="cbi-input-select" id="format_type" name="format_type">','                            <option value="0">'+_('No formatting required')+'</option>','                            <option value="ext4">'+_('Linux system partition(EXT4)')+'</option>','                            <option value="btrfs">'+_('Large capacity storage devices(Btrfs)')+'</option>','                            <option value="ntfs">'+_('Windows system partition(NTFS)')+'</option>','                        </select>','                    </div>','                </div>','                <div class="cbi-value cbi-value-last">','                    <label class="cbi-value-title">'+_('Perform operation')+'</label>','                    <div class="cbi-value-field">','                        <button type="button" class="cbi-button cbi-button-apply" id="execute-btn">','                            '+_('Click to execute')+'','                        </button>','                    </div>','                </div>','            </form>','        </div>','        <div class="state state-executing">','            <div class="cbi-value">','                <label class="cbi-value-title" id="execute_status">'+_('Starting operation...')+'</label>','                <div class="cbi-value-field">','                    <div class="progress-container">','                        <div id="progress-bar" class="progress-bar" style="width: 0%"></div>','                        <div id="progress-text" class="progress-text">0%</div>','                    </div>','                </div>','            </div>','        </div>','    </div>','    <div id="log-section" style="display: block; margin-top: 20px;">','        <div class="cbi-value">','            <label class="cbi-value-title">'+_('Operation Log')+'</label>','            <div class="cbi-value-field">','                <textarea id="log-view" class="log-view" readonly="readonly" rows="15"></textarea>','            </div>','        </div>','    </div>','</div>'];container.innerHTML=htmlParts.join('');var self=this;var uci=self.uci||window.uci;setTimeout(function(){self.initDOM();self.bindEvents();self.loadDevices();self.loadSavedConfig();self.checkOperationStatus();self.loadExistingLog();self.ppInit();},100);return container;},initDOM:function(){this.dom={stateContainer:document.querySelector('#state-container'),targetFunction:document.querySelector('#target_function'),targetDisk:document.querySelector('#target_disk'),keepConfig:document.querySelector('#keep_config'),formatType:document.querySelector('#format_type'),executeBtn:document.querySelector('#execute-btn'),logView:document.querySelector('#log-view'),progressBar:document.querySelector('#progress-bar'),progressText:document.querySelector('#progress-text'),executeStatus:document.querySelector('#execute_status')};this.logPosition='0';this.logPolling=null;this.isRunning=false;this.operationComplete=false;this.pollErrorCount=0;this.pollingStartTime=0;this.lastPollTime=0;this.currentProgress=0;this.autoSaveTimer=null;this.isNewOperation=false;},bindEvents:function(){var self=this;if(this.dom.executeBtn){this.dom.executeBtn.addEventListener('click',function(e){e.preventDefault();self.executeOperation();});}
[this.dom.targetFunction,this.dom.targetDisk,this.dom.formatType].forEach(function(element){if(element){element.addEventListener('change',function(){self.autoSaveConfig();self.updateFormVisibility();});}});if(this.dom.keepConfig){this.dom.keepConfig.addEventListener('click',function(){self.autoSaveConfig();});}
if(this.dom.targetFunction){this.updateFormVisibility();}},loadDevices:function(){var self=this;if(self.dom.targetDisk){var loadingOption=document.createElement('option');loadingOption.value='';loadingOption.textContent=_('Loading devices...');loadingOption.disabled=true;loadingOption.selected=true;self.dom.targetDisk.innerHTML='';self.dom.targetDisk.appendChild(loadingOption);}
function loadDevicesWithRetry(retryCount=0){callPartExpGetDevices().then(function(response){if(!response){throw new Error('Empty response');}
if(self.dom.targetDisk){self.dom.targetDisk.innerHTML='';if(response.devices&&response.devices.length>0){response.devices.forEach(function(device){var option=document.createElement('option');option.value=device.name;option.textContent=device.name+' ('+device.dev+', '+device.size+' MB)';self.dom.targetDisk.appendChild(option);});}else{var noDeviceOption=document.createElement('option');noDeviceOption.value='';noDeviceOption.textContent=_('no find device');noDeviceOption.disabled=true;noDeviceOption.selected=true;self.dom.targetDisk.appendChild(noDeviceOption);}}}).catch(function(error){console.error('Failed to load devices:',error);if(retryCount<3){setTimeout(function(){loadDevicesWithRetry(retryCount+1);},1000*(retryCount+1));}else{if(self.dom.targetDisk){self.dom.targetDisk.innerHTML='';var errorOption=document.createElement('option');errorOption.value='';errorOption.textContent=_('load error');errorOption.disabled=true;errorOption.selected=true;self.dom.targetDisk.appendChild(errorOption);}
ui.addNotification({title:_('load device error'),text:_('Failed to load devices:'),type:'error',delay:5000});}});}
loadDevicesWithRetry();},loadExistingLog:function(){var self=this;callPartExpGetLog('0').then(function(response){if(response&&response.log){var logContent=response.log.toString().trim();if(logContent&&self.dom.logView){self.dom.logView.value=logContent;setTimeout(function(){if(self.dom.logView&&self.dom.logView.value){self.dom.logView.scrollTop=self.dom.logView.scrollHeight;}},100);if(response.position){self.logPosition=response.position;}
if(!self.isRunning&&logContent.includes('正在执行')&&!logContent.includes('操作完成')){self.isRunning=true;self.switchState('executing');self.startLogPolling();}}}}).catch(function(error){console.error('Failed to load existing log:',error);});},loadSavedConfig:function(){var self=this;return fs.read('/etc/config/partexp').then(function(content){if(!content){self.setDefaultConfig();return;}
var lines=content.split('\n');var config={};lines.forEach(function(line){line=line.trim();if(line.startsWith('option')){var parts=line.split(/\s+/);if(parts.length>=3){var key=parts[1];var value=parts.slice(2).join(' ').replace(/^['"]|['"]$/g,'');config[key]=value;}}});if(self.dom.targetFunction){self.dom.targetFunction.value=config.target_function||'/opt';}
if(self.dom.targetDisk&&config.target_disk){setTimeout(function(){if(self.dom.targetDisk){self.dom.targetDisk.value=config.target_disk;}},500);}
if(self.dom.keepConfig){self.dom.keepConfig.checked=(config.keep_config==='1');}
if(self.dom.formatType){self.dom.formatType.value=config.format_type||'0';}
self.configCache=config;self.updateFormVisibility();}).catch(function(error){console.log('Failed to load config:',error);self.setDefaultConfig();});},setDefaultConfig:function(){if(this.dom.targetFunction){this.dom.targetFunction.value='/opt';}
if(this.dom.formatType){this.dom.formatType.value='0';}
if(this.dom.keepConfig){this.dom.keepConfig.checked=false;}
this.updateFormVisibility();this.configCache={target_function:'/opt',target_disk:'',keep_config:'0',format_type:'0'};},autoSaveConfig:function(){var self=this;if(this.autoSaveTimer){clearTimeout(this.autoSaveTimer);}
this.autoSaveTimer=setTimeout(function(){self.saveCurrentConfig();},1500);},saveCurrentConfig:function(){var self=this;var targetFunction=this.dom.targetFunction?this.dom.targetFunction.value:'/opt';var targetDisk=this.dom.targetDisk?this.dom.targetDisk.value:'';var keepConfig=this.dom.keepConfig?this.dom.keepConfig.checked:false;var formatType=this.dom.formatType?this.dom.formatType.value:'0';if(callPartExpSaveConfig){return callPartExpSaveConfig(targetFunction,targetDisk,keepConfig?'1':'0',formatType).then(function(response){if(response&&response.success){self.configCache={target_function:targetFunction,target_disk:targetDisk,keep_config:keepConfig?'1':'0',format_type:formatType};return true;}else{console.warn('RPC save failed, falling back to file write');return self.saveConfigToFile(targetFunction,targetDisk,keepConfig,formatType);}}).catch(function(error){console.error('RPC save config error:',error);return self.saveConfigToFile(targetFunction,targetDisk,keepConfig,formatType);});}else{return self.saveConfigToFile(targetFunction,targetDisk,keepConfig,formatType);}},saveConfigToFile:function(targetFunction,targetDisk,keepConfig,formatType){var configContent=['# Auto-generated by partexp','','config global global',"\toption target_function '"+targetFunction+"'","\toption target_disk '"+targetDisk+"'","\toption keep_config '"+(keepConfig?'1':'0')+"'","\toption format_type '"+formatType+"'",''].join('\n');return fs.write('/etc/config/partexp',configContent).then(function(){console.log('Settings saved to file /etc/config/partexp');return true;}).catch(function(error){console.error('Failed to save settings to file:',error);return false;});},/* ---- partexp-plus: predict what /usr/bin/partexp autopart will do, before it runs ---- */
ppRead:function(p){return L.resolveDefault(fs.read(p),'').then(function(s){return String(s||'');});},
ppKV:function(s){var o={};String(s).split('\n').forEach(function(l){var i=l.indexOf('=');if(i>0)o[l.slice(0,i)]=l.slice(i+1);});return o;},
ppLoadDisks:function(names){
	var self=this;
	return Promise.all([
		self.ppRead('/proc/self/mountinfo'),
		self.ppRead('/proc/swaps'),
		L.resolveDefault(callPPMounts(),[])
	]).then(function(r){
		var mi={},romDev=null;
		r[0].split('\n').forEach(function(l){
			var f=l.split(' ');if(f.length<5)return;
			(mi[f[2]]=mi[f[2]]||[]).push(f[4]);
			if(f[4]==='/rom')romDev=f[2];
		});
		var swaps=r[1].split('\n').slice(1).map(function(l){return l.trim().split(/\s+/)[0];}).filter(Boolean);
		var usage={};(r[2]||[]).forEach(function(m){usage[m.mount]=m;});
		return Promise.all(names.map(function(d){
			var base='/sys/block/'+d;
			return Promise.all([self.ppRead(base+'/size'),L.resolveDefault(fs.list(base),[])]).then(function(x){
				var re=new RegExp('^'+d+'p?(\\d+)$');
				var parts=x[1].filter(function(e){return re.test(e.name);}).map(function(e){return e.name;});
				return Promise.all(parts.map(function(p){
					return Promise.all([self.ppRead(base+'/'+p+'/start'),self.ppRead(base+'/'+p+'/size'),self.ppRead(base+'/'+p+'/uevent')]).then(function(y){
						var ue=self.ppKV(y[2]),mm=ue.MAJOR+':'+ue.MINOR;
						var mounts=mi[mm]||[];
						var mp=mounts[0]||null;
						return{name:p,num:+(p.match(re)[1]),start:+y[0]*512,size:+y[1]*512,label:ue.PARTNAME||'',mm:mm,mount:mp,
							used:mp&&usage[mp]?usage[mp].size-usage[mp].free:null,
							swapfiles:mp?swaps.filter(function(s){return s.indexOf(mp.replace(/\/$/,'')+'/')===0;}):[],
							system:mm===romDev};
					});
				})).then(function(ps){
					ps.sort(function(a,b){return a.num-b.num;});
					var size=+x[0]*512,end=0;
					ps.forEach(function(p){end=Math.max(end,p.start+p.size);});
					return{name:d,size:size,parts:ps,free:Math.max(0,size-end-33*512),system:ps.some(function(p){return p.system;})};
				});
			});
		}));
	}).then(function(disks){var o={};disks.forEach(function(d){o[d.name]=d;});return o;});
},
/* mirrors autopart()/fdiskB() in /usr/bin/partexp (2.0.5) */
ppPlan:function(fn,dname,fmt){
	var d=(this.ppDisks||{})[dname];
	if(/^(zram|loop|ram)\d/.test(dname||''))return{abort:_('%s is RAM (compressed swap), not a disk: the tool would do nothing with it.').format(dname)};
	if(!d)return{abort:_('Disk %s not found.').format(dname||'?')};
	var freeGB=Math.floor(d.free/1e9),n=d.parts.length,num;
	var maxN=n?Math.max.apply(null,d.parts.map(function(p){return p.num;})):0;
	if(d.system){
		if(n>2)num=freeGB>2?maxN+1:maxN;
		else if(freeGB>2)num=maxN+1;
		else return{abort:_('System disk has no free space; the tool stops without changing anything.')};
	}else
		num=n>1?(freeGB>2?maxN+1:maxN):1;
	var pname=dname+(/^(mmc|nvme)/.test(dname)?'p':'')+num;
	var part=d.parts.filter(function(p){return p.num===num;})[0]||null;
	var isNew=!part;
	var formats=fn==='/'||fn==='/overlay'||fmt!=='0'||isNew;
	return{disk:d,pname:pname,part:part,isNew:isNew,formats:formats,fn:fn,
		danger:formats&&!!part&&(!!part.mount||part.used>0||part.system),
		rootNoop:fn==='/'&&d.system};
},
ppFmtSize:function(b){return '%1024.1mB'.format(b);},
ppRenderPlan:function(){
	if(!this.ppBox||!this.dom||!this.dom.targetFunction)return;
	if(!this.ppDisks){this.ppCurrent=null;return;}
	var fn=this.dom.targetFunction.value,dk=this.dom.targetDisk.value,fmt=this.dom.formatType?this.dom.formatType.value:'0';
	var pl=this.ppPlan(fn,dk,fmt),self=this,items=[];
	this.ppCurrent=pl;
	if(pl.abort){dom.content(this.ppBox,E('div',{'class':'pp-plan pp-ok'},[E('strong',{},_('What “Click to execute” will do')),E('p',{},pl.abort)]));return;}
	var p=pl.part;
	var where=p?'%s%s, %s%s'.format(pl.pname,p.label?' “'+p.label+'”':'',self.ppFmtSize(p.size),p.mount?', '+_('mounted at %s').format(p.mount):''):pl.pname;
	if(pl.isNew)items.push(_('Create new partition %s in the free space (%s).').format(pl.pname,self.ppFmtSize(pl.disk.free)));
	else items.push(_('Use the existing partition %s.').format(where));
	if(p&&p.mount)items.push(_('Unmount it (Samba shares on it are stopped).'));
	if(pl.formats)items.push(E('span',{'class':pl.danger?'pp-red':''},pl.isNew?_('Format it as %s.').format(fmt==='0'?'ext4':fmt):_('FORMAT it as %s: everything on it is erased%s.').format(fmt==='0'?'ext4':fmt,p&&p.used>0?' ('+_('%s in use now').format(self.ppFmtSize(p.used))+')':'')));
	if(p&&p.swapfiles.length)items.push(E('span',{'class':'pp-red'},_('Active swap file %s is on it.').format(p.swapfiles.join(', '))));
	if(fn==='/overlay')items.push(_('Make it the new /overlay after reboot (settings %s).').format(this.dom.keepConfig&&this.dom.keepConfig.checked?_('copied'):_('NOT copied: router starts with defaults')));
	else if(fn==='/opt')items.push(_('Mount it at /opt (Docker data); Docker is stopped and restarted.'));
	else if(fn==='/')items.push(pl.rootNoop?E('span',{'class':'pp-red'},_('Root here is squashfs, so “extend root” does nothing after the format.')):_('Grow the root partition.'));
	else items.push(_('Mount it at /mnt/%s.').format(pl.pname));
	items.push(_('Rewrite /etc/config/fstab from “block detect” (all mount entries replaced) and turn on anonymous mount + automount.'));
	dom.content(this.ppBox,E('div',{'class':'pp-plan '+(pl.danger?'pp-danger':'pp-warn')},[
		E('strong',{},_('What “Click to execute” will do')),
		E('ol',{},items.map(function(i){return E('li',{},i);}))
	]));
},
ppRenderDisks:function(){
	var self=this,disks=this.ppDisks||{};
	var rows=Object.keys(disks).map(function(k){
		var d=disks[k],last=d.parts.length?d.parts[d.parts.length-1]:null;
		return E('tr',{'class':'tr'},[
			E('td',{'class':'td'},[E('code',{},'/dev/'+d.name),d.system?E('span',{'class':'pp-badge'},_('system disk')):'']),
			E('td',{'class':'td'},self.ppFmtSize(d.size)),
			E('td',{'class':'td'},d.parts.length?_('%d partitions').format(d.parts.length):_('none')),
			E('td',{'class':'td'},last?[E('code',{},last.name),' ',(last.label?'“'+last.label+'” ':''),self.ppFmtSize(last.size),last.mount?E('div',{'class':'pp-sub'},_('mounted at %s').format(last.mount)+(last.used!=null?' · '+_('%s used').format(self.ppFmtSize(last.used)):'')):'']:'—'),
			E('td',{'class':'td'},self.ppFmtSize(d.free))
		]);
	});
	return E('table',{'class':'table pp-table'},[E('tr',{'class':'tr table-titles'},[
		E('th',{'class':'th'},_('Disk')),E('th',{'class':'th'},_('Size')),E('th',{'class':'th'},_('Partitions')),E('th',{'class':'th'},_('Last partition')),E('th',{'class':'th'},_('Unallocated'))
	])].concat(rows));
},
ppInit:function(){
	var self=this,form=document.querySelector('#partexp-form');
	if(!form)return;
	if(!document.getElementById('partexp-plus-style'))document.head.appendChild(E('style',{'id':'partexp-plus-style'},PP_CSS));
	var holder=E('div',{'class':'pp-disks'},E('em',{},_('Reading disks…')));
	this.ppBox=E('div',{});
	var sec=form.closest('.cbi-section');
	sec.parentNode.insertBefore(E('div',{'class':'cbi-section pp-section'},[E('h3',{},_('Disks')),holder]),sec);
	form.appendChild(this.ppBox);
	this.ppTabs();
	['change','input'].forEach(function(ev){form.addEventListener(ev,function(){self.ppRenderPlan();});});
	L.resolveDefault(callPartExpGetDevices(),{}).then(function(r){
		var names=((r&&r.devices)||[]).map(function(d){return d.name;}).filter(function(n){return !/^(zram|loop|ram)/.test(n);});
		return self.ppLoadDisks(names);
	}).then(function(disks){
		self.ppDisks=disks;
		dom.content(holder,self.ppRenderDisks());
		self.ppRenderPlan();
		window.setTimeout(function(){self.ppRenderPlan();},800);
	});
},
// two tabs: the tool (disks, form, progress) and the operation log; a running operation marks the log tab
ppTabs:function(){
	var self=this,main=document.getElementById('state-container'),log=document.getElementById('log-section');
	if(!main||!log)return;
	var logPane=E('div',{'class':'cbi-section pp-logpane'});
	main.parentNode.insertBefore(logPane,main.nextSibling);
	logPane.appendChild(log);
	log.removeAttribute('style');
	var lv=log.querySelector('textarea');if(lv)lv.placeholder=_('No operation has run yet.');
	var tabs=[[_('Expand'),main],[_('Operation Log'),logPane]],items=[];
	var show=function(n){
		tabs.forEach(function(tb,i){tb[1].style.display=(i==n)?'':'none';items[i].className=(i==n)?'cbi-tab':'cbi-tab-disabled';});
		if(n==1&&self.dom&&self.dom.logView)self.dom.logView.scrollTop=self.dom.logView.scrollHeight;
	};
	tabs.forEach(function(tb,i){items.push(E('li',{},E('a',{'href':'#','click':function(ev){ev.preventDefault();show(i);}},tb[0])));});
	this.ppLogTab=items[1].firstChild;
	main.parentNode.insertBefore(E('ul',{'class':'cbi-tabmenu pp-tabs'},items),main);
	show(0);
	var orig=this.switchState;
	this.switchState=function(to){
		orig.call(self,to);
		self.ppLogTab.classList.toggle('pp-running',to=='executing');
		if(to=='executing'&&self.isNewOperation)show(1);
	};
	if(main.classList.contains('state-ctl-executing'))this.ppLogTab.classList.add('pp-running');
},
executeOperation:function(){
	var self=this,pl=this.ppCurrent;
	if(!pl){ui.addNotification(null,E('p',_('Still reading disks, try again in a moment.')));return;}
	if(pl.abort){ui.addNotification(null,E('p',pl.abort));return;}
	var input=E('input',{'class':'cbi-input-text','type':'text','placeholder':pl.pname,'autocomplete':'off'});
	var go=E('button',{'class':'btn cbi-button-negative','disabled':pl.danger?true:null,'click':function(){
		ui.hideModal();
		self.saveCurrentConfig().then(function(){return self.ppOrigExecute();});
	}},pl.formats?_('Format and run'):_('Run'));
	input.addEventListener('input',function(){go.disabled=pl.danger&&input.value.trim()!==pl.pname;});
	var body=[E('p',{},_('Function: %s · Disk: %s').format(this.getFunctionDescription(pl.fn),pl.disk.name)),this.ppBox.firstChild?this.ppBox.firstChild.cloneNode(true):''];
	if(pl.danger)body.push(E('p',{},[_('Type %s to confirm:').format(''),E('code',{},pl.pname),' ',input]));
	ui.showModal(_('Run partition tool?'),[E('div',{},body),E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.hideModal},_('Cancel')),' ',go])]);
	if(pl.danger)input.focus();
},ppOrigExecute:function(){var self=this;var target_function=this.dom.targetFunction.value;var target_disk=this.dom.targetDisk.value;if(target_function!=='/'&&(!target_disk||target_disk.trim()==='')){alert(_('Please select a target disk'));return;}
var confirmMessage=_('Are you sure you want to execute partition expansion?')+'\n\n'+
_('Function:')+' '+this.getFunctionDescription(target_function)+'\n'+
(target_function!=='/'?_('Disk:')+' '+target_disk+'\n':'')+
(target_function==='/'||target_function==='/overlay'?_('Keep config:')+' '+(this.dom.keepConfig.checked?_('Yes'):_('No'))+'\n':'')+
(target_function==='/opt'||target_function==='/dev'?_('Format type:')+' '+this.getFormatTypeDescription(this.dom.formatType.value)+'\n':'')+'\n'+_('This operation may take several minutes.');
this.resetOperationState();this.isNewOperation=true;if(this.dom.logView){this.dom.logView.value=_('正在启动操作...');}
if(this.dom.executeBtn){this.dom.executeBtn.disabled=true;this.dom.executeBtn.textContent=_('Executing...');}
this.switchState('executing');this.updateProgress(5,_('Starting operation...'));callPartExpAutopart().then(function(response){if(response&&response.success){self.isRunning=true;self.operationComplete=false;self.startLogPolling();if(self.dom.executeStatus){self.dom.executeStatus.textContent=_('Operation started successfully');}}else{var errorMsg=response&&response.message?response.message:_('Operation failed');self.handleOperationError(errorMsg);}}).catch(function(error){console.error('Operation failed:',error);self.handleOperationError(_('Failed to start operation:')+' '+(error.message||_('Unknown error')));});},resetOperationState:function(){this.logPosition='0';this.isRunning=true;this.operationComplete=false;this.pollErrorCount=0;this.pollingStartTime=Date.now();this.lastPollTime=0;this.currentProgress=0;this.updateProgress(0,_('Starting operation...'));},handleOperationError:function(errorMsg){alert(errorMsg);if(this.dom.executeBtn){this.dom.executeBtn.disabled=false;this.dom.executeBtn.textContent=_('Click to execute');}
this.switchState('ready');this.stopLogPolling();if(this.dom.logView){var currentLog=this.dom.logView.value||'';this.dom.logView.value=currentLog+'\n\n'+_('操作失败:')+' '+errorMsg;setTimeout(()=>{if(this.dom.logView){this.dom.logView.scrollTop=this.dom.logView.scrollHeight;}},100);}},updateFormVisibility:function(){if(!this.dom.targetFunction||!this.dom.targetDisk||!this.dom.keepConfig||!this.dom.formatType)return;var func=this.dom.targetFunction.value;var diskDiv=this.dom.targetDisk.closest('.cbi-value');var keepDiv=this.dom.keepConfig.closest('.cbi-value');var formatDiv=this.dom.formatType.closest('.cbi-value');if(!diskDiv||!keepDiv||!formatDiv)return;if(func==='/'){diskDiv.style.display='none';formatDiv.style.display='none';keepDiv.style.display='';}else if(func==='/overlay'){diskDiv.style.display='';formatDiv.style.display='none';keepDiv.style.display='';}else{diskDiv.style.display='';formatDiv.style.display='';keepDiv.style.display='none';}},checkOperationStatus:function(){var self=this;callPartExpGetStatus().then(function(response){if(response&&response.running){self.isRunning=true;self.switchState('executing');self.startLogPolling();if(self.dom.executeBtn){self.dom.executeBtn.disabled=true;self.dom.executeBtn.textContent=_('Operation in progress...');}
if(self.dom.executeStatus){self.dom.executeStatus.textContent=_('Operation in progress...');}}}).catch(function(error){console.error('Failed to check operation status:',error);});},startLogPolling:function(){var self=this;this.stopLogPolling();this.pollErrorCount=0;this.pollingStartTime=Date.now();this.lastPollTime=0;this.updateProgress(10,_('Operation in progress...'));this.logPolling=setInterval(function(){if(Date.now()-self.pollingStartTime>20*60*1000){console.error('Operation timeout');self.stopLogPolling();self.isRunning=false;if(self.dom.logView){var currentLog=self.dom.logView.value||'';self.dom.logView.value=currentLog+'\n\n[超时] 操作超过20分钟未完成，请检查系统';setTimeout(()=>{if(self.dom.logView){self.dom.logView.scrollTop=self.dom.logView.scrollHeight;}},100);}
self.switchState('ready');if(self.dom.executeBtn){self.dom.executeBtn.disabled=false;self.dom.executeBtn.textContent=_('Click to execute');}
return;}
self.pollLog();},3000);},pollLog:function(){var self=this;if(!this.isRunning){this.stopLogPolling();return;}
var pollStartTime=Date.now();callPartExpGetLog('0').then(function(response){if(!response){console.error('No response from log polling');return;}
if(pollStartTime<self.lastPollTime){return;}
self.lastPollTime=pollStartTime;if(response.log!==undefined){var logContent=response.log.toString().trim();if(response.position){self.logPosition=response.position;}
if(self.dom.logView){if(logContent!==''){self.dom.logView.value=logContent;setTimeout(function(){if(self.dom.logView&&self.dom.logView.value){self.dom.logView.scrollTop=self.dom.logView.scrollHeight;}},50);}}
self.parseAndUpdateProgress(logContent);if(self.checkOperationComplete(logContent)){self.handleOperationComplete();}}
if(response.complete){self.handleOperationComplete();}
self.pollErrorCount=0;}).catch(function(error){console.error('Log polling error:',error);self.pollErrorCount=(self.pollErrorCount||0)+1;if(self.pollErrorCount>5){console.error('Too many polling errors, stopping');self.stopLogPolling();self.isRunning=false;self.switchState('ready');if(self.dom.executeBtn){self.dom.executeBtn.disabled=false;self.dom.executeBtn.textContent=_('Click to execute');}
if(self.dom.logView){var currentLog=self.dom.logView.value||'';self.dom.logView.value=currentLog+'\n\n[错误] 日志轮询失败，请刷新页面查看最新状态';setTimeout(()=>{if(self.dom.logView){self.dom.logView.scrollTop=self.dom.logView.scrollHeight;}},100);}}});},checkOperationComplete:function(logText){if(!logText)return false;var completeMarkers=['重启设备','操作完成'];for(var i=0;i<completeMarkers.length;i++){if(logText.includes(completeMarkers[i])){return true;}}
return false;},handleOperationComplete:function(){if(this.operationComplete){return;}
this.operationComplete=true;this.isRunning=false;this.isNewOperation=false;this.stopLogPolling();if(this.dom.logView){var currentLog=this.dom.logView.value||'';if(!currentLog.includes('操作完成')){this.dom.logView.value=currentLog;setTimeout(()=>{if(this.dom.logView){this.dom.logView.scrollTop=this.dom.logView.scrollHeight;}},100);}}
this.updateProgress(100,_('Operation completed'));setTimeout(()=>{if(this.dom.executeBtn){this.dom.executeBtn.disabled=false;this.dom.executeBtn.textContent=_('Click to execute');}
setTimeout(()=>{this.switchState('ready');},3000);},2000);},parseAndUpdateProgress:function(logText){if(!logText||!this.dom.executeStatus)return;var percent=0;var statusMessage=_('Operation in progress...');if(logText.includes('100%')||logText.includes('操作完成')||logText.includes('扩容成功')){percent=100;statusMessage=_('Operation completed');}else if(logText.includes('错误')||logText.includes('error')){return;}else if(logText.includes('分区扩容和挂载到')||logText.includes('正在挂载')){percent=90;statusMessage=_('Getting device information');}else if(logText.includes('检测设备')){percent=60;statusMessage=_('Checking partition format');}else if(logText.includes('开始检测目标')){percent=50;statusMessage=_('Checking target device');}else if(logText.includes('定位到操作目标设备分区')){percent=40;statusMessage=_('Locating target partition');}else if(logText.includes('目标盘')&&logText.includes('有剩余空间')){percent=30;statusMessage=_('Checking free space');}else if(logText.includes('操作功能')){percent=20;statusMessage=_('Starting operation');}else if(logText.includes('开始执行')||logText.includes('Starting')){percent=10;statusMessage=_('Initializing...');}
if(percent>0){this.currentProgress=Math.max(this.currentProgress||0,percent);}else{this.currentProgress=Math.min(90,(this.currentProgress||0)+1);}
this.updateProgress(this.currentProgress,statusMessage);},updateProgress:function(percent,message){if(!this.dom.progressBar||!this.dom.progressText||!this.dom.executeStatus){return;}
percent=Math.max(0,Math.min(100,percent));this.dom.progressBar.style.width=percent+'%';this.dom.progressText.textContent=percent+'%';this.dom.executeStatus.textContent=message;},stopLogPolling:function(){if(this.logPolling){clearInterval(this.logPolling);this.logPolling=null;}},switchState:function(to){if(!this.dom.stateContainer)return;this.dom.stateContainer.classList.remove('state-ctl-ready','state-ctl-executing');this.dom.stateContainer.classList.add('state-ctl-'+to);},getFunctionDescription:function(func){switch(func){case'/':return _('Extend to root directory');case'/overlay':return _('Expand overlay');case'/opt':return _('Docker data disk');case'/dev':return _('Normal mount');default:return func;}},getFormatTypeDescription:function(type){switch(type){case'0':return _('No formatting');case'ext4':return _('EXT4');case'btrfs':return _('Btrfs');case'ntfs':return _('NTFS');default:return type;}},handleSaveApply:null,handleSave:null,handleReset:null});