/* ---- partexp-plus: predict what /usr/bin/partexp autopart will do, before it runs ---- */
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
},
