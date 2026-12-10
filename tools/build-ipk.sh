#!/bin/bash
# Build luci-app-kwrt-vantage-plus_<ver>_all.ipk without the OpenWrt SDK (needs bash, tar, gzip).
# Output: dist/*.ipk   Install on the router:  opkg install /tmp/<file>.ipk
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=luci-app-kwrt-vantage-plus
VER=$(sed -n 's/^PKG_VERSION:=//p' Makefile)-$(sed -n 's/^PKG_RELEASE:=//p' Makefile)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
mkdir -p "$W/data/www" "$W/control" dist
cp -r htdocs/. "$W/data/www/"
cp -r root/. "$W/data/"
find "$W/data" -type f \( -path '*/usr/bin/*' -o -path '*/usr/libexec/*' -o -path '*/etc/init.d/*' -o -path '*/etc/uci-defaults/*' \) -exec chmod 0755 {} +
find "$W/data" -type f ! -perm -u+x -exec chmod 0644 {} +
find "$W/data" -type d -exec chmod 0755 {} +
SIZE=$(du -sb "$W/data" | cut -f1)
cat > "$W/control/control" <<CTL
Package: $NAME
Version: $VER
Depends: libc, luci-base, ucode, ucode-mod-fs
Source: https://github.com/nphung-sudo/luci-app-kwrt-vantage-plus
License: Apache-2.0
Section: luci
Architecture: all
Installed-Size: $SIZE
Description: Rewritten LuCI pages for Kwrt with the Vantage theme.
 Clearer Status and System pages, safer config editors, scheduled reboot and 5GHz watchdog.
CTL
sed -n '/^define Package\/$(PKG_NAME)\/conffiles/,/^endef/p' Makefile | sed '1d;$d' > "$W/control/conffiles"
[ -s "$W/control/conffiles" ] || rm -f "$W/control/conffiles"
cat > "$W/control/postinst" <<'PI'
#!/bin/sh
[ -n "${IPKG_INSTROOT}" ] && exit 0
f=/etc/uci-defaults/90_luci-kwrt-vantage-plus
[ -f "$f" ] && ( . "$f" ) && rm -f "$f"
exit 0
PI
sed -n '/^define Package\/$(PKG_NAME)\/prerm/,/^endef/p' Makefile | sed '1d;$d' | sed 's/\$\${IPKG_INSTROOT}/${IPKG_INSTROOT}/' > "$W/control/prerm"
chmod 0755 "$W/control/postinst" "$W/control/prerm"
echo 2.0 > "$W/debian-binary"
T="--owner=0 --group=0 --numeric-owner --sort=name --mtime=@0"
( cd "$W/data" && tar $T -czf ../data.tar.gz . )
( cd "$W/control" && tar $T -czf ../control.tar.gz . )
OUT="dist/${NAME}_${VER}_all.ipk"
( cd "$W" && tar $T -czf - ./debian-binary ./data.tar.gz ./control.tar.gz ) > "$OUT"
echo "built $OUT ($(du -h "$OUT" | cut -f1))"
