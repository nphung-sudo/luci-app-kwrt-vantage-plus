# luci-app-kwrt-vantage-plus

Rewritten LuCI pages for **Kwrt** (OpenWrt) with the **Vantage** theme. **Not a theme.**

## Build

```sh
./tools/build-ipk.sh          # -> dist/luci-app-kwrt-vantage-plus_<ver>_all.ipk (no SDK needed)
```

Or put the repo into an OpenWrt SDK/buildroot feed and run `make package/luci-app-kwrt-vantage-plus/compile`.
