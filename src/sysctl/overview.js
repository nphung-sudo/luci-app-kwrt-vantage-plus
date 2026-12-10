renderOverview:function(){
	var self=this, files=((this.statusData||{}).files||[]).map(function(f){return f.path;});
	/* /etc/init.d/sysctl: for CONF in /etc/sysctl.d/*.conf /etc/sysctl.conf -> later wins */
	var dfiles=files.filter(function(p){return p.indexOf('/etc/sysctl.d/')==0 && /\.conf$/.test(p);}).sort();
	if(files.indexOf('/etc/sysctl.conf')>=0) dfiles.push('/etc/sysctl.conf');
	var cards=E('div',{'class':'lsc-ov-cards'}), body=E('tbody',{}), filt='all', rows=[];
	var chipsBox=E('div',{'class':'lsc-chips'});
	var short=function(p){return p.replace('/etc/sysctl.d/','');};
	var paint=function(){
		while(body.firstChild) body.removeChild(body.firstChild);
		var shown=rows.filter(function(r){return filt=='all'||(filt=='conf'&&r.conflict)||(filt=='live'&&!r.match);});
		if(!shown.length) body.appendChild(E('tr',{},[E('td',{'colspan':'4','class':'lsc-muted'},[_('Nothing to show.')])]));
		shown.forEach(function(r){
			var notes=[];
			if(r.over.length) notes.push(E('div',{'class':'lsc-ov-note'},[_('overrides')+' '+r.over.map(function(o){return o.value+' ('+short(o.path)+')';}).join(', ')]));
			if(!r.match) notes.push(E('div',{'class':'lsc-ov-note warn'},[r.exists?_('live value differs – something changed it after boot, or the file was edited and not applied'):_('parameter does not exist in this kernel')]));
			body.appendChild(E('tr',{'class':(r.conflict||!r.match)?'lsc-ov-flag':''},[
				E('td',{'class':'lsc-ov-key'},[E('code',{},[r.key]),notes.length?E('div',{},notes):'']),
				E('td',{},[E('b',{},[r.value])]),
				E('td',{},[E('span',{'class':r.match?'lsc-ov-ok':'lsc-ov-bad'},[r.exists?(r.current||'–'):_('missing')])]),
				E('td',{'class':'lsc-muted'},[short(r.path)+':'+r.line])
			]));
		});
		Array.prototype.forEach.call(chipsBox.children,function(c){c.classList.toggle('lsc-chip-active',c.getAttribute('data-f')==filt);});
	};
	var chip=function(f,label){var c=E('button',{'class':'lsc-chip','data-f':f},[label]);c.addEventListener('click',function(){filt=f;paint();});return c;};
	var card=function(t,v,s,k){return E('div',{'class':'lsc-ov-card '+(k||'')},[E('small',{},[t]),E('b',{},[''+v]),E('span',{},[s])]);};
	Promise.all(dfiles.map(function(p){return L.resolveDefault(callFileView(p),{});})).then(function(res){
		var map={}, order=[];
		res.forEach(function(r,i){(r.entries||[]).forEach(function(e){
			if(e.disabled) return;
			var o={path:dfiles[i],value:e.value,line:e.line,current:e.current,exists:e.exists};
			if(!map[e.key]){map[e.key]=[];order.push(e.key);}
			map[e.key].push(o);
		});});
		rows=order.map(function(k){
			var l=map[k], w=l[l.length-1], over=l.slice(0,-1).filter(function(o){return o.value!=w.value;});
			return {key:k,value:w.value,path:w.path,line:w.line,current:w.current,exists:w.exists,
				match:w.exists&&(''+w.current).replace(/\s+/g,' ')==(''+w.value).replace(/\s+/g,' '),over:over,conflict:over.length>0};
		}).sort(function(a,b){return a.key<b.key?-1:1;});
		var nc=rows.filter(function(r){return r.conflict;}).length, nl=rows.filter(function(r){return !r.match;}).length;
		[card(_('Parameters set at boot'),rows.length,_('from %d files').format(dfiles.length)),
		 card(_('Set twice, different values'),nc,nc?_('the later file wins'):_('none'),nc?'warn':'ok'),
		 card(_('Live value differs'),nl,nl?_('see the flagged rows'):_('all applied'),nl?'warn':'ok')].forEach(function(c){cards.appendChild(c);});
		[chip('all',_('All (%d)').format(rows.length)),chip('conf',_('Set twice (%d)').format(nc)),chip('live',_('Differs from live (%d)').format(nl))].forEach(function(c){chipsBox.appendChild(c);});
		paint();
	});
	return E('div',{'class':'cbi-section'},[
		E('h3',{},_('In effect')),
		E('p',{'class':'lsc-descr'},[_('Every parameter set by a file at boot, merged in load order (%s, then %s – the later one wins), compared with the live kernel value. To change one, edit its file under "Custom parameters" below.').format('/etc/sysctl.d/*.conf','/etc/sysctl.conf')]),
		cards, chipsBox,
		E('div',{'class':'lsc-tablewrap'},[E('table',{'class':'lsc-table lsc-ov'},[E('thead',{},[E('tr',{},[E('th',{},[_('Parameter')]),E('th',{},[_('Set to')]),E('th',{},[_('Live')]),E('th',{},[_('From')])])]),body])])
	]);
},
