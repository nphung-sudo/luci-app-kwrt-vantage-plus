'use strict';'require view';'require dom';'require form';'require rpc';'require fs';'require ui';
const E = (function() {
	const fl = c => Array.isArray(c) ? c.flat(Infinity).filter(x => x != null && x !== '' && x !== false).map(x => typeof x == 'object' ? x : '' + x)
		: (c == null || c === '' || c === false) ? null : (typeof c == 'object' ? c : [ '' + c ]);
	return function(t, a, c) {
		if (Array.isArray(a) || (a != null && typeof a != 'object') || (a && a.nodeType)) return L.dom.create(t, fl(a));
		return L.dom.create(t, a, fl(c));
	};
})();
const callBoard = rpc.declare({ object: 'system', method: 'board' });
const callInfo = rpc.declare({ object: 'system', method: 'info' });
function fmtUptime(s) { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + m + 'm'; }
function fmtBytes(b) { return b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(0) + ' MB' : (b / 1024).toFixed(0) + ' KB'; }
function card(label, value, sub, cls) {
	return E('div', { 'class': 'sx-card' + (cls ? ' ' + cls : '') }, [ E('small', {}, label), E('b', {}, value), sub ? E('span', {}, sub) : '' ]);
}
const SX_CSS = `
.sx-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .7em; margin: .2em 0 1em; }
.sx-card { background: var(--s2, rgba(127,127,127,.05)); border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; padding: .6em .9em; min-width: 0; }
.sx-card small { display: block; font-size: .72em; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3, #888); font-weight: 600; }
.sx-card b { display: block; font-size: 1.05em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sx-card span { display: block; font-size: .78em; color: var(--text-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sx-card.ok b { color: var(--ok, #2da44e); } .sx-card.warn b { color: var(--warn, #d29922); }
`;
const isReadonlyView=!L.hasViewPermission();const callSystemValidateFirmwareImage=rpc.declare({object:'system',method:'validate_firmware_image',params:['path'],expect:{'':{valid:false,forcable:true}}});function getBlockDevice(name){const diskPatterns=[/^(sd[a-z]+)$/,/^(sd[a-z]+)\d+$/,/^(vd[a-z]+)$/,/^(vd[a-z]+)\d+$/,/^(xvd[a-z]+)$/,/^(xvd[a-z]+)\d+$/,/^(hd[a-z]+)$/,/^(hd[a-z]+)\d+$/,/^(mmcblk\d+)$/,/^(mmcblk\d+)p\d+$/,/^(nvme\d+n\d+)$/,/^(nvme\d+n\d+)p\d+$/];for(const pattern of diskPatterns){const match=name.match(pattern);if(match)
return match[1];}
return null;}
function findMountedDisk(procmounts){const preferredMounts=new Set(['/','/rom','/boot','/boot/efi']);const mountedDisks=new Set();procmounts.split(/\n/).forEach(function(ln){const fields=ln.trim().split(/\s+/);const source=fields[0];const target=fields[1];if(!preferredMounts.has(target)||!source||!source.startsWith('/dev/'))
return;const disk=getBlockDevice(source.substring(5));if(disk)
mountedDisks.add(disk);});return mountedDisks;}
function findStorageSize(procmtd,procpart,procmounts){let kernsize=0,rootsize=0,wholesize=0;procmtd.split(/\n/).forEach(function(ln){const match=ln.match(/^mtd\d+: ([0-9a-f]+) [0-9a-f]+ "(.+)"$/);const size=match?parseInt(match[1],16):0;switch(match?match[2]:''){case'linux':case'firmware':if(size>wholesize)
wholesize=size;break;case'kernel':case'kernel0':kernsize=size;break;case'rootfs':case'rootfs0':case'ubi':case'ubi0':rootsize=size;break;}});if(wholesize>0)
return wholesize;else if(kernsize>0&&rootsize>kernsize)
return kernsize+rootsize;const mountedDisks=findMountedDisk(procmounts);const disks={};const partitionedDisks=new Set();procpart.split(/\n/).forEach(function(ln){const match=ln.match(/^\s*\d+\s+\d+\s+(\d+)\s+(\S+)$/);if(!match)
return;const size=parseInt(match[1],10)*1024;const name=match[2];const disk=getBlockDevice(name);if(!disk||size<=2048*1024)
return;if(name==disk){disks[disk]=size;return;}
partitionedDisks.add(disk);});for(const disk of mountedDisks){if(disks[disk]>wholesize)
wholesize=disks[disk];}
if(wholesize>0)
return wholesize;for(const disk of partitionedDisks){if(disks[disk]>wholesize)
wholesize=disks[disk];}
return wholesize;}
const mapdata={actions:{},config:{}};return view.extend({load(){const tasks=[L.resolveDefault(fs.stat('/lib/upgrade/platform.sh'),{}),fs.trimmed('/proc/sys/kernel/hostname'),fs.trimmed('/proc/mtd'),fs.trimmed('/proc/partitions'),fs.trimmed('/proc/mounts')];tasks.push(L.resolveDefault(callBoard(),{}),L.resolveDefault(callInfo(),{}),L.resolveDefault(fs.read('/etc/sysupgrade.conf'),''),L.resolveDefault(fs.list('/lib/upgrade/keep.d'),[]),L.resolveDefault(fs.stat('/usr/lib/lua/luci/controller/gpsysupgrade.lua'),null));return Promise.all(tasks);},handleBackup(ev){const form=E('form',{method:'post',action:L.env.cgi_base+'/cgi-backup',enctype:'application/x-www-form-urlencoded'},E('input',{type:'hidden',name:'sessionid',value:rpc.getSessionID()}));ev.currentTarget.parentNode.appendChild(form);form.submit();form.parentNode.removeChild(form);},handleFirstboot(ev){if(!confirm(_('Do you really want to erase all settings?')))
return;ui.showModal(_('Erasing...'),[E('p',{'class':'spinning'},_('The system is erasing the configuration partition now and will reboot itself when finished.'))]);fs.exec('/sbin/firstboot',['-r','-y']);ui.awaitReconnect('10.0.0.1','kwrt.lan');},handleRestore(ev){return ui.uploadFile('/tmp/backup.tar.gz',ev.target).then(L.bind(function(btn,res){btn.firstChild.data=_('Checking archive…');return fs.exec('/bin/tar',['-tzf','/tmp/backup.tar.gz']);},this,ev.target)).then(L.bind(function(btn,res){if(res.code!=0){ui.addNotification(null,E('p',_('The uploaded backup archive is not readable')));return fs.remove('/tmp/backup.tar.gz');}
ui.showModal(_('Apply backup?'),[E('p',_('The uploaded backup archive appears to be valid and contains the files listed below. Press "Continue" to restore the backup and reboot, or "Cancel" to abort the operation.')),E('pre',{},[res.stdout]),E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.createHandlerFn(this,function(ev){return fs.remove('/tmp/backup.tar.gz').finally(ui.hideModal);})},[_('Cancel')]),' ',E('button',{'class':'btn cbi-button-action important','click':ui.createHandlerFn(this,'handleRestoreConfirm',btn)},[_('Continue')])])]);},this,ev.target)).catch(function(e){ui.addNotification(null,E('p',e.message))}).finally(L.bind(function(btn,input){btn.firstChild.data=_('Upload archive...');},this,ev.target));},handleRestoreConfirm(btn,ev){return fs.exec('/sbin/sysupgrade',['--restore-backup','/tmp/backup.tar.gz']).then(L.bind(function(btn,res){if(res.code!=0){ui.addNotification(null,[E('p',_('The restore command failed with code %d').format(res.code)),res.stderr?E('pre',{},[res.stderr]):'']);L.raise('Error','Unpack failed');}
btn.firstChild.data=_('Rebooting…');return fs.exec('/sbin/reboot');},this,ev.target)).then(L.bind(function(res){if(res.code!=0){ui.addNotification(null,E('p',_('The reboot command failed with code %d').format(res.code)));L.raise('Error','Reboot failed');}
ui.showModal(_('Rebooting…'),[E('p',{'class':'spinning'},_('The system is rebooting now. If the restored configuration changed the current LAN IP address, you might need to reconnect manually.'))]);ui.awaitReconnect(window.location.host,'10.0.0.1','kwrt.lan');},this)).catch(function(e){ui.addNotification(null,E('p',e.message))}).finally(function(){btn.firstChild.data=_('Upload archive...')});},handleBlock(hostname,ev){const mtdblock=dom.parent(ev.target,'.cbi-section').querySelector('[data-name="mtdselect"] select');const mtdnumber=mtdblock.value;const mtdname=mtdblock.selectedOptions[0].text.replace(/([^a-zA-Z0-9]+)/g,'-');const form=E('form',{'method':'post','action':L.env.cgi_base+'/cgi-download','enctype':'application/x-www-form-urlencoded'},[E('input',{'type':'hidden','name':'sessionid','value':rpc.getSessionID()}),E('input',{'type':'hidden','name':'path','value':'/dev/mtdblock%d'.format(mtdnumber)}),E('input',{'type':'hidden','name':'filename','value':'%s.mtd%d.%s.bin'.format(hostname,mtdnumber,mtdname)})]);ev.currentTarget.parentNode.appendChild(form);form.submit();form.parentNode.removeChild(form);},handleSysupgrade(storage_size,has_rootfs_data,ev){return ui.uploadFile('/tmp/firmware.bin',ev.target.firstChild).then(L.bind(function(btn,reply){btn.firstChild.data=_('Checking image…');ui.showModal(_('Checking image…'),[E('span',{'class':'spinning'},_('Verifying the uploaded image file.'))]);return callSystemValidateFirmwareImage('/tmp/firmware.bin').then(function(res){return[reply,res];});},this,ev.target)).then(L.bind(function(btn,reply){return fs.exec('/sbin/sysupgrade',['--test','/tmp/firmware.bin']).then(function(res){reply.push(res);return reply;});},this,ev.target)).then(L.bind(function(btn,res){const opts={keep:[E('input',{type:'checkbox'}),false,'-n'],force:[E('input',{type:'checkbox'}),true,'--force'],skip_orig:[E('input',{type:'checkbox'}),true,'-u'],backup_pkgs:[E('input',{type:'checkbox'}),true,'-k'],},is_valid=res[1].valid,is_forceable=res[1].forceable,allow_backup=res[1].allow_backup,is_too_big=(storage_size>0&&res[0].size>storage_size),body=[];body.push(E('p',_("The flash image was uploaded. Below is the checksum and file size listed, compare them with the original file to ensure data integrity. <br /> Click 'Continue' below to start the flash procedure.")));body.push(E('ul',{},[res[0].size?E('li',{},'%s: %1024.2mB'.format(_('Size'),res[0].size)):'',res[0].checksum?E('li',{},'%s: %s'.format(_('MD5'),res[0].checksum)):'',res[0].sha256sum?E('li',{},'%s: %s'.format(_('SHA256'),res[0].sha256sum)):'']));body.push(E('p',{},E('label',{'class':'btn'},[opts.keep[0],' ',_('Keep settings and retain the current configuration')])));if(!is_valid||is_too_big)
body.push(E('hr'));if(is_too_big)
body.push(E('p',{'class':'alert-message'},[_('It appears that you are trying to flash an image that does not fit into the flash memory, please verify the image file!')]));if(!is_valid)
body.push(E('p',{'class':'alert-message'},[res[2].stderr?res[2].stderr:'',res[2].stderr?E('br'):'',res[2].stderr?E('br'):'',_('The uploaded image file does not contain a supported format. Make sure that you choose the generic image format for your platform.')]));if(!allow_backup){body.push(E('p',{'class':'alert-message'},[_('The uploaded firmware does not allow keeping current configuration.')]));opts.keep[0].disabled=true;}else{opts.keep[0].checked=true;if(has_rootfs_data){body.push(E('p',{},E('label',{'class':'btn'},[opts.skip_orig[0],' ',_('Skip from backup files that are equal to those in /rom')])));}
body.push(E('p',{},E('label',{'class':'btn'},[opts.backup_pkgs[0],' ',_('Include in backup a list of current installed packages at /etc/backup/installed_packages.txt')])));opts.backup_pkgs[0].checked=true;};const cntbtn=E('button',{'class':'btn cbi-button-action important','click':ui.createHandlerFn(this,'handleSysupgradeConfirm',btn,opts),},[_('Continue')]);if(res[2].code!=0){body.push(E('p',{'class':'alert-message danger'},E('label',{},[_('Image check failed:'),E('br'),E('br'),res[2].stderr])));};if((!is_valid||is_too_big||res[2].code!=0)&&is_forceable){body.push(E('p',{},E('label',{'class':'btn alert-message danger'},[opts.force[0],' ',_('Force upgrade'),E('br'),E('br'),_('Select \'Force upgrade\' to flash the image even if the image format check fails. Use only if you are sure that the firmware is correct and meant for your device!')])));cntbtn.disabled=true;};body.push(E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.createHandlerFn(this,function(ev){return fs.remove('/tmp/firmware.bin').finally(ui.hideModal);})},[_('Cancel')]),' ',cntbtn]));opts.force[0].addEventListener('change',function(ev){cntbtn.disabled=!ev.target.checked;});opts.keep[0].addEventListener('change',function(ev){opts.skip_orig[0].disabled=!ev.target.checked;opts.backup_pkgs[0].disabled=!ev.target.checked;if(ev.target.checked==false){opts.skip_orig[0].checked=false
opts.backup_pkgs[0].checked=false}});ui.showModal(_('Flash image?'),body);},this,ev.target)).catch(function(e){ui.addNotification(null,E('p',e.message))}).finally(L.bind(function(btn){btn.firstChild.data=_('Flash image...');},this,ev.target));},handleSysupgradeConfirm(btn,opts,ev){btn.firstChild.data=_('Flashing…');ui.showModal(_('Flashing…'),[E('p',{'class':'spinning'},_('The system is flashing now.<br /> DO NOT POWER OFF THE DEVICE!<br /> Wait a few minutes before you try to reconnect. It might be necessary to renew the address of your computer to reach the device again, depending on your settings.'))]);const args=[];for(let key in opts)
if(opts[key][0].checked==opts[key][1])
args.push(opts[key][2]);args.push('/tmp/firmware.bin');fs.exec('/sbin/sysupgrade',args);if(opts['keep'][0].checked)
ui.awaitReconnect(window.location.host);else
ui.awaitReconnect('10.0.0.1','kwrt.lan');},handleBackupList(ev){return fs.exec('/sbin/sysupgrade',['--list-backup']).then(function(res){if(res.code!=0){ui.addNotification(null,[E('p',_('The sysupgrade command failed with code %d').format(res.code)),res.stderr?E('pre',{},[res.stderr]):'']);L.raise('Error','Sysupgrade failed');}
ui.showModal(_('Backup file list'),[E('p',_('Below is the determined list of files to backup. It consists of changed configuration files marked by opkg, essential base files and the user defined backup patterns.')),E('ul',{},(res.stdout||'').trim().split(/\n/).map(function(ln){return E('li',{},ln)})),E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.hideModal},[_('Dismiss')])])],'cbi-modal');});},handleBackupSave(m,ev){return m.save(function(){return fs.write('/etc/sysupgrade.conf',mapdata.config.editlist.trim().replace(/\r\n/g,'\n')+'\n');}).then(function(){ui.addNotification(null,E('p',_('Contents have been saved.')),'info');}).catch(function(e){ui.addNotification(null,E('p',_('Unable to save contents: %s').format(e)));});},render([ p_fstat, hostname, procmtd, procpart, procmounts, board, info, sysconf, keepd, gpsys ]) {
		/* flash-plus: same handlers as the stock view (handleBackup, handleRestore, handleSysupgrade, handleFirstboot,
		 * handleBackupList), new layout. */
		const has_sysupgrade = (p_fstat.type == 'file');
		const has_rootfs_data = (procmtd.match(/"rootfs_data"/) != null) || (procmounts.match("overlayfs:/overlay / ") != null);
		const storage_size = findStorageSize(procmtd, procpart, procmounts);
		const rel = (board && board.release) || {};
		const ro = isReadonlyView || null;
		const built = rel.builddate ? new Date(+rel.builddate * 1000).toLocaleDateString() : rel.revision;

		const btn = (label, cls, handler, ...args) =>
			E('button', { 'class': 'btn cbi-button ' + cls, 'disabled': ro, 'click': ui.createHandlerFn(this, handler, ...args) }, label);

		const patterns = (sysconf || '').split('\n').filter(l => l.trim() && l.trim()[0] != '#').length;
		const ta = E('textarea', { 'class': 'cbi-input-textarea fx-ta', 'rows': 9, 'spellcheck': 'false', 'wrap': 'off', 'disabled': ro }, [ sysconf || '' ]);
		ta.value = sysconf || '';
		const saveConf = () => fs.write('/etc/sysupgrade.conf', ta.value.trim().replace(/\r\n/g, '\n') + '\n')
			.then(() => ui.addTimeLimitedNotification(null, E('p', _('Saved /etc/sysupgrade.conf.')), 4000, 'info'))
			.catch(e => ui.addNotification(null, E('p', _('Unable to save contents: %s').format(e.message || e))));

		const mtd = [];
		procmtd.split(/\n/).forEach(ln => { const m = ln.match(/^mtd(\d+): .+ "(.+?)"$/); if (m) mtd.push([ m[1], m[2] ]); });
		let mtdSel = null;
		const dlMtd = ev => {
			const n = mtdSel.value, name = mtdSel.selectedOptions[0].text.replace(/([^a-zA-Z0-9]+)/g, '-');
			const f = E('form', { 'method': 'post', 'action': L.env.cgi_base + '/cgi-download', 'enctype': 'application/x-www-form-urlencoded' }, [
				E('input', { 'type': 'hidden', 'name': 'sessionid', 'value': rpc.getSessionID() }),
				E('input', { 'type': 'hidden', 'name': 'path', 'value': '/dev/mtdblock%d'.format(n) }),
				E('input', { 'type': 'hidden', 'name': 'filename', 'value': '%s.mtd%d.%s.bin'.format(hostname, n, name) })
			]);
			ev.currentTarget.parentNode.appendChild(f); f.submit(); f.remove();
		};

		const block = (title, descr, body, cls) => E('div', { 'class': 'fx-block' + (cls ? ' ' + cls : '') }, [
			E('div', { 'class': 'fx-text' }, [ E('h4', {}, title), E('p', {}, descr) ]),
			E('div', { 'class': 'fx-act' }, body)
		]);

		return E('div', { 'class': 'fx' }, [
			E('style', {}, SX_CSS + `
.fx-descr { color: var(--text-2, inherit); margin: .2em 0 1em; }
.fx-sec { border: 1px solid var(--line, rgba(127,127,127,.25)); border-radius: 8px; background: var(--s2, rgba(127,127,127,.05)); margin-bottom: 1em; }
.fx-sec > h3 { margin: 0; padding: .7em 1em; font-size: 1em; border-bottom: 1px solid var(--line, rgba(127,127,127,.25)); }
.fx-block { display: flex; gap: 1.2em; align-items: center; justify-content: space-between; padding: .9em 1em; flex-wrap: wrap; }
.fx-block + .fx-block { border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
.fx-text { flex: 1 1 380px; min-width: 0; }
.fx-text h4 { margin: 0 0 .2em; font-size: .95em; }
.fx-text p { margin: 0; font-size: .85em; color: var(--text-2, inherit); }
.fx-act { display: flex; gap: .5em; flex-wrap: wrap; align-items: center; }
.fx-danger { border-color: color-mix(in srgb, var(--err, #e5534b) 45%, transparent); }
.fx-danger > h3 { color: var(--err, #e5534b); }
.fx-ta { width: 100% !important; max-width: none !important; font-family: var(--v-mono, monospace) !important; font-size: 12.5px !important; line-height: 1.55 !important; }
.fx-conf { padding: .9em 1em; }
.fx-conf .fx-row { display: flex; justify-content: space-between; align-items: center; gap: 1em; margin-top: .6em; flex-wrap: wrap; }
.fx-sub { font-size: .8em; color: var(--text-3, #888); }
`),
			E('h2', {}, _('Firmware')),
			E('p', { 'class': 'fx-descr' }, _('Back up and restore the router settings, install a new firmware image, or reset everything to factory defaults.')),
			E('div', { 'class': 'sx-cards' }, [
				card(_('Running firmware'), (rel.distribution || '') + ' ' + (rel.version || ''), _('built %s · kernel %s').format(built || '?', board.kernel || '?')),
				card(_('Device'), board.model || '?', rel.target || ''),
				info.root ? card(_('Settings storage'), _('%s free').format(fmtBytes(info.root.avail * 1024)), _('of %s overlay (changed files and packages)').format(fmtBytes(info.root.total * 1024))) : '',
				card(_('Kept on upgrade'), _('%d own pattern(s)').format(patterns), _('+ /etc/config and %d package lists').format((keepd || []).length))
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Backup & restore')),
				block(_('Download a backup'), _('A .tar.gz with all changed settings: /etc/config, passwords, SSH keys and the files listed below. It contains secrets – store it safely.'), [
					btn(_('Show file list'), 'cbi-button-neutral', 'handleBackupList'),
					btn(_('Download backup'), 'cbi-button-action important', 'handleBackup')
				]),
				block(_('Restore a backup'), _('Upload a backup archive made by this page. You see its file list before anything happens; the router then restores it and reboots.'), [
					btn(_('Upload archive...'), 'cbi-button-action', 'handleRestore')
				])
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Install firmware')),
				block(_('Flash a firmware image'),
					has_sysupgrade ? _('Upload a sysupgrade image (.bin / .itb) for this device. The size and checksums are shown before flashing; "Keep settings" is on by default. Do not power off while flashing.')
					               : _('Sorry, there is no sysupgrade support present; a new firmware image must be flashed manually. Please refer to the wiki for device specific install instructions.'),
					has_sysupgrade ? [ btn(_('Flash image...'), 'cbi-button-action important', 'handleSysupgrade', storage_size, has_rootfs_data) ] : []),
				gpsys ? block(_('Online upgrade'), _('Check the Kwrt download server for a newer build and install it.'), [
					E('a', { 'class': 'btn cbi-button', 'href': L.url('admin/system/gpsysupgrade') }, _('System upgrade →'))
				]) : ''
			]),

			E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Files kept on upgrade')),
				E('div', { 'class': 'fx-conf' }, [
					E('p', { 'class': 'fx-sub', 'style': 'margin:0 0 .5em' }, _('Extra files or folders (one per line, shell patterns allowed) to keep when flashing with "Keep settings" and to include in backups. /etc/config and package files are kept automatically. Lines starting with # are ignored.')),
					ta,
					E('div', { 'class': 'fx-row' }, [
						E('span', { 'class': 'fx-sub' }, '/etc/sysupgrade.conf'),
						E('span', {}, [
							btn(_('Show resulting file list'), 'cbi-button-neutral', 'handleBackupList'), ' ',
							E('button', { 'class': 'btn cbi-button cbi-button-save', 'disabled': ro, 'click': ui.createHandlerFn(this, saveConf) }, _('Save list'))
						])
					])
				])
			]),

			mtd.length ? E('div', { 'class': 'fx-sec' }, [
				E('h3', {}, _('Raw flash dump (experts)')),
				block(_('Save mtdblock contents'), _('Download a raw copy of one flash partition, e.g. before experimenting with the bootloader.'), [
					mtdSel = E('select', { 'class': 'cbi-input-select' }, mtd.map(([ n, name ]) => E('option', { 'value': n }, name))),
					E('button', { 'class': 'btn cbi-button cbi-button-action', 'click': dlMtd }, _('Save mtdblock'))
				])
			]) : '',

			has_rootfs_data ? E('div', { 'class': 'fx-sec fx-danger' }, [
				E('h3', {}, _('Danger zone')),
				block(_('Reset to factory defaults'), _('Erases ALL settings and installed packages and reboots. The router comes back at 10.0.0.1 with the firmware\'s default configuration. Download a backup first.'), [
					btn(_('Perform reset'), 'cbi-button-negative', 'handleFirstboot')
				])
			]) : '',

			E('p', { 'class': 'fx-sub' }, E('a', { 'href': L.url('admin/system/system/flash_classic') }, _('Classic page')))
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
