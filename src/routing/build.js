// node src/routing/build.js [outdir] -> routes-plus.js  (Network -> Routing)
//   routes.orig.js = /www/luci-static/resources/view/network/routes.js (luci-mod-network 27.285)
// The page first checks that the router's stock routes.js is still the exact file this was built from (length);
// otherwise it hands over to the stock view, so a LuCI upgrade never runs a stale copy.
// Adds: "Routes in use now" (live IPv4 routes, who created them: interface network, Internet, Tailscale table 52,
//   your static route), a note on each tab (when a static route is needed, metric/table, IPv6 off), the system's
//   live IPv4 rules (read-only) under the IPv4 Rules tab, and checks under each of your static routes (target
//   0.0.0.0/0, overlap with a local network or Tailscale, gateway outside every local network or on another
//   interface, target containing your own address); disabled routes dimmed.
const fs=require('fs'), path=require('path'), d=__dirname;
const OUTDIR=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/network');
const FORCE_STOCK=process.env.FORCE_STOCK=='1';   // test only: build the hand-over branch unconditionally
let part=fs.readFileSync(path.join(d,'rt-plus-part.js'),'utf8');
const css=fs.readFileSync(path.join(d,'rt-plus.css'),'utf8').trim();
if(part.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
part=part.replace("'@@CSS@@'",()=>JSON.stringify(css));
const orig=fs.readFileSync(path.join(d,'routes.orig.js'),'utf8');
let t=orig;
const rep=(a,b)=>{if(t.split(a).length!=2)throw new Error('match '+t.split(a).length+': '+a.slice(0,70));t=t.replace(a,()=>b);};
rep("'require tools.network as nettools';return view.extend({","'require tools.network as nettools';'require dom';\n"+part+"\nconst vpPlusView=view.extend({");
const cond=FORCE_STOCK?"Promise.resolve(false)":"L.Request.get(L.resource('view/network/routes.js')).then(function(r){return r.ok&&r.text().length=="+orig.length+";},function(){return false;})";
t=t.replace(/\s*$/,"")+"\nreturn view.extend({__init__(){return "+cond+".then(function(same){return same?new vpPlusView():L.require('view.network.routes');});}});\n";
rep("load(){return Promise.all([network.getDevices(),fs.lines('/etc/iproute2/rt_tables')]);}","load(){return Promise.all([network.getDevices(),fs.lines('/etc/iproute2/rt_tables'),vpRt.load()]);}");
rep("return m.render();}});","return m.render().then(function(n){return vpRt.attach(n);});}});");
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(OUTDIR,'routes-plus.js'),t); console.log('built routes-plus.js',t.length);
