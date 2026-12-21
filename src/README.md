# Dựng lại các trang là bản vá của view gốc

Các script dưới đây vá chính xác từng chuỗi trong view gốc. Nếu view gốc đã đổi, script **dừng ngay và báo lỗi** chứ không tạo ra file hỏng. Cần Node.js.

| Trang | Lệnh | Đầu vào (lấy từ router) |
|---|---|---|
| File Manager | `node src/files/build.js` | `src/files/browser.orig.js` = `/www/luci-static/resources/view/footstrap-files/browser.js` |
| Kernel Parameters | `node src/sysctl/build.js` | `src/sysctl/sysctl.orig.js` = `/www/luci-static/resources/view/sysctl.js` |
| LED Configuration | `node src/leds/build.js` | `src/leds/leds.orig.js` = `/www/luci-static/resources/view/system/leds.js` |
| Mount Points | `node src/mounts/build.js` | `src/mounts/mounts.orig.js` = `/www/luci-static/resources/view/system/mounts.js` |
| Partition Expansion | `node src/partexp/build.js` | `src/partexp/partexp.orig.js` = `/www/luci-static/resources/view/partexp.js` (luci-app-partexp 2.0.5) |
| Scheduled Tasks | `node src/crontab/build.js` | không vá: view viết mới (`src/crontab/view.js` + `crontab-plus.css`) |
| Network → Diagnostics | `node src/diagnostics/build.js` | không vá: view viết mới (`src/diagnostics/view.js` + `diagnostics-plus.css`) |
| Network → DNS | `node src/dns/build.js` | vá `src/dns/dns.orig.js` (`/www/luci-static/resources/view/network/dns.js`, luci-mod-network 27.285.42925~8247b3b) bằng `dns-plus-part.js` + `dns-plus.css` |
| Network → Firewall | `node src/firewall/build.js` | vá `src/firewall/{zones,rules,forwards}.orig.js` (`/www/luci-static/resources/view/firewall/`, luci-app-firewall 27.285.42925~8247b3b) bằng `fw-plus-part.js` + `fw-plus.css` |
| Network → Interfaces | `node src/interfaces/build.js` | vá `src/interfaces/interfaces.orig.js` (`/www/luci-static/resources/view/network/interfaces.js`, luci-mod-network 27.285) bằng `if-plus-part.js` + `if-plus.css` |
| Network → Routing | `node src/routing/build.js` | vá `src/routing/routes.orig.js` (`/www/luci-static/resources/view/network/routes.js`, luci-mod-network 27.285) bằng `rt-plus-part.js` + `rt-plus.css` |
| Network → Wireless | `node src/wireless/build.js` | vá `src/wireless/wireless.orig.js` (`/www/luci-static/resources/view/network/wireless.js`, luci-mod-network 27.285) bằng `wl-plus-part.js` + `wl-plus.css` |
| Network → Wireless → Channel Analysis | `node src/channel_analysis/build.js` | vá `src/channel_analysis/channel_analysis.orig.js` (`/www/luci-static/resources/view/status/channel_analysis.js`, luci-mod-status 27.285) bằng `ca-plus-part.js` + `ca-plus.css` |
| Network → DHCP | `node src/dhcp/build.js` | vá `src/dhcp/dhcp.orig.js` (`/www/luci-static/resources/view/network/dhcp.js`, luci-mod-network 27.285.42925~8247b3b) bằng `dhcp-plus-part.js` + `dhcp-plus.css` |
| Software | `node src/software/build.js` | vá `src/software/package-manager.orig.js` (`/www/luci-static/resources/view/package-manager.js`, luci-app-package-manager bản Kwrt) bằng `sw-plus-part.js` + `sw-plus.css` |
| Startup | `node src/startup/build.js` | không vá: view viết mới (`src/startup/view.js` + `startup-plus.css`) |
| System upgrade | `node src/sysupgrade/build.js` | không vá: view viết mới (`src/sysupgrade/view.js` + `sysupgrade-plus.css`); backend `root/usr/libexec/sysupgrade-plus` |
| Nhóm menu System (theme Vantage) | `node src/menugroups/build.js` | `src/menugroups/menu-vantage.orig.js` = `/www/luci-static/resources/menu-vantage.js` (luci-theme-vantage 1.0.4-r17); kết quả ở `root/usr/share/kwrt-vantage-plus/`, cập nhật cả `menu-vantage.orig.sha256` |
| Home / Dashboard (luci-app-vantage) | `node src/dashboard/build.js` | `src/dashboard/overview.orig.js` = `/www/luci-static/resources/view/vantage/overview.js`, `insight.orig.js` = `/www/luci-static/resources/vantage/insight.js`, `layout.orig.js` = `/www/luci-static/resources/vantage/layout.js` (luci-app-vantage 1.0.3-r9); kết quả ở `root/usr/share/kwrt-vantage-plus/`, cập nhật cả `*.orig.sha256` |
| Setup Wizard | `node src/wizard/build.js` | `src/wizard/initsetup.orig.js` = `/www/luci-static/resources/view/wizard/initsetup.js` (luci-app-wizard) |
| Quick Setup (Overview, Wi-Fi, Internet) | `node src/quick/build.js` | không vá: view viết mới (`src/quick/*.js` + `quick.css`) |
| Settings | `node src/system/build.js system.orig.js htdocs/luci-static/resources/view/system/system-plus.js` | `system.orig.js` = `/www/luci-static/resources/view/system/system.js` (tên file phải chứa `system.orig`) |
| Firmware | `node src/system/build.js flash.orig.js htdocs/luci-static/resources/view/system/flash-plus.js` | `flash.orig.js` = `/www/luci-static/resources/view/system/flash.js`; giao diện mới ở `src/system/flash-render.js` |
| SSH Keys / Repo Public Keys | ghép tay | phần giải mã khoá của `sshkeys.js` / `repokeys.js` gốc + `src/ssh/*-tail.js` |

Kết quả ghi vào `htdocs/luci-static/resources/view/system/`. Chạy `tools/build-ipk.sh` sau đó.
