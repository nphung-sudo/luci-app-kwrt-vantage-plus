/* kwrt-vantage-plus: helpers for Channel Analysis (channel_analysis-plus).
   Opening the page shows the saved result of the last scan; a new scan only runs after "Scan now" and a
   confirmation (radios on ath11k can hang when scanning). All radio access goes through /usr/libexec/wifi-scan,
   whose "run" needs write access. Adds a summary per band: your channel, how crowded it is, least crowded
   choices (suggestion only, nothing is changed). */
const vpCa={
	css:'@@CSS@@',
	time:{},
	scan(view,dev,ifname){
		const name=dev.getName(),force=!!(view.vpForce&&view.vpForce[name]);
		if(view.vpForce)delete view.vpForce[name];
		return fs.exec('/usr/libexec/wifi-scan',[force?'run':'last',ifname]).then(function(res){
			const m=String(res.stderr||'').match(/time=(\d+)/);
			vpCa.time[name]=m?+m[1]:null;
			if(force&&res.code!==0)throw new Error(String(res.stderr||'').trim()||_('Wireless scan failed'));
			return parseIwScan(res.stdout);
		}).catch(function(e){
			if(force)ui.addNotification(null,E('p',_('Scan failed: %s').format(e.message)),'warning');
			return [];
		});
	},
	ask(view){
		const radio=view.radios[view.active_tab];if(!radio)return;
		const is5=radio.band==5||radio.band=='5';
		const msg=[_('The radio leaves its channel for a few seconds to listen: devices on this band may pause briefly.')];
		if(is5&&view.vpAth11k)msg.push(_('On this router (ath11k) the 5 GHz radio has hung before; a scan is the kind of action that can trigger it. If 5 GHz stops, the watchdog or a reboot brings it back.'));
		ui.showModal(_('Scan %s now?').format(view.active_tab),[
			msg.map(function(m){return E('p',{},m);}),
			E('div',{'class':'right'},[
				E('button',{'class':'btn cbi-button','click':ui.hideModal},_('Cancel')),' ',
				E('button',{'class':'btn cbi-button cbi-button-action important','click':function(){
					ui.hideModal();
					view.vpForce=view.vpForce||{};view.vpForce[radio.dev.getName()]=true;
					radio.refreshPromise=null;
					view.handleScanRefresh();
				}},_('Scan now'))
			])
		]);
	},
	weight(sig){return sig>=-65?3:sig>=-78?2:1;},
	/* channel groups the router can use, by its width */
	groups(band,chans,width){
		const out=[];
		if(band==2){
			[1,6,11].filter(function(c){return chans.indexOf(c)>=0;}).forEach(function(c){out.push({label:String(c),lo:c-4,hi:c+4,dfs:false});});
			return out;
		}
		const n=Math.max(1,(width||20)/20),seen={};
		chans.slice().sort(function(a,b){return a-b;}).forEach(function(c){
			const base=c>=149?149:36,g=Math.floor((c-base)/(4*n)),key=base+'-'+g;
			if(seen[key])seen[key].ch.push(c);else{seen[key]={ch:[c]};out.push(seen[key]);}
		});
		return out.filter(function(g){return g.ch.length==n;}).map(function(g){
			const lo=g.ch[0],hi=g.ch[g.ch.length-1];
			return {label:lo==hi?String(lo):lo+'–'+hi,lo:lo,hi:hi,dfs:band==5&&lo>=52&&hi<=144};
		});
	},
	/* channel span of a scanned network, in channel numbers (one number = 5 MHz), same rules as the stock graph */
	span(r){
		let c=+r.channel,w=20;
		const ht=r.ht_operation,vht=r.vht_operation,he=r.he_operation;
		if(ht){if(ht.secondary_channel_offset=='below'){w=40;c-=2;}else if(ht.secondary_channel_offset=='above'){w=40;c+=2;}}
		if(vht&&vht.channel_width>40){
			c=+vht.center_freq_1||c;w=80;
			if(vht.channel_width==160)w=160;
			else if(vht.channel_width==80&&vht.center_freq_2&&Math.abs(vht.center_freq_2-vht.center_freq_1)==8){w=160;c=+vht.center_freq_2;}
		}
		if(he&&he.channel_width>20){c=+he.center_freq_1||c;w=+he.channel_width;}
		const half=2*w/20;
		return {c:c,w:w,lo:c-half,hi:c+half};
	},
	mySpan(dev,band){
		const ch=+dev.get('channel');if(!ch)return null;
		const ht=String(dev.get('htmode')||''),w=band==2?((+((ht.match(/(\d+)$/)||[])[1])||20)>=40?40:20):(+((ht.match(/(\d+)$/)||[])[1])||20);
		let c=ch;
		if(band!=2&&w>20){const n=w/20,base=ch>=149?149:36,g=Math.floor((ch-base)/(4*n));c=base+g*4*n+2*(n-1);}
		return {c:c,w:w,lo:c-2*w/20,hi:c+2*w/20,ch:ch};
	},
	/* who else uses 5 GHz channels (radar sharing, DFS). 2.4 GHz and channels 36–48 / 149–165 have no radar. */
	ZONES:{
		mil:{short:_('military radar'),long:_('5250–5350 and 5470–5725 MHz (channels 52–64, 100–116, 132–144) are shared with military and maritime radars and radar satellites. The router must listen for radar first (about 1 min) and leave the channel when it hears one.')},
		wx:{short:_('weather radar'),long:_('5600–5650 MHz (channels 120–128) is used by weather radars. Strictest rules: in Europe the router must listen for 10 min before using it, and many routers skip it.')}
	},
	zone(c){if(c>=120&&c<=128)return {k:'wx'};if((c>=52&&c<=64)||(c>=100&&c<=144))return {k:'mil'};return null;},
	esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});},
	hue(s){let h=2166136261;s=String(s||'?');for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return Math.round((h%1000)*137.508)%360;},
	chart(band,chans,nets,mine,best){
		const self=this,W=1000,H=310,L0=52,R0=W-14,T0=26,B0=250,step=band==2?1:4;
		chans=chans.slice().sort(function(a,b){return a-b;});
		if(!chans.length)return '';
		const idx=function(ch){let k=0;for(let i=1;i<chans.length;i++)if(Math.abs(ch-chans[i])<Math.abs(ch-chans[k]))k=i;return k+(ch-chans[k])/step;};
		const pad=band==2?1.6:0.9,x=function(ch){return L0+(idx(ch)+pad)*(R0-L0)/(chans.length-1+2*pad);};
		const y=function(s){s=Math.max(-100,Math.min(-25,s));return T0+(-25-s)*(B0-T0)/75;};
		const o=[];
		const cid='vpclip'+band;o.push('<svg class="vp-ca-chart" viewBox="0 0 '+W+' '+H+'" role="img"><defs><clipPath id="'+cid+'"><rect x="'+L0+'" y="0" width="'+(R0-L0)+'" height="'+H+'"/></clipPath></defs><g clip-path="url(#'+cid+')">');
		/* DFS band */
		if(band==5){const half=(x(chans[1])-x(chans[0]))/2;let run=null;const runs=[];chans.forEach(function(c){const z=self.zone(c);if(run&&run.z==(z&&z.k)&&c-run.last<=4){run.last=c;}else{if(run)runs.push(run);run={z:z&&z.k,first:c,last:c};}});if(run)runs.push(run);runs.filter(function(r){return r.z;}).forEach(function(r){const a=x(r.first)-half,b=x(r.last)+half,Z=self.ZONES[r.z];o.push('<rect class="vp-z vp-z-'+r.z+'" x="'+a+'" y="'+T0+'" width="'+(b-a)+'" height="'+(B0-T0)+'"><title>'+self.esc(Z.long)+'</title></rect><text class="vp-z-t vp-z-t-'+r.z+'" x="'+((a+b)/2)+'" y="'+(B0+44)+'" text-anchor="middle">'+self.esc(Z.short)+'</text>');});}
		/* your channel */
		if(mine){const a=x(mine.lo),b=x(mine.hi);o.push('<rect class="vp-mine" x="'+a+'" y="'+T0+'" width="'+(b-a)+'" height="'+(B0-T0)+'" rx="6"/><text class="vp-mine-t" x="'+((a+b)/2)+'" y="'+(T0-8)+'" text-anchor="middle">'+self.esc(_('Your Wi-Fi'))+'</text>');}
		/* suggestion */
		if(best&&(!mine||best.ghi<=mine.lo||best.glo>=mine.hi)){const a=x(best.glo)+2,b=x(best.ghi)-2;o.push('<rect class="vp-best" x="'+a+'" y="'+(T0+2)+'" width="'+(b-a)+'" height="'+(B0-T0-4)+'" rx="6"/><text class="vp-best-t" x="'+((a+b)/2)+'" y="'+(B0-8)+'" text-anchor="middle">'+self.esc(_('Least crowded'))+'</text>');}
		/* networks, weakest first so the strong ones are on top */
		const ns=nets.slice().sort(function(a,b){return a.signal-b.signal;});
		ns.forEach(function(r){
			const s=r._span,a=x(s.lo),b=x(s.hi),t=y(r.signal),sl=Math.min(14,(b-a)/4),h=self.hue(r.ssid||r.bssid);
			o.push('<polygon class="vp-net" style="--h:'+h+'" points="'+[a,B0,a+sl,t,b-sl,t,b,B0].reduce(function(p,v,i){return p+(i%2?','+v.toFixed(1)+' ':v.toFixed(1));},'')+'"><title>'+self.esc((r.ssid||_('hidden'))+' · '+r.signal+' dBm · '+_('channel')+' '+r.channel+' · '+s.w+' MHz')+'</title></polygon>');
		});
		ns.slice().reverse().filter(function(r){return r.signal>-88;}).slice(0,10).forEach(function(r){
			const s=r._span;o.push('<text class="vp-net-t" style="--h:'+self.hue(r.ssid||r.bssid)+'" x="'+((x(s.lo)+x(s.hi))/2)+'" y="'+(y(r.signal)-6)+'" text-anchor="middle">'+self.esc((r.ssid||_('hidden')).slice(0,18))+'</text>');
		});
		o.push('</g>');
		/* grid */
		[-30,-50,-70,-90].forEach(function(s){o.push('<line class="vp-grid" x1="'+L0+'" x2="'+R0+'" y1="'+y(s)+'" y2="'+y(s)+'"/><text class="vp-ax" x="'+(L0-8)+'" y="'+(y(s)+4)+'" text-anchor="end">'+s+'</text>');});
		o.push('<text class="vp-ax" x="'+(L0-8)+'" y="'+(T0-8)+'" text-anchor="end">dBm</text>');
		/* axis */
		o.push('<line class="vp-axis" x1="'+L0+'" x2="'+R0+'" y1="'+B0+'" y2="'+B0+'"/>');
		chans.forEach(function(c,i){
			if(i&&c-chans[i-1]>step)o.push('<line class="vp-gap" x1="'+((x(c)+x(chans[i-1]))/2)+'" x2="'+((x(c)+x(chans[i-1]))/2)+'" y1="'+(B0+6)+'" y2="'+(B0+26)+'"/>');
			o.push('<text class="vp-ax'+(mine&&c==mine.ch?' vp-ax-mine':'')+'" x="'+x(c)+'" y="'+(B0+20)+'" text-anchor="middle">'+c+'</text>');
		});
		o.push('</svg>');
		return o.join('');
	},
	summary(view,radio,results){
		const self=this,dev=radio.dev,band=+radio.band,name=dev.getName();
		const chans=Object.keys(radio.graph.offset_tbl||{}).map(Number).filter(function(c){return band==2?(c>=1&&c<=14):(band==5?(c>=36&&(c<149?(c<=144&&c%4==0):(c-149)%4==0)):(c%4==1));});
		const ht=String(dev.get('htmode')||''),width=+((ht.match(/(\d+)$/)||[])[1]||20);
		const mine=this.mySpan(dev,band);
		const nets=results.filter(function(r){return (r.band==null||+r.band==band)&&!r.stale&&r.signal!=null;});
		nets.forEach(function(r){r._span=self.span(r);});
		const gs=this.groups(band,chans,band==2?20:width);
		gs.forEach(function(g){
			const glo=g.lo-(band==2?-2:2),ghi=g.hi+(band==2?-2:2);
			g.glo=glo;g.ghi=ghi;g.n=0;g.w=0;g.top=null;
			nets.forEach(function(r){if(r._span.lo<ghi&&glo<r._span.hi){g.n++;g.w+=self.weight(r.signal);if(!g.top||r.signal>g.top.signal)g.top=r;}});
		});
		const cur=mine?gs.filter(function(g){return mine.ch>=g.lo&&mine.ch<=g.hi;})[0]:null;
		const best=gs.slice().sort(function(a,b){return a.w-b.w||(a.dfs-b.dfs)||a.lo-b.lo;});
		const t=this.time[name];
		const head=E('div',{'class':'vp-ca-head'},[
			E('div',{},t?[E('strong',{},_('%d networks nearby').format(nets.length)),' ',E('span',{'class':'vp-muted vp-sm'},_('scanned %s').format(new Date(t*1000).toLocaleString()))]:E('em',{},_('No scan yet for this band. Press “Scan now” to see the networks around you.'))),
			t&&mine?E('div',{'class':'vp-sm'},[_('Your Wi-Fi: channel %d%s').format(mine.ch,width>20&&band!=2?' · '+width+' MHz':''),' — ',
				cur?(cur.n?_('shares the air with %d networks, strongest %d dBm (%s)').format(cur.n,cur.top.signal,cur.top.ssid||_('hidden')):_('no other network on it')):'-']):''
		]);
		const chart=E('div',{'class':'vp-ca-chartbox'});
		chart.innerHTML=this.chart(band,chans,nets,mine,t&&best[0]&&best[0]!==cur?best[0]:null);
		const strip=t?E('div',{'class':'vp-ca-strip'},gs.map(function(g){
			const lvl=g.w==0?'free':(g.w<=3?'some':'busy');
			return E('div',{'class':'vp-cell vp-'+lvl+(g===cur?' vp-cur':'')+(g===best[0]?' vp-top':''),'title':g.top?_('strongest: %s %d dBm').format(g.top.ssid||_('hidden'),g.top.signal):''},[
				E('div',{'class':'vp-cell-ch'},g.label),
				band==5?E('div',{'class':'vp-cell-z'},(function(){let w=false,m=false;for(let c=g.lo;c<=g.hi;c+=4){const z=self.zone(c);if(z&&z.k=='wx')w=true;else if(z)m=true;}return w?_('weather radar'):(m?_('military radar'):_('no radar'));})()):'',
				E('div',{'class':'vp-cell-n'},g.n?(g.n==1?_('1 network'):_('%d networks').format(g.n)):_('free')),
				g===cur?E('div',{'class':'vp-cell-tag'},_('yours')):(g===best[0]?E('div',{'class':'vp-cell-tag'},_('best')):'')
			]);
		})):'';
		const foot=t?E('div',{'class':'vp-muted vp-sm'},_('Green = free, amber = a few or weak networks, red = crowded (more and stronger networks), for the router’s channel width.')+(gs.some(function(g){return g.dfs;})?' '+_('DFS channels must pause for a minute when radar is detected.'):'')+' '+_('Only a suggestion: the channel is set in Wireless → Overview → Edit.')):'';
		const zinfo=band==5?E('details',{'class':'vp-ca-zones'},[E('summary',{},_('Who else uses 5 GHz')),E('table',{'class':'vp-ztbl'},[
			['36–48','5150–5250 MHz',_('no radar; free to use (indoor)'),''],
			['52–64','5250–5350 MHz',_('military radars, radar satellites (earth observation); DFS'),'mil'],
			['100–116','5470–5590 MHz',_('military and maritime radars; DFS'),'mil'],
			['120–128','5590–5650 MHz',_('weather radars; strictest DFS, up to 10 min listening in Europe'),'wx'],
			['132–144','5650–5730 MHz',_('military and maritime radars; DFS'),'mil'],
			['149–165','5735–5835 MHz',_('no radar under US rules; other countries may limit it'),'']
		].map(function(r){return E('tr',{},[E('td',{'class':'vp-mono'},r[0]),E('td',{'class':'vp-mono vp-muted'},r[1]),E('td',{'class':r[3]?'vp-zc-'+r[3]:''},r[2])]);})),E('div',{'class':'vp-muted vp-sm'},_('When a radar is heard the router leaves the channel at once and avoids it for 30 min; Wi-Fi drops for a moment. The router uses country code %s.').format(radio.dev.get('country')||'-'))]):'';
		const box=E('div',{'class':'vp-ca-sum'},[head,chart,strip,zinfo,foot]);
		const tab=radio.graph.tab,old=tab.querySelector('.vp-ca-sum');
		if(old)tab.replaceChild(box,old);else tab.insertBefore(box,tab.firstChild);
	},
	style(){return E('style',{},[this.css]);}
};
