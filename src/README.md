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
| Setup Wizard | `node src/wizard/build.js` | `src/wizard/initsetup.orig.js` = `/www/luci-static/resources/view/wizard/initsetup.js` (luci-app-wizard) |
| Quick Setup (Overview, Wi-Fi, Internet) | `node src/quick/build.js` | không vá: view viết mới (`src/quick/*.js` + `quick.css`) |
| Settings | `node src/system/build.js system.orig.js htdocs/luci-static/resources/view/system/system-plus.js` | `system.orig.js` = `/www/luci-static/resources/view/system/system.js` (tên file phải chứa `system.orig`) |
| Firmware | `node src/system/build.js flash.orig.js htdocs/luci-static/resources/view/system/flash-plus.js` | `flash.orig.js` = `/www/luci-static/resources/view/system/flash.js`; giao diện mới ở `src/system/flash-render.js` |
| SSH Keys / Repo Public Keys | ghép tay | phần giải mã khoá của `sshkeys.js` / `repokeys.js` gốc + `src/ssh/*-tail.js` |

Kết quả ghi vào `htdocs/luci-static/resources/view/system/`. Chạy `tools/build-ipk.sh` sau đó.
