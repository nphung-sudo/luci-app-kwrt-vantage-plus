# luci-app-kwrt-vantage-plus

Rewritten LuCI pages for **Kwrt** (OpenWrt) with the **Vantage** theme: clearer Status and System pages, safer config editors, scheduled reboot + 5GHz watchdog. **Not a theme.**

Các trang LuCI viết lại cho Kwrt, dùng với theme Vantage. Đây không phải theme. Mỗi trang gốc vẫn còn và mở được qua đường dẫn `.../classic`.

Đã dùng thực tế trên JDCloud RE-SS-01 (IPQ6018), Kwrt 25.12, LuCI 27.285, opkg, luci-theme-vantage 1.0.4.

## Các trang

| Menu | Thay đổi | Cần plugin |
|---|---|---|
| Status → Firewall | Chain gập/mở, lọc theo bảng, tìm kiếm, cột Hits | — |
| Status → Processes | Thẻ CPU/RAM, bảng tiến trình dễ đọc | — |
| Status → Routing | Thẻ Internet IPv4/IPv6, mạng nội bộ; tab Routes / Devices | — |
| Status → WiFi Clients | Thẻ tóm tắt, lọc theo trạng thái, tín hiệu | luci-app-wifihistory |
| Status → System Log / Kernel Log | Tách cột giờ/mức/nguồn, nhóm theo ngày, lọc | — |
| System → Administration → Overview | Tổng quan SSH và web UI, gợi ý bảo mật | — |
| System → Administration → SSH Access / SSH Keys / Repo Public Keys | Thẻ trạng thái, bảng khoá | — |
| System → System → Settings / Firmware | Thẻ thiết bị; Firmware gom sao lưu, cài firmware, file giữ lại, reset | — |
| System → Manual Config | Sửa file cấu hình: kiểm tra cú pháp, xem khác biệt, tự khôi phục sau 90 giây nếu không xác nhận | luci-app-advancedplus |
| System → CPU Setting | Xung nhịp, nhiệt độ, thời gian chạy ở mỗi mức | luci-app-cpufreq |
| System → Storage | Tổng quan ổ đĩa chỉ đọc, độ mòn eMMC (thay Disk Man) | luci-app-diskman |
| System → File Manager | Sửa giao diện tối cho trình quản lý file | luci-app-footstrap-files |
| System → Kernel Parameters | Khối "In effect": tham số đang có hiệu lực, chỗ trùng hoặc lệch | luci-app-sysctl |
| System → LED Configuration | Thẻ từng đèn thật và trạng thái hiện tại, cảnh báo rule trỏ tới LED/thiết bị không tồn tại. Ô "Faster blink under high load": dịch vụ `led-load` chuyển đèn sang heartbeat khi load1 ≥ ½ số nhân, về lại trigger gốc khi < ¼ | — |
| System → Mount Points | Khung "In use now": mount nào là gì, dung lượng, swap đang chạy và ai bật nó; báo mục mount trỏ tới ổ không cắm; hỏi lại trước Generate Config và Unmount | — |
| System → Partition Expansion | Bảng ổ đĩa và khung xem trước “Execute sẽ làm gì” (phân vùng nào bị format, fstab bị ghi đè); phải gõ tên phân vùng trước khi format phân vùng đang có dữ liệu | luci-app-partexp |
| System → Scheduled Tasks | Bảng tác vụ: lịch bằng chữ dễ đọc, lần chạy tới, bật/tắt từng dòng, form thêm/sửa (mỗi vài phút, hằng ngày, theo thứ…); báo dòng do System Control quản lý và dòng sai cú pháp; tab "Edit as text" giữ trình sửa gốc | — |
| Home (Dashboard của Vantage) | Home hiện thẳng Dashboard (sidebar tô đúng Home, bỏ mục Dashboard trùng trong Status); "Clients" đổi thành "Wi-Fi clients" kèm tổng số thiết bị online; chỉ báo RAM khi RAM ≥90% **và** swap đã dùng ≥25%; ngưỡng sóng yếu −80 dBm; thẻ radio đặt tên theo SSID; ẩn dòng Noise khi driver không báo; ẩn tile Wireless networks trùng (bật lại bằng Layout); Top talkers dưới Wi-Fi clients cho 2 cột cân. Vá file của luci-app-vantage 1.0.3-r9 (so sha256), gỡ gói thì trả bản gốc | luci-app-vantage, luci-app-wizard |
| Sidebar menu System | Tiêu đề nhóm trong menu System: General, Storage, Services & schedule, Hardware, Maintenance, Advanced (cả sidebar ghim lẫn menu bật ra). Vá `menu-vantage.js` của theme, chỉ khi theme đúng bản 1.0.4-r17 (so sha256), gỡ gói thì trả bản gốc | luci-theme-vantage |
| Network → Diagnostics | Nút **Internet check** chạy lần lượt: WAN lên chưa, ping gateway nhà mạng, ping 1.1.1.1, phân giải tên qua port 53 (AdGuard) và dnsmasq, ping google.com, rồi kết luận lỗi ở đâu. Một ô đích chung cho Ping / Traceroute / Nslookup, nút chọn nhanh (gateway, 1.1.1.1, 8.8.8.8, google.com), gợi ý tên máy trong LAN, chọn số gói và IPv4/IPv6. Kết quả dễ đọc: mất gói + độ trễ + biểu đồ, bảng chặng traceroute, danh sách IP trả về; output thô thu gọn kèm Copy; 10 lần chạy gần nhất trong phiên. Trang cũ: `admin/network/diagnostics/classic` | — |
| Network → DHCP | Tab Overview: mỗi mạng (LAN, IoT) một khung gồm interface, cài đặt DHCP (dải động, lease time, gateway/DNS gửi cho máy, IPv6), mức dùng dải động, máy online chia theo loại, Wi-Fi nối vào mạng, vùng firewall, nút xem vấn đề. Tab dnsmasq/odhcpd: khung tóm tắt (trạng thái, cấp IPv4 cho mạng nào, port DNS, upstream, IPv6 từng mạng) kèm cảnh báo; phần ít dùng (Relay, Tags, PXE, thêm instance, đường dẫn file odhcpd) sau nút Show advanced; xác nhận trước khi chuyển DHCPv4 sang odhcpd. Tab Static Leases: tìm kiếm, lọc theo mạng và tag, nút Problems; cột Status (online theo bảng ARP) báo máy nhận IP khác IP cố định, trùng IP/MAC, IP ngoài mọi mạng; cột DUID, IPv6 token, Match tag chỉ còn trong hộp Edit; Active Leases: danh sách máy chưa có IP cố định với nút **Make static**, rồi bảng lease DHCPv4/DHCPv6. Lưu vẫn qua form gốc. Trang cũ: `admin/network/dhcp/classic` | — |
| System → Startup | Dịch vụ chia nhóm (Internet & mạng, giao diện web & truy cập từ xa, lõi hệ thống, phần cứng, add-on), mỗi dịch vụ có mô tả, trạng thái Running/Stopped/Runs once, công tắc chạy lúc boot, nút theo trạng thái; hỏi lại trước khi Stop/Restart/tắt dịch vụ có thể làm mất truy cập (network, firewall, wpad, nginx, dropbear…); tìm kiếm + lọc; tab rc.local báo thiếu `exit 0`, dòng sau `exit 0`, lệnh chạy lâu không có `&` | — |
| System → System upgrade | Hiện đúng bản firmware đang chạy (`DISTRIB_REVISION`, không phải `/etc/openwrt_version` cũ), mọi bản trên máy chủ Kwrt (mới hơn / cũ hơn, dung lượng); tải nền có thanh tiến độ, kiểm tra ảnh bằng `sysupgrade -T` + SHA-256; chỉ flash sau hộp xác nhận (từ bản nào sang bản nào, giữ/xoá cấu hình, hạ cấp); TLS được kiểm tra (trang gốc dùng `curl -k`); ghi chú máy chủ hiện dạng chữ thường | luci-app-gpsysupgrade |
| Quick Setup (tab mới ở cấp trên cùng) → Overview | Xem nhanh: Internet (đã kết nối chưa, qua interface nào, tốc độ ↓/↑ trực tiếp, IP, DNS), số thiết bị (online, trên Wi-Fi, số địa chỉ đã cấp theo từng mạng), các mạng Wi-Fi (kênh, số máy), router (CPU, nhiệt độ, RAM, uptime); mỗi khung có link sang trang cài đặt tương ứng | — |
| Quick Setup → Setup Wizard (chuyển từ System; địa chỉ cũ `admin/system/wizard` vẫn mở được) | Khung "Current setup" (Internet đi qua interface nào, LAN, IPv6, các mạng Wi-Fi); ẩn phần WAN/PPPoE/gateway/IPv6 khi Internet không đi qua interface `wan` (tránh tạo kết nối thứ hai); Save & Apply liệt kê mọi thay đổi kèm cảnh báo (đổi IP LAN không rollback, tắt DHCP, đổi tên/mật khẩu Wi-Fi, bật radio đang tắt) | luci-app-wizard |
| Quick Setup → Wi-Fi | Từng mạng Wi-Fi riêng: bật/tắt, tên, mật khẩu (nút hiện/ẩn), kiểu bảo mật, ẩn tên; cảnh báo mạng mở, WPA3-only, đổi mật khẩu; mã QR để điện thoại quét vào mạng; áp dụng có rollback | — |
| Quick Setup → Internet | Trạng thái interface đang mang Internet thật (không chỉ `wan`), thời gian kết nối, IP, gateway, DNS; nút Reconnect có hỏi lại; sửa tài khoản PPPoE của đúng interface đó | — |
| System → System Control → Reboot | Reboot / Force reboot / Power off, trạng thái, lịch sử | luci-app-syscontrol |
| System → System Control → Reboot Schedule | Reboot theo lịch + 5GHz watchdog (ath11k) | luci-app-syscontrol |
| Mọi menu con | Sắp xếp A→Z (`luci-menu-sort`) | — |

Thiếu plugin nào thì menu tương ứng tự ẩn, không gây lỗi.

## Cài đặt

```sh
# trên PC (bash, tar, gzip)
./tools/build-ipk.sh                       # -> dist/luci-app-kwrt-vantage-plus_<ver>_all.ipk
scp -O dist/*.ipk root@10.0.0.1:/tmp/
# trên router
opkg install /tmp/luci-app-kwrt-vantage-plus_*_all.ipk
```

Hoặc đặt repo vào feed của OpenWrt SDK/buildroot rồi `make package/luci-app-kwrt-vantage-plus/compile`.

Sau khi cài:
- Nhấn Ctrl+F5 trong trình duyệt.
- **Reboot Schedule** và **5GHz Watchdog** được cài ở trạng thái **tắt**. Bật trong System → System Control → Reboot Schedule.
- Cài thêm plugin có menu mới thì chạy lại `luci-menu-sort` để sắp lại menu.

Gỡ: `opkg remove luci-app-kwrt-vantage-plus`. Lệnh này xoá cron của autoreboot và menu đã sắp.

## Cấu trúc

```
htdocs/   -> /www  (view JS/CSS)
root/     -> /     (menu.d, rpcd ACL, script, init, config mặc định)
src/      công cụ dựng lại các trang là bản vá của view gốc (xem src/README.md)
tools/    build-ipk.sh
```

## Lưu ý

- Màu sắc dùng biến CSS của Vantage, có giá trị dự phòng. Theme khác vẫn chạy được nhưng màu có thể lệch.
- Settings/Firmware, File Manager, Kernel Parameters và SSH Keys là **bản vá trên view gốc**. Khi plugin hoặc LuCI nâng cấp lớn, dựng lại bằng các script trong `src/`.
- Manual Config ghi trực tiếp vào file cấu hình. Luôn có bản sao lưu trong `/root/manual-config-backup` (giữ 5 bản).

Xem [NOTICE](NOTICE) về nguồn gốc mã.
