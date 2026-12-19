/* kwrt-vantage-plus: helpers for the Wireless page (wireless-plus).
   One card per band (SSID, hidden, security, channel/width, power, country, clients, channel busy, 5 GHz health and
   watchdog), confirmations that say who loses Wi-Fi before Restart / Disable / Remove, and a compact station list.
   Read-only: every change still goes through the stock buttons and forms. */
const vpWl={
	css:'@@CSS@@',
	info:null,prev:null,busyNow:{},peer:{},infoAt:0,radios:[],wifis:[],stations:[],hosts:null,
	load(){
		const self=this;
		return Promise.all([self.loadInfo(),L.resolveDefault(fs.exec_direct('/usr/libexec/luci-peeraddr'),'')]).then(function(r){
			try{self.peer=JSON.parse(r[1])||{};}catch(e){self.peer={};}
		});
	},
	loadInfo(){
		const self=this;
		return L.resolveDefault(fs.exec_direct('/usr/libexec/wifi-plus-info'),'').then(function(txt){
			let j=null;try{j=JSON.parse(txt);}catch(e){}
			if(!j)return;
			if(self.info&&self.info.survey){
				Object.keys(j.survey||{}).forEach(function(i){
					const a=self.info.survey[i],b=j.survey[i];
					if(a&&b&&b.active>a.active)self.busyNow[i]={busy:Math.round((b.busy-a.busy)*100/(b.active-a.active)),tx:b.tx-a.tx};
				});
			}
			self.info=j;self.infoAt=Date.now();
		});
	},
	band(r){const b=r?(r.get('band')||''):'';return b=='5g'?'5 GHz':b=='2g'?'2.4 GHz':b=='6g'?'6 GHz':b=='60g'?'60 GHz':(r?r.getName():'');},
	ago(sec){if(!(sec>0))return '';if(sec<60)return sec+'s';if(sec<3600)return Math.floor(sec/60)+'m';if(sec<86400)return Math.floor(sec/3600)+'h '+Math.floor(sec%3600/60)+'m';return Math.floor(sec/86400)+'d '+Math.floor(sec%86400/3600)+'h';},
	quality(sig){return sig>=-60?['good',_('Good')]:sig>=-70?['fair',_('Fair')]:['weak',_('Weak')];},
	via(){return (this.peer||{}).remote_addr||'';},
	staIp(bss){return this.hosts?(this.hosts.getIPAddrByMACAddr(bss.mac)||''):'';},
	isHere(bss){const ra=this.via();return !!ra&&this.staIp(bss)==ra;},
	staOf(fn){return this.stations.filter(fn);},
	radioOf(id){return this.radios.filter(function(r){return r.getName()==id;})[0];},
	wifiOf(id){return this.wifis.filter(function(w){return w.getName()==id;})[0];},
	sec(w){try{return w.getActiveEncryption()||'-';}catch(e){return '-';}},

	/* ---- one card per radio ---- */
	cards(){
		const self=this,out=[];
		this.radios.forEach(function(r){
			const nets=self.wifis.filter(function(w){return w.getWifiDeviceName()==r.getName();});
			const sta=self.staOf(function(s){return s.radio&&s.radio.getName()==r.getName();});
			const w0=nets.filter(function(w){return w.isUp&&w.isUp();})[0]||nets[0];
			const ifn=w0&&w0.getIfname?w0.getIfname():null,bn=ifn?self.busyNow[ifn]:null,sv=ifn&&self.info&&self.info.survey?self.info.survey[ifn]:null;
			const busy=bn?bn.busy:(sv&&sv.active?Math.round(sv.busy*100/sv.active):null);
			const ch=w0&&w0.getChannel?w0.getChannel():null,ht=r.get('htmode')||'',pw=w0&&w0.getTXPower?w0.getTXPower():null;
			const kv=[
				[_('Channel'),ch?(ch+(ht?' · '+ht.replace(/^(VHT|HE|EHT|HT)/,'')+' MHz':'')):'-'],
				[_('Power'),pw!=null?pw+' dBm':'-'],
				[_('Country'),r.get('country')||'-'],
				[_('Clients'),String(sta.length)],
				[_('Channel busy'),busy!=null?busy+'%'+(bn?'':' '+_('(average)')):'-']
			];
			const ssids=nets.map(function(w){
				const off=w.get('disabled')=='1'||r.get('disabled')=='1';
				return E('div',{'class':'vp-ssid'+(off?' vp-dim':'')},[
					E('strong',{},w.getSSID()||'?'),' ',
					w.get('hidden')=='1'?E('span',{'class':'vp-badge vp-b-mut'},_('hidden')):'',' ',
					off?E('span',{'class':'vp-badge vp-b-mut'},_('disabled')):'',' ',
					E('span',{'class':'vp-muted vp-sm'},self.sec(w)+' · '+_('network %s').format(L.toArray(w.get('network')).join(', ')||'-'))
				]);
			});
			const w=self.health(r,ifn);
			out.push(E('div',{'class':'vp-card'},[
				E('div',{'class':'vp-ch'},[E('span',{'class':'vp-band'},self.band(r))]),
				E('div',{},ssids),
				E('div',{'class':'vp-kv'},kv.map(function(x){return E('div',{},[E('span',{'class':'vp-muted vp-sm'},x[0]),E('span',{'class':'vp-mono'},x[1])]);})),
				w.length?E('div',{'class':'vp-warns'},w.map(function(x){return E('div',{'class':'vp-iss vp-'+x[0]},x[1]);})):''
			]));
		});
		return out;
	},
	health(r,ifn){
		const w=[],i=this.info||{},wd=i.watchdog;
		if(r.get('band')=='5g'&&i.ath11k){
			if(i.pdev_errors>0)w.push(['err',_('Kernel log has %d “invalid pdev_id” errors: the sign of the 5 GHz firmware hang. A reboot clears it.').format(i.pdev_errors)]);
			const bn=ifn?this.busyNow[ifn]:null;
			if(bn&&bn.tx===0)w.push(['warn',_('The radio sent nothing since the last check (not even beacons). If this lasts, 5 GHz is hung.')]);
		}
		if(wd&&wd.iface&&ifn==wd.iface){
			const last=wd.last_reboot?new Date(wd.last_reboot*1000).toLocaleString():null;
			const lnk=function(s){return [s,' ',E('a',{'href':L.url('admin/system/syscontrol/autoreboot'),'title':_('Change or pause the watchdog')},_('Watchdog settings'))];};
			if(!wd.enabled)w.push(['info',lnk(_('Watchdog off.'))]);
			else if(wd.hold)w.push(['warn',lnk(_('Watchdog paused until the next reboot.'))]);
			else w.push(['info',lnk(_('Watchdog on: reboots the router if this radio sends nothing for %d min (at most %d times a day).').format(wd.minutes,wd.max_per_day||3)+(wd.stuck?' '+_('Stuck checks so far: %d.').format(wd.stuck):'')+(last?' '+_('Last watchdog reboot: %s.').format(last):''))]);
		}
		return w;
	},
	box(){
		return E('div',{'class':'cbi-section vp-wl vp-ov'},[
			E('h3',{},_('Wi-Fi at a glance')),
			E('div',{'class':'vp-cards'},this.cards())
		]);
	},

	/* ---- confirmations ---- */
	staOn(radioId,netId){
		const self=this;
		return this.staOf(function(s){return netId?(s.network&&s.network.getName()==netId):(s.radio&&s.radio.getName()==radioId);});
	},
	hereNote(list){return list.some(L.bind(this.isHere,this))?' '+_('You are connected through it: this page drops too.'):'';},
	ask(title,msg,okLabel){
		return new Promise(function(resolve){
			ui.showModal(title,[
				E('p',{},msg),
				E('div',{'class':'right'},[
					E('button',{'class':'btn cbi-button','click':function(){ui.hideModal();resolve(false);}},_('Cancel')),' ',
					E('button',{'class':'btn cbi-button cbi-button-negative important','click':function(){ui.hideModal();resolve(true);}},okLabel)
				])
			]);
		});
	},
	restartMsg(id){
		const r=this.radioOf(id),st=this.staOn(id),i=this.info||{};
		let m=_('%d devices on %s drop and reconnect.').format(st.length,this.band(r));
		if(i.ath11k&&r&&r.get('band')=='5g')m+=' '+_('On this router (ath11k), restarting the 5 GHz radio has made the whole router reboot before: the Internet would then be down for a few minutes.');
		return m+this.hereNote(st);
	},
	toggleMsg(id){
		const w=this.wifiOf(id);if(!w)return null;
		if(w.get('disabled')=='1')return null;
		const st=this.staOn(null,id);
		return _('%d devices on “%s” lose Wi-Fi. It applies right away.').format(st.length,w.getSSID()||id)+this.hereNote(st);
	},
	removeMsg(id){
		const w=this.wifiOf(id),st=this.staOn(null,id);
		return _('“%s” is deleted when you press Save & Apply; %d devices on it lose Wi-Fi.').format(w?(w.getSSID()||id):id,st.length)+this.hereNote(st);
	},
	guard(ctx,fn,kind){
		const self=this,args=[].slice.call(arguments,3);
		return function(ev){
			const msg=kind=='restart'?self.restartMsg(args[0]):self.toggleMsg(args[0]);
			const go=function(){return fn.apply(ctx,args.concat([ev]));};
			if(!msg)return go();
			return self.ask(kind=='restart'?_('Restart %s radio?').format(self.band(self.radioOf(args[0]))):_('Disable this Wi-Fi?'),msg,kind=='restart'?_('Restart'):_('Disable')).then(function(ok){if(ok)return go();});
		};
	},
	confirmRemove(section,id,ev){
		return this.ask(_('Remove this Wi-Fi?'),this.removeMsg(id),_('Remove')).then(function(ok){if(ok)return section.handleRemove(id,{vpOk:true,target:ev&&ev.target});});
	},

	/* ---- station list ---- */
	host(bss,hint){
		const st=this.isHere(bss);
		const el=E('span',{'class':'vp-host'});
		el.innerHTML=hint;
		const sub=[];
		if(bss.connected_time)sub.push(_('connected %s').format(this.ago(bss.connected_time)));
		if(st)sub.push(_('this is you'));
		return E('div',{},[el,sub.length?E('div',{'class':'vp-muted vp-sm'},sub.join(' · ')):'']);
	},
	signal(bss){
		const q=this.quality(bss.signal);
		return E('span',{'class':'vp-sig vp-q-'+q[0],'title':_('Signal %d dBm, noise %d dBm').format(bss.signal,bss.noise)},[E('strong',{},q[1]),' ',E('span',{'class':'vp-mono vp-sm'},bss.signal+' dBm')]);
	},
	rate(bss){
		const f=function(x){return x&&x.rate?Math.round(x.rate/1000):'?';};
		return E('span',{'class':'vp-mono','title':_('Router to device: %s\nDevice to router: %s').format(format_wifirate(bss.tx),format_wifirate(bss.rx))},'%s / %s Mb/s'.format(f(bss.tx),f(bss.rx)));
	},
	tweakRow(bss,row){
		const b=this.band(bss.radio);
		if(row[0]&&row[0].appendChild)row[0].appendChild(E('span',{'class':'vp-badge vp-b-band'},b));
		row[1]=E('span',{'class':'vp-mono vp-sm'},bss.mac);
	},

	/* ---- paint ---- */
	paint(root,data){
		if(data){this.hosts=data[0]||this.hosts;this.radios=data[1]||this.radios;this.wifis=data[2]||this.wifis;this.stations=data[3]||this.stations;}
		if(!root)return;
		const n=this.box(),o=root.querySelector(':scope > .vp-ov');
		if(o)root.replaceChild(n,o);else root.insertBefore(n,root.firstChild);
		if(Date.now()-this.infoAt>14000)this.loadInfo();
	},
	wrap(nodes,title,table){
		this.root=E('div',{'class':'vp-wl-root'},[E('style',{},[this.css]),nodes,title,table]);
		this.paint(this.root);
		return this.root;
	}
};
