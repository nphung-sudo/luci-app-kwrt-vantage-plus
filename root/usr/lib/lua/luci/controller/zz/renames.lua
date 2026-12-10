-- Menu changes for entries defined by Lua controllers (a menu.d JSON override would be overridden by them).
-- Installed by the router-customizations runbook (item 16). Delete this file to restore the originals.
module("luci.controller.zz.renames", package.seeall)

function index()
	-- luci-app-advancedplus: it is only a raw text editor for config files
	if nixio.fs.access("/etc/config/advancedplus") then
		node("admin", "system", "advancedplus").title = "Manual Config"
		local e = node("admin", "system", "advancedplus", "advancededit")
		e.title = "Edit files"
		if nixio.fs.access("/www/luci-static/resources/view/system/manual-config.js") then
			e.action = view("system/manual-config")
			e.leaf = nil
			e.acl_depends = { "luci-app-manualconfig" }
			-- the original page, reachable by URL only (no title = not in the menu)
			local c = node("admin", "system", "advancedplus", "classic")
			c.action = cbi("advancedplus/advancededit")
			c.leaf = true
			c.acl_depends = { "luci-app-advancedplus" }
		end
	end

	-- luci-app-diskman: read-only "Storage" overview as landing page; Disk Man stays at .../diskman/disks
	if nixio.fs.access("/usr/lib/lua/luci/controller/diskman.lua") and nixio.fs.access("/www/luci-static/resources/view/system/storage.js") then
		local d = node("admin", "system", "diskman")
		d.title = "Storage"
		d.action = view("system/storage")
		d.acl_depends = { "luci-app-storageinfo" }
	end
end
