// node build.js -> htdocs/.../view/system/sysupgrade-plus.js  (new view: view.js + sysupgrade-plus.css)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'view.js'),'utf8');
const css=fs.readFileSync(path.join(d,'sysupgrade-plus.css'),'utf8').trim();
if(t.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
t=t.replace("'@@CSS@@'",()=>JSON.stringify(css));
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/system/sysupgrade-plus.js'),t); console.log('built', t.length);
