// node build.js  ->  ../../htdocs/luci-static/resources/view/system/files-plus.js
// Input: browser.orig.js = /www/luci-static/resources/view/footstrap-files/browser.js (luci-app-footstrap-files).
// Exact-match patches; fails loudly if the upstream file changed.
const fs = require('fs'), path = require('path'), d = __dirname;
let t = fs.readFileSync(path.join(d, 'browser.orig.js'), 'utf8');
const rep = (a, b) => { const n = t.split(a).length - 1; if (n != 1) throw new Error(n + 'x: ' + a); t = t.replace(a, () => b); };
rep("E('link',{rel:'stylesheet',href:L.resource('view/footstrap-files/files.css')}),",
    "E('link',{rel:'stylesheet',href:L.resource('view/footstrap-files/files.css')}),E('link',{rel:'stylesheet',href:L.resource('view/system/files-plus.css')}),");
rep("const ICON_LIST=39;", "const ICON_LIST=22;");
rep("dir?_('Directory'):(entry.type||_('File'))",
    "(fmtMode(entry).charAt(0)=='l'?_('Link'):dir?_('Directory'):(entry.type=='file'?_('File'):(entry.type||_('File'))))");
t = "/* files-plus: luci-app-footstrap-files browser.js + Vantage fixes (files-plus.css), smaller icons, symlinks shown as Link. Classic: admin/system/footstrap-files/classic */\n" + t;
new Function(t.replace(/'(use strict|require [^']+)';/g, ''));
const out = path.join(d, '../../htdocs/luci-static/resources/view/system/files-plus.js');
fs.writeFileSync(out, t); fs.copyFileSync(path.join(d, 'files-plus.css'), path.join(d, '../../htdocs/luci-static/resources/view/system/files-plus.css'));
console.log('built', out);
