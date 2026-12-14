// node build.js -> htdocs/.../view/quick/{overview,wifi,internet}.js (new views; quick.css inlined at '@@CSS@@')
const fs=require('fs'), path=require('path'), d=__dirname, out=process.argv[2]||path.join(d,'../../htdocs/luci-static/resources/view/quick');
const css=fs.readFileSync(path.join(d,'quick.css'),'utf8').trim();
fs.mkdirSync(out,{recursive:true});
for (const n of ['overview','wifi','internet']) {
  const src=path.join(d,n+'.js'); if(!fs.existsSync(src)) continue;
  let t=fs.readFileSync(src,'utf8');
  if(t.split("'@@CSS@@'").length!=2) throw new Error(n+': CSS marker');
  t=t.replace("'@@CSS@@'",()=>JSON.stringify(css));
  new Function(t.replace(/'(use strict|require [^']+)';/g,''));
  fs.writeFileSync(path.join(out,n+'.js'),t); console.log('built',n,t.length);
}
