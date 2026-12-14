# SPDX-License-Identifier: Apache-2.0
#
# Build inside an OpenWrt/Kwrt buildroot or SDK feed:
#   ./scripts/feeds ... ; make package/luci-app-kwrt-vantage-plus/compile
# Without an SDK, build the .ipk on any machine with:  ./tools/build-ipk.sh

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-kwrt-vantage-plus
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=Rewritten LuCI pages for Kwrt with the Vantage theme
LUCI_DESCRIPTION:=Clearer Status and System pages, safer config editors, scheduled reboot and 5GHz watchdog.
LUCI_DEPENDS:=+luci-base +ucode +ucode-mod-fs
LUCI_PKGARCH:=all

define Package/$(PKG_NAME)/conffiles
/etc/config/autoreboot
endef

define Package/$(PKG_NAME)/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
/etc/init.d/autoreboot disable 2>/dev/null
/etc/init.d/led-load stop 2>/dev/null
/etc/init.d/led-load disable 2>/dev/null
sed -i '/# autoreboot/d' /etc/crontabs/root 2>/dev/null
/etc/init.d/cron restart 2>/dev/null
rm -f /usr/lib/lua/luci/controller/zz/menusort.lua
S=/usr/share/kwrt-vantage-plus
[ -f $$S/menu-vantage.stock.js ] && cp $$S/menu-vantage.stock.js /www/luci-static/resources/menu-vantage.js
[ -f $$S/overview.stock.js ] && cp $$S/overview.stock.js /www/luci-static/resources/view/vantage/overview.js
[ -f $$S/insight.stock.js ] && cp $$S/insight.stock.js /www/luci-static/resources/vantage/insight.js
[ -f $$S/layout.stock.js ] && cp $$S/layout.stock.js /www/luci-static/resources/vantage/layout.js
rm -f /tmp/luci-indexcache*
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
