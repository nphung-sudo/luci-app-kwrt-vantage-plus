'use strict';'require view';'require request';'require network';'require fs';'require ui';'require rpc';'require tools.prng as random';function parseIwDevMap(stdout){const byPhy={};let currentPhy=null;for(const rawLine of String(stdout||'').split(/\n/)){const phyMatch=rawLine.match(/^\s*phy#(\d+)\s*$/);const ifMatch=rawLine.match(/^\s*Interface\s+(\S+)\s*$/);if(phyMatch){currentPhy=`phy${phyMatch[1]}`;byPhy[currentPhy]??=[];continue;}
if(currentPhy&&ifMatch)
byPhy[currentPhy].push(ifMatch[1]);}
return Object.entries(byPhy).reduce((map,entry)=>{const phy=entry[0];const ifaces=entry[1];const preferred=ifaces.find((ifname)=>!/^(wifi\d+$|tmpsta\d+$|tmp\.)/.test(ifname))||ifaces.find((ifname)=>/^wifi\d+$/.test(ifname))||ifaces[0];const temp=`tmpsta${phy.replace(/^phy/, '')}`;ifaces.forEach((ifname)=>{map[ifname]={phy:phy,preferred:preferred,temp:temp};});return map;},{});}
function decodeIwSSID(raw){const value=String(raw||'');const bytes=[];let hasEscapes=false;let hasWideChars=false;if(value==='')
return null;for(let i=0;i<value.length;){if(value[i]=='\\'&&value[i+1]=='x'&&i+3<value.length){const hex=value.substr(i+2,2);const byte=parseInt(hex,16);if(!isNaN(byte)){bytes.push(byte);i+=4;hasEscapes=true;continue;}}
const code=value.charCodeAt(i++);if(code>0xff){hasWideChars=true;continue;}
if(code!==0)
bytes.push(code&0xff);}
if(hasWideChars)
return value.replace(/\u0000+/g,'').trim()||null;if(!bytes.length)
return null;try{if((hasEscapes||bytes.some((byte)=>byte>=0x80))&&typeof(TextDecoder)=='function')
return new TextDecoder('utf-8',{fatal:false}).decode(new Uint8Array(bytes)).trim()||null;}
catch(e){}
return String.fromCharCode.apply(null,bytes).replace(/\u0000+/g,'').trim()||null;}
function frequencyToChannel(freq){freq=+freq;if(isNaN(freq)||freq<=0)
return null;if(freq==2484)
return 14;if(freq>=2412&&freq<=2472)
return Math.round((freq-2407)/5);if(freq>=5000&&freq<=5895)
return Math.round((freq-5000)/5);if(freq>=5955&&freq<=7115)
return Math.round((freq-5950)/5);return null;}
function deriveBand(res){const freq=+res.mhz;const channel=+res.channel;if(!isNaN(freq)&&freq>=5955)
return 6;if(!isNaN(freq)&&freq>=5000)
return 5;if(!isNaN(freq)&&freq>=2400)
return 2;if(!isNaN(channel)&&channel>=36)
return 5;if(!isNaN(channel)&&channel>=1&&channel<=14)
return 2;return null;}
function normalizeScanResult(res){const out=Object.assign({},res);out.ssid=decodeIwSSID(out.ssid);out.channel=+out.channel||frequencyToChannel(out.mhz);out.mhz=+out.mhz||null;out.band=deriveBand(out);out.mode=out.mode||'Master';return out;}
function parseChannelWidth(widthText){const value=String(widthText||'');if(/80\+80/i.test(value))
return 8080;if(/160/i.test(value))
return 160;if(/80/i.test(value))
return 80;if(/20 or 40/i.test(value))
return 40;return 20;}
function parseIwScan(stdout){const results=[];const lines=String(stdout||'').split(/\n/);let current=null;let section=null;function finishCurrent(){if(!current?.bssid||current.signal==null)
return;results.push(normalizeScanResult(current));}
for(const rawLine of lines){const line=rawLine.trim();const bssMatch=line.match(/^BSS\s+([0-9a-f:]{17})\b/i);if(bssMatch){finishCurrent();current={bssid:bssMatch[1].toUpperCase(),mode:'Master'};section=null;continue;}
if(!current||line==='')
continue;const freqMatch=line.match(/^freq:\s*(\d+)/i);if(freqMatch){current.mhz=+freqMatch[1];if(current.channel==null)
current.channel=frequencyToChannel(current.mhz);continue;}
const signalMatch=line.match(/^signal:\s*(-?\d+(?:\.\d+)?)\s*dBm/i);if(signalMatch){current.signal=Math.round(parseFloat(signalMatch[1]));continue;}
const ssidMatch=line.match(/^SSID:\s*(.*)$/);if(ssidMatch){current.ssid=decodeIwSSID(ssidMatch[1]);continue;}
const capabilityMatch=line.match(/^capability:\s*([A-Z-]+)/i);if(capabilityMatch){if(/IBSS/i.test(capabilityMatch[1]))
current.mode='Ad-Hoc';else if(/ESS/i.test(capabilityMatch[1]))
current.mode='Master';continue;}
if(/^HT operation:/i.test(line)){current.ht_operation??={};section='ht';continue;}
if(/^VHT operation:/i.test(line)){current.vht_operation??={};section='vht';continue;}
if(/^HE operation:/i.test(line)){current.he_operation??={};section='he';continue;}
if(/^EHT operation:/i.test(line)){current.eht_operation??={};section='eht';continue;}
if(section=='ht'){const primaryMatch=line.match(/primary channel:\s*(\d+)/i);const offsetMatch=line.match(/secondary channel offset:\s*(below|above|no secondary)/i);const widthMatch=line.match(/STA channel width:\s*(20 MHz|any)/i);if(primaryMatch){current.channel=+primaryMatch[1];continue;}
if(offsetMatch){current.ht_operation.secondary_channel_offset=offsetMatch[1]=='no secondary'?'none':offsetMatch[1];if(offsetMatch[1]=='above'||offsetMatch[1]=='below')
current.ht_operation.channel_width=2040;continue;}
if(widthMatch&&widthMatch[1]=='20 MHz')
current.ht_operation.channel_width=20;}
else if(section=='vht'){const widthMatch=line.match(/channel width:\s*([0-9]+)\s*\(([^)]+)\)/i);const center1Match=line.match(/center freq segment 1:\s*(\d+)/i);const center2Match=line.match(/center freq segment 2:\s*(\d+)/i);if(widthMatch){current.vht_operation.channel_width=parseChannelWidth(widthMatch[2]);continue;}
if(center1Match){current.vht_operation.center_freq_1=+center1Match[1];continue;}
if(center2Match){current.vht_operation.center_freq_2=+center2Match[1];continue;}}
else if(section=='he'){const widthMatch=line.match(/channel width:\s*(20|40|80|160|320)\s*MHz/i);const center1Match=line.match(/center freq segment 1:\s*(\d+)/i);const center2Match=line.match(/center freq segment 2:\s*(\d+)/i);if(widthMatch){current.he_operation.channel_width=+widthMatch[1];continue;}
if(center1Match){current.he_operation.center_freq_1=+center1Match[1];continue;}
if(center2Match){current.he_operation.center_freq_2=+center2Match[1];continue;}}
else if(section=='eht'){const widthMatch=line.match(/channel width:\s*(320)\s*MHz/i);const center2Match=line.match(/center freq segment 2:\s*(\d+)/i);if(widthMatch){current.eht_operation.channel_width=+widthMatch[1];continue;}
if(center2Match)
current.eht_operation.center_freq_2=+center2Match[1];}}
finishCurrent();return results;}
function getSignalPercent(res){const qv=+res.quality;const qm=+res.quality_max;if(qv>0&&qm>0)
return Math.floor((100/qm)*qv);if(res.signal!=null)
return Math.max(0,Math.min(100,Math.round(((+res.signal)+110)/70*100)));return 0;}

/* kwrt-vantage-plus: helpers for Channel Analysis (channel_analysis-plus).
   Opening the page shows the saved result of the last scan; a new scan only runs after "Scan now" and a
   confirmation (radios on ath11k can hang when scanning). All radio access goes through /usr/libexec/wifi-scan,
   whose "run" needs write access. Adds a summary per band: your channel, how crowded it is, least crowded
   choices (suggestion only, nothing is changed). */
const vpCa={
	css:".vp-ca .cbi-title-section { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 0 0 18px; padding: 0 0 14px; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }\n.vp-ca .cbi-title-section h2 { margin: 0; }\n.vp-ca-hint { margin-top: 2px; }\n.vp-ca [id=\"channel_graph\"] { display: none !important; }\n.vp-ca-sum { margin: 14px 0 16px; display: flex; flex-direction: column; gap: 12px; }\n.vp-ca-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; align-items: baseline; }\n.vp-ca-chartbox { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 12px; padding: 8px 6px 2px; background: color-mix(in srgb, var(--text-3, #888) 4%, transparent); }\n.vp-ca-chart { width: 100%; height: auto; display: block; font-family: var(--v-mono, monospace); }\n.vp-ca-chart .vp-grid { stroke: var(--text-3, #888); stroke-opacity: .18; stroke-dasharray: 3 5; }\n.vp-ca-chart .vp-axis { stroke: var(--text-3, #888); stroke-opacity: .5; }\n.vp-ca-chart .vp-ax { fill: var(--text-3, #888); font-size: 12px; }\n.vp-ca-chart .vp-ax-mine { fill: var(--accent, #c6e02a); font-weight: 700; }\n.vp-ca-chart .vp-mine { fill: var(--accent, #c6e02a); fill-opacity: .10; stroke: var(--accent, #c6e02a); stroke-opacity: .55; }\n.vp-ca-chart .vp-mine-t { fill: var(--accent, #c6e02a); font-size: 12px; font-weight: 700; }\n.vp-ca-chart .vp-best { fill: none; stroke: var(--ok, #3fb950); stroke-dasharray: 6 5; stroke-opacity: .8; }\n.vp-ca-chart .vp-best-t { fill: var(--ok, #3fb950); font-size: 12px; font-weight: 600; }\n.vp-ca-chart .vp-net { fill: hsl(var(--h) 75% 58% / .16); stroke: hsl(var(--h) 75% 62%); stroke-width: 1.6; stroke-linejoin: round; }\n.vp-ca-chart .vp-net:hover { fill: hsl(var(--h) 75% 58% / .35); }\n.vp-ca-chart .vp-net-t { fill: hsl(var(--h) 75% 70%); font-size: 11.5px; font-family: inherit; paint-order: stroke; stroke: var(--s1, #111); stroke-width: 3px; }\n.vp-ca-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; }\n.vp-cell { border-radius: 10px; padding: 8px 10px; border: 1px solid transparent; position: relative; }\n.vp-cell-ch { font-family: var(--v-mono, monospace); font-weight: 700; font-size: .92em; }\n.vp-cell-n { font-size: .82em; opacity: .85; }\n.vp-cell-tag { position: absolute; top: 6px; right: 8px; font-size: .7em; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }\n.vp-free { background: color-mix(in srgb, var(--ok, #3fb950) 13%, transparent); color: var(--ok, #3fb950); }\n.vp-some { background: color-mix(in srgb, var(--warn, #d29922) 13%, transparent); color: var(--warn, #d29922); }\n.vp-busy { background: color-mix(in srgb, var(--err, #e5534b) 13%, transparent); color: var(--err, #e5534b); }\n.vp-cur { border-color: var(--accent, #c6e02a); }\n.vp-cur .vp-cell-tag { color: var(--accent, #c6e02a); }\n.vp-top { border-color: var(--ok, #3fb950); border-style: dashed; }\n.vp-muted { color: var(--text-3, #888); }\n.vp-sm { font-size: .85em; }\n.vp-ca-chart .vp-gap { stroke: var(--text-3, #888); stroke-opacity: .45; }\n.vp-ca-chart .vp-z-mil { fill: var(--text-3, #888); fill-opacity: .06; }\n.vp-ca-chart .vp-z-wx { fill: #6cb6ff; fill-opacity: .08; }\n.vp-ca-chart .vp-z-t { font-size: 11px; letter-spacing: .04em; }\n.vp-ca-chart .vp-z-t-mil { fill: var(--text-3, #888); }\n.vp-ca-chart .vp-z-t-wx { fill: #6cb6ff; }\n.vp-cell-z { font-size: .74em; opacity: .75; margin-top: 2px; }\n.vp-ca-zones summary { cursor: pointer; font-size: .9em; font-weight: 600; }\n.vp-ztbl { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: .86em; }\n.vp-ztbl td { padding: 4px 8px; border-bottom: 1px solid var(--line, rgba(127,127,127,.15)); }\n.vp-zc-mil { color: var(--warn, #d29922); }\n.vp-zc-wx { color: #6cb6ff; }",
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

const vpPlusView=view.extend({callFrequencyList:rpc.declare({object:'iwinfo',method:'freqlist',params:['device'],expect:{results:[]}}),scanViaIw(scanIfname){const attempts=[['dev',scanIfname,'scan'],['dev',scanIfname,'scan','ap-force'],['dev',scanIfname,'scan','dump']];let index=0;const tryNext=()=>{if(index>=attempts.length)
return[];return L.resolveDefault(fs.exec('/usr/sbin/iw',attempts[index++]),null).then((res)=>{const parsed=parseIwScan(res?.stdout);if(parsed.length||res?.code===0)
return parsed;return tryNext();}).catch(()=>tryNext());};return tryNext();},cleanupTemporaryScanIface(tempIfname){return L.resolveDefault(fs.exec('/usr/sbin/ip',['link','set',tempIfname,'down']),null).then(()=>L.resolveDefault(fs.exec('/usr/sbin/iw',['dev',tempIfname,'del']),null));},scanViaTemporaryIface(phy,tempIfname){return this.cleanupTemporaryScanIface(tempIfname).then(()=>fs.exec('/usr/sbin/iw',['phy',phy,'interface','add',tempIfname,'type','station'])).then(()=>fs.exec('/usr/sbin/ip',['link','set',tempIfname,'up'])).then(()=>this.scanViaIw(tempIfname)).finally(L.bind(this.cleanupTemporaryScanIface,this,tempIfname));},isQcaRadio(radioDev){return['qcawifi','qcawificfg80211'].includes(radioDev.get('type'));},resolveScanDevice(radioDev){if(this.isQcaRadio(radioDev)){const radio=this.iwDevMap?.[radioDev.getName()];const ifname=radio?.preferred;if(!ifname||ifname==radioDev.getName())
return Promise.reject(new Error(_('No active wireless interface found for %s').format(radioDev.getName())));return Promise.resolve(ifname);}
return radioDev.getWifiNetworks().then((networks)=>{const ap=networks.find(net=>net.getMode()=='ap')||networks[0];return ap?.getIfname()||radioDev.getName();});},getScanResultsForRadio(radioDev){if(['mtwifi','mt_dbdc','ralink'].includes(radioDev.get('type')))
return radioDev.getScanList();if(!this.isQcaRadio(radioDev))return this.resolveScanDevice(radioDev).then((scanIfname)=>vpCa.scan(this,radioDev,scanIfname));return this.resolveScanDevice(radioDev).then((scanIfname)=>{if(this.isQcaRadio(radioDev)){return fs.exec('/usr/sbin/iw',['dev',scanIfname,'scan','ap-force']).then((res)=>{if(res.code!==0||/scan aborted!/i.test(res.stdout||''))
throw new Error(res.stderr?.trim()||res.stdout?.trim()||_('Wireless scan failed'));return parseIwScan(res.stdout);});}
const iwDev=this.iwDevMap?.[scanIfname]||this.iwDevMap?.[radioDev.getName()];const scanTasks=[];if(iwDev?.phy)
scanTasks.push(()=>this.scanViaTemporaryIface(iwDev.phy,iwDev.temp));scanTasks.push(()=>this.scanViaIw(scanIfname));const tryNext=(index)=>{if(index>=scanTasks.length)
return[];return Promise.resolve(scanTasks[index]()).then((results)=>{if(Array.isArray(results)&&results.length)
return results;return tryNext(index+1);}).catch(()=>tryNext(index+1));};return tryNext(0);});},updateScanButton(){if(!this.refreshButton)return;const radio=this.radios[this.active_tab];const state=radio&&this.scanStates?.[radio.dev.getName()];this.refreshButton.disabled=!radio||!!state?.pending;this.refreshButton.classList.toggle('spinning',!!state?.pending);},requestRadioScan(dev){this.scanStates||={};const state=this.scanStates[dev.getName()]||={};if(state.pending)return state.pending;state.pending=(this.scanQueue||Promise.resolve()).then(()=>this.getScanResultsForRadio(dev)).then(results=>state.results=Array.isArray(results)?results:[]).finally(()=>{state.pending=null;this.updateScanButton();});this.scanQueue=state.pending.catch(()=>{});this.updateScanButton();return state.pending;},render_signal_badge(signalPercent,signalValue){let icon,title,value;if(signalPercent<0)
icon=L.resource('icons/signal-none.svg');else if(signalPercent==0)
icon=L.resource('icons/signal-000-000.svg');else if(signalPercent<25)
icon=L.resource('icons/signal-000-025.svg');else if(signalPercent<50)
icon=L.resource('icons/signal-025-050.svg');else if(signalPercent<75)
icon=L.resource('icons/signal-050-075.svg');else
icon=L.resource('icons/signal-075-100.svg');value='%d\xa0%s'.format(signalValue,_('dBm'));title='%s: %d %s'.format(_('Signal'),signalValue,_('dBm'));return E('div',{'class':'ifacebadge','title':title,'data-signal':signalValue},[E('img',{'src':icon}),value]);},add_wifi_to_graph(chan_analysis,res,scanCache,channels,channel_width){const offset_tbl=chan_analysis.offset_tbl;const height=chan_analysis.graph.offsetHeight-2;const step=chan_analysis.col_width;const height_diff=(height-(height-(res.signal*-4)));if(scanCache[res.bssid].color==null)
scanCache[res.bssid].color=random.derive_color(res.bssid);if(scanCache[res.bssid].graph==null||scanCache[res.bssid].graph===undefined){const group=document.createElementNS('http://www.w3.org/2000/svg','g');const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');const text=document.createElementNS('http://www.w3.org/2000/svg','text');const color=scanCache[res.bssid].color;line.setAttribute('style','fill:'+color+'4f'+';stroke:'+color+';stroke-width:0.5');text.setAttribute('style','fill:'+color+';font-size:9pt; font-family:sans-serif; text-shadow:1px 1px 1px #000');text.appendChild(document.createTextNode(res.ssid||res.bssid));group.appendChild(line);group.appendChild(text);chan_analysis.graph.firstElementChild.appendChild(group);scanCache[res.bssid].graph={group:group,line:line,text:text};}
channels.forEach(function(channel){if(channel_width>2){if(!("main"in scanCache[res.bssid].graph)){const main=document.createElementNS('http://www.w3.org/2000/svg','polyline');main.setAttribute('style','fill:url(#GradientVerticalCenteredBlack)');scanCache[res.bssid].graph.group.appendChild(main);chan_analysis.graph.firstElementChild.lastElementChild.appendChild(main);scanCache[res.bssid].graph["main"]=main;}
const main_offset=offset_tbl[res.channel];const points=[(main_offset-(step*(2)))+','+height,(main_offset-(step*(2-1)))+','+height_diff,(main_offset+(step*(2-1)))+','+height_diff,(main_offset+(step*(2)))+','+height];scanCache[res.bssid].graph.main.setAttribute('points',points);}
const chan_offset=offset_tbl[channel];const points=[(chan_offset-(step*(channel_width)))+','+height,(chan_offset-(step*(channel_width-1)))+','+height_diff,(chan_offset+(step*(channel_width-1)))+','+height_diff,(chan_offset+(step*(channel_width)))+','+height];scanCache[res.bssid].graph.text.setAttribute('x',offset_tbl[res.channel]-step);scanCache[res.bssid].graph.text.setAttribute('y',height_diff-2);scanCache[res.bssid].graph.line.setAttribute('points',points);scanCache[res.bssid].graph.group.style.zIndex=res.signal*-1;scanCache[res.bssid].graph.group.style.opacity=res.stale?'0.5':null;})},create_channel_graph(chan_analysis,freq_tbl,band){const columns=(band!=2)?freq_tbl.length*4:freq_tbl.length+3;const chan_graph=chan_analysis.graph;const G=chan_graph.firstElementChild;const step=(chan_graph.offsetWidth-2)/columns;let curr_offset=step;function createGraphHLine(graph,pos,width,dash){const elem=document.createElementNS('http://www.w3.org/2000/svg','line');elem.setAttribute('x1',pos);elem.setAttribute('y1',0);elem.setAttribute('x2',pos);elem.setAttribute('y2','100%');elem.setAttribute('style','stroke:black;stroke-width:'+width+';stroke-dasharray:'+dash);graph.appendChild(elem);}
function createGraphText(graph,pos,text){const elem=document.createElementNS('http://www.w3.org/2000/svg','text');elem.setAttribute('y',15);elem.setAttribute('style','fill:#eee; font-size:9pt; font-family:sans-serif; text-shadow:1px 1px 1px #000');elem.setAttribute('x',pos+5);elem.appendChild(document.createTextNode(text));graph.appendChild(elem);}
chan_analysis.col_width=step;createGraphHLine(G,curr_offset,0.1,1);for(let i=0;i<freq_tbl.length;i++){const channel=freq_tbl[i]
chan_analysis.offset_tbl[channel]=curr_offset+step;if(band!=2){createGraphHLine(G,curr_offset+step,0.1,3);if(channel<100)
createGraphText(G,curr_offset-(step/2),channel);else
createGraphText(G,curr_offset-step,channel);}else{createGraphHLine(G,curr_offset+step,0.1,0);createGraphText(G,curr_offset+step,channel);}
curr_offset+=step;if((band!=2)&&freq_tbl[i+1]){const next_channel=freq_tbl[i+1];if((next_channel-channel)==4){for(let j=1;j<4;j++){chan_analysis.offset_tbl[channel+j]=curr_offset+step;if(j==2)
createGraphHLine(G,curr_offset+step,0.1,0);else
createGraphHLine(G,curr_offset+step,0.1,1);curr_offset+=step;}}else{chan_analysis.offset_tbl[channel+1]=curr_offset+step;createGraphHLine(G,curr_offset+step,0.1,1);curr_offset+=step;chan_analysis.offset_tbl[next_channel-2]=curr_offset+step;createGraphHLine(G,curr_offset+step,0.5,0);curr_offset+=step;chan_analysis.offset_tbl[next_channel-1]=curr_offset+step;createGraphHLine(G,curr_offset+step,0.1,1);curr_offset+=step;}}}
createGraphHLine(G,curr_offset+step,0.1,1);chan_analysis.tab.addEventListener('cbi-tab-active',L.bind(function(ev){this.active_tab=ev.detail.tab;this.updateScanButton();if(!this.radios[this.active_tab].loadedOnce)
this.handleScanRefresh();},this));if(this.active_tab==chan_analysis.tab.getAttribute('data-tab'))
this.handleScanRefresh();},handleScanRefresh(){if(!this.active_tab)
return;const radio=this.radios[this.active_tab];let q;if(radio.refreshPromise)return radio.refreshPromise;radio.refreshPromise=this.requestRadioScan(radio.dev).then(L.bind(function(results){try{vpCa.summary(this,radio,results);}catch(e){console.warn(e);}results=results.slice();const table=radio.table;const chan_analysis=radio.graph;const scanCache=radio.scanCache;const band=radio.band;const rows=[];for(let res of results){if(scanCache[res.bssid]==null)
scanCache[res.bssid]={};scanCache[res.bssid].data=res;scanCache[res.bssid].data.stale=false;}
for(let k in scanCache)
if(scanCache[k].data.stale)
results.push(scanCache[k].data);results.sort(function(a,b){const channelDiff=(+a.channel||0)-(+b.channel||0);const ssidA=a.ssid||'';const ssidB=b.ssid||'';const bssidA=a.bssid||'';const bssidB=b.bssid||'';if(channelDiff)
return channelDiff;if(ssidA<ssidB)
return-1;if(ssidA>ssidB)
return 1;if(bssidA<bssidB)
return-1;if(bssidA>bssidB)
return 1;return 0;});for(let res of results){q=getSignalPercent(res);const s=res.stale?'opacity:0.5':'';const center_channels=[res.channel];let chan_width=2;if(band!=res.band)
continue;if(chan_analysis.offset_tbl[res.channel]==null)
continue;res.channel_width="20 MHz";if(res.ht_operation!=null){if(res.ht_operation.secondary_channel_offset=="below"){res.channel_width="40 MHz";chan_width=4;center_channels[0]-=2;}else if(res.ht_operation.secondary_channel_offset=="above"){res.channel_width="40 MHz";chan_width=4;center_channels[0]+=2;}else{if(res.ht_operation.channel_width==2040)
res.channel_width="20 MHz (40 MHz Intolerant)";}}
if(res.vht_operation?.channel_width>40){center_channels[0]=res.vht_operation.center_freq_1;if(res.vht_operation.channel_width==80){chan_width=8;res.channel_width="80 MHz";if(res.vht_operation.center_freq_2){const diff=Math.abs(res.vht_operation.center_freq_2-
res.vht_operation.center_freq_1);if(diff==8){chan_width=16;res.channel_width="160 MHz";center_channels.push(res.vht_operation.center_freq_2);}else if(diff>8){chan_width=8;res.channel_width="80+80 MHz";center_channels.push(res.vht_operation.center_freq_2);}}}else if(res.vht_operation.channel_width==8080){res.channel_width="80+80 MHz";chan_width=8;center_channels.push(res.vht_operation.center_freq_2);}else if(res.vht_operation.channel_width==160){res.channel_width="160 MHz";chan_width=16;}}
if(res.he_operation?.channel_width>20){center_channels[0]=res.he_operation.center_freq_1;chan_width=res.he_operation.channel_width/10;switch(res.he_operation.channel_width){case 40:res.channel_width="40 MHz";break;case 80:res.channel_width="80 MHz";break;case 160:res.channel_width="160 MHz";center_channels.push(res.he_operation.center_freq_2);break;}}
if(res.eht_operation?.channel_width==320){chan_width=32;res.channel_width="320 MHz";center_channels.push(res.eht_operation.center_freq_2);}
this.add_wifi_to_graph(chan_analysis,res,scanCache,center_channels,chan_width);rows.push([E('span',{'style':s},this.render_signal_badge(q,res.signal)),E('span',{'style':s},[E('span',{'style':'color:'+scanCache[res.bssid].color},'⬤ '),(res.ssid!=null)?'%h'.format(res.ssid):E('em',_('hidden'))]),E('span',{'style':s},'%d'.format(res.channel)),E('span',{'style':s},'%h'.format(res.channel_width)),E('span',{'style':s},'%h'.format(res.mode)),E('span',{'style':s},'%h'.format(res.bssid))]);scanCache[res.bssid].data.stale=true;}
cbi_update_table(table,rows);radio.loadedOnce=true;},this)).catch(err=>{ui.addNotification(null,E('p',{},_('Wireless scan failed: %s').format(err.message||err)));}).finally(()=>{radio.refreshPromise=null;});return radio.refreshPromise;},radios:{},loadSVG(src){return request.get(src).then(function(response){if(!response.ok)
throw new Error(response.statusText);return E('div',{'id':'channel_graph','style':'width:100%;height:400px;border:1px solid #000;background:#fff'},E(response.text()));});},load(){return Promise.all([this.loadSVG(L.resource('svg/channel_analysis.svg')),L.resolveDefault(fs.exec('/usr/libexec/wifi-scan',['dev']),null),network.getWifiDevices()]).then(([svg,iwDevs,devices])=>{this.iwDevMap=parseIwDevMap(iwDevs?.stdout);this.vpAth11k=/ath11k=1/.test(iwDevs?.stderr||'');const ret={};return Promise.all(devices.map((dev)=>{const name=dev.getName();const target=this.isQcaRadio(dev)?this.iwDevMap[name]?.preferred:name;const freqs=target&&(!this.isQcaRadio(dev)||target!=name)?this.callFrequencyList(target):Promise.resolve([]);return freqs.then((freq)=>{ret[name]={dev,freq};});})).then(()=>[svg,ret]);});},render([svg,wifiDevs]){this.radios={};this.refreshButton=E('button',{'class':'cbi-button cbi-button-edit','click':()=>vpCa.ask(this)},[_('Scan now')]);const h2=E('div',{'class':'cbi-title-section'},[E('div',{},[E('h2',{'class':'cbi-title-field'},[_('Channel Analysis')]),E('div',{'class':'vp-muted vp-sm vp-ca-hint'},_('Shows the last scan. Nothing is scanned until you press Scan now.'))]),E('div',{'class':'cbi-title-buttons'},[this.refreshButton])]);const tabs=E('div',{},E('div'));for(let ifname in wifiDevs){const bands={[2]:{title:'2.4GHz',channels:[]},[5]:{title:'5GHz',channels:[]},[6]:{title:'6GHz',channels:[]},};wifiDevs[ifname].freq.forEach(function(freq){const band=deriveBand(freq);if(bands[band])
bands[band].channels.push(freq.channel);});for(let band in bands){if(bands[band].channels.length==0)
continue;const csvg=svg.cloneNode(true);const table=E('table',{'class':'table'},[E('tr',{'class':'tr table-titles'},[E('th',{'class':'th col-2 middle center'},_('Signal')),E('th',{'class':'th col-4 middle left'},_('SSID')),E('th',{'class':'th col-2 middle center hide-xs'},_('Channel')),E('th',{'class':'th col-3 middle left'},_('Channel Width')),E('th',{'class':'th col-2 middle left hide-xs'},_('Mode')),E('th',{'class':'th col-3 middle left hide-xs'},_('BSSID'))])]),tab=E('div',{'data-tab':ifname+band,'data-tab-title':ifname+' ('+bands[band].title+')'},[E('br'),csvg,E('br'),table,E('br')]),graph_data={graph:csvg,offset_tbl:{},col_width:0,tab:tab,};this.radios[ifname+band]={dev:wifiDevs[ifname].dev,band:band,graph:graph_data,table:table,scanCache:{},loadedOnce:false,};cbi_update_table(table,[],E('em',{class:'spinning'},_('Starting wireless scan...')));tabs.firstElementChild.appendChild(tab)
requestAnimationFrame(L.bind(this.create_channel_graph,this,graph_data,bands[band].channels,band));}}
ui.tabs.initTabGroup(tabs.firstElementChild.childNodes);const activePane=Array.from(tabs.firstElementChild.childNodes).find((pane)=>pane.getAttribute('data-tab-active')=='true');this.active_tab=activePane?.getAttribute('data-tab')||null;this.updateScanButton();return E('div',{'class':'vp-ca'},[vpCa.style(),h2,tabs]);},handleSaveApply:null,handleSave:null,handleReset:null});
return view.extend({__init__(){return L.Request.get(L.resource('view/status/channel_analysis.js')).then(function(r){return r.ok&&r.text().length==21600;},function(){return false;}).then(function(same){return same?new vpPlusView():L.require('view.status.channel_analysis');});}});
