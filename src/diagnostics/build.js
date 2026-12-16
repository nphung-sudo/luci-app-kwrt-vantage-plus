// node src/diagnostics/build.js -> htdocs/luci-static/resources/view/network/diagnostics-plus.js  (new view: view.js + diagnostics-plus.css; diagnostics.orig.js is the stock page, kept for reference)
const fs=require('fs'), path=require('path'), d=__dirname;
let t=fs.readFileSync(path.join(d,'view.js'),'utf8');
const css=fs.readFileSync(path.join(d,'diagnostics-plus.css'),'utf8').trim();
if(t.split("'@@CSS@@'").length!=2) throw new Error('CSS marker');
t=t.replace("'@@CSS@@'",()=>JSON.stringify(css));
new Function(t.replace(/'(use strict|require [^']+)';/g,''));
fs.writeFileSync(path.join(d,'../../htdocs/luci-static/resources/view/network/diagnostics-plus.js'),t); console.log('built', t.length);
