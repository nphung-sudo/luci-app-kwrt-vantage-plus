// kwrt-vantage-plus: narrow the stock Channel Analysis ACL (luci-mod-status-channel_analysis).
// Stock grants read-level exec of /usr/sbin/ip and /usr/sbin/iw with ANY arguments (e.g. `ip link set wan down`).
// This keeps exactly the command lines the stock page runs: iw dev, scans, and the tmpsta<N> scan interface.
// Idempotent; prints "changed" or "unchanged". Package upgrades restore the stock file (check-router re-applies).
import { readfile, writefile } from 'fs';
const F = '/usr/share/rpcd/acl.d/luci-mod-status.json';
let j = json(readfile(F));
let g = j?.['luci-mod-status-channel_analysis']?.read;
if (!g) { print('no group\n'); exit(1); }
let want = {
	'/usr/sbin/iw dev': [ 'exec' ],
	'/usr/sbin/iw dev * scan': [ 'exec' ],
	'/usr/sbin/iw dev * scan ap-force': [ 'exec' ],
	'/usr/sbin/iw dev * scan dump': [ 'exec' ],
	'/usr/sbin/iw phy phy[0-9] interface add tmpsta[0-9] type station': [ 'exec' ],
	'/usr/sbin/iw dev tmpsta[0-9] del': [ 'exec' ],
	'/usr/sbin/ip link set tmpsta[0-9] up': [ 'exec' ],
	'/usr/sbin/ip link set tmpsta[0-9] down': [ 'exec' ]
};
if (sprintf('%J', g.file) == sprintf('%J', want)) { print('unchanged\n'); exit(0); }
g.file = want;
writefile(F, sprintf('%.J\n', j));
print('changed\n');
