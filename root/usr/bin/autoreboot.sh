#!/bin/sh
# Scheduled router reboot + 5GHz radio watchdog
# (LuCI: System > System control > Reboot Schedule)
# Config: /etc/config/autoreboot   Log: /etc/autoreboot.log (persistent, last 100 lines)

. /lib/functions.sh

CRON=/etc/crontabs/root
LOG=/etc/autoreboot.log
TAG='# autoreboot'
WDTAG='# autoreboot-wd'
WDSTATE=/tmp/autoreboot.wd        # "last_tx count" — cleared on reboot
WDHOLD=/tmp/autoreboot.wd_hold    # if present: watchdog paused until next reboot
WDHIST=/etc/autoreboot.wd_reboots # epochs of watchdog reboots (persistent)
WDSTA=/tmp/autoreboot.wd_sta      # last station list seen while the radio was transmitting (RAM)
WDCAP=/root/wd-capture            # diagnostics saved just before a watchdog reboot (persistent)
WDCAP_KEEP=10

log_msg() {
	echo "$(date '+%Y-%m-%d %H:%M:%S'): $1" >> "$LOG"
	tail -n 100 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
	logger -t autoreboot -- "$1"
}

load_cfg() {
	config_load autoreboot
	config_get enabled schedule enabled 0
	config_get time schedule time '04:00'
	config_get days schedule days ''
	config_get min_uptime schedule min_uptime 60
	config_get wd_enabled watchdog enabled 0
	config_get wd_iface watchdog iface 'phy0-ap0'
	config_get wd_minutes watchdog minutes 15
	config_get wd_max_per_day watchdog max_per_day 3
}

uptime_s() { cut -d. -f1 /proc/uptime; }

cron_line() {
	local hour=${time%%:*} minute=${time##*:} dow=''
	hour=${hour#0}; minute=${minute#0}
	[ -z "$hour" ] && hour=0; [ -z "$minute" ] && minute=0
	for d in $days; do
		case "$d" in
			sun) n=0 ;; mon) n=1 ;; tue) n=2 ;; wed) n=3 ;;
			thu) n=4 ;; fri) n=5 ;; sat) n=6 ;; *) continue ;;
		esac
		dow="${dow:+$dow,}$n"
	done
	[ -z "$dow" ] && dow='*'
	echo "$minute $hour * * $dow /usr/bin/autoreboot.sh run $TAG"
}

update() {
	touch "$CRON"
	sed -i -e "/$TAG\$/d" -e "/$WDTAG\$/d" "$CRON"
	load_cfg
	[ "$enabled" = "1" ] && cron_line >> "$CRON"
	[ "$wd_enabled" = "1" ] && echo "*/5 * * * * /usr/bin/autoreboot.sh watchdog $WDTAG" >> "$CRON"
	/etc/init.d/cron restart >/dev/null 2>&1
}

do_reboot() {
	log_msg "$1"
	sync
	sleep 2
	reboot
}

run() {
	load_cfg
	[ "$enabled" = "1" ] || exit 0
	local up=$(uptime_s)
	if [ "$up" -lt $((min_uptime * 60)) ]; then
		log_msg "Skipped: uptime ${up}s < ${min_uptime} min (protects against reboot loops when the clock is off after boot)"
		exit 0
	fi
	do_reboot "Scheduled reboot (uptime $((up / 86400))d $((up % 86400 / 3600))h)"
}

# channel transmit time (ms) of the in-use channel; empty if iface missing
tx_time() {
	iw dev "$1" survey dump 2>/dev/null | awk '
		/^Survey data/ { inuse = 0 }
		/\[in use\]/   { inuse = 1 }
		inuse && /channel transmit time/ { print $4; exit }'
}

# Save the state of the stuck radio before rebooting: who was connected, firmware
# counters and the RAM-only logs, which the reboot would otherwise lose.
capture() {
	local iface=$1 f
	mkdir -p "$WDCAP" || return
	f="$WDCAP/$(date '+%Y%m%d-%H%M%S').txt"
	{
		echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z')  uptime $(uptime_s)s  iface $iface"
		echo; echo "=== last station list while transmitting (taken $(date -r "$WDSTA" '+%H:%M:%S' 2>/dev/null))"
		cat "$WDSTA" 2>/dev/null
		echo; echo "=== station dump now"; iw dev "$iface" station dump 2>&1
		echo; echo "=== dhcp leases"; cat /tmp/dhcp.leases 2>&1
		echo; echo "=== iw info"; iw dev "$iface" info 2>&1
		echo; echo "=== survey"; iw dev "$iface" survey dump 2>&1
		for s in /sys/kernel/debug/ath11k/*/mac0/fw_stats/*; do
			echo; echo "=== $s"; cat "$s" 2>&1
		done
		echo; echo "=== thermal"; for z in /sys/class/thermal/thermal_zone*; do echo "$(cat $z/type 2>/dev/null) $(cat $z/temp 2>/dev/null)"; done
		echo; echo "=== free"; free
		echo; echo "=== dmesg (last 300)"; dmesg | tail -n 300
		echo; echo "=== logread (last 1500)"; logread | tail -n 1500
	} > "$f" 2>&1
	ls -1t "$WDCAP"/*.txt 2>/dev/null | tail -n +$((WDCAP_KEEP + 1)) | xargs -r rm -f
	sync
}

watchdog() {
	load_cfg
	[ "$wd_enabled" = "1" ] || exit 0
	[ -e "$WDHOLD" ] && exit 0
	local up=$(uptime_s)
	[ "$up" -lt $((min_uptime * 60)) ] && exit 0

	local tx=$(tx_time "$wd_iface")
	if [ -z "$tx" ]; then rm -f "$WDSTATE"; exit 0; fi   # iface down / radio disabled: not our business

	local last='' count=0
	[ -f "$WDSTATE" ] && read last count < "$WDSTATE"
	if [ "$tx" = "$last" ]; then count=$((count + 1)); else count=0; fi
	echo "$tx $count" > "$WDSTATE"
	[ "$count" -eq 0 ] && iw dev "$wd_iface" station dump > "$WDSTA" 2>/dev/null

	local need=$(( (wd_minutes + 4) / 5 ))
	[ "$need" -lt 2 ] && need=2
	[ "$count" -lt "$need" ] && exit 0

	# loop protection: at most wd_max_per_day watchdog reboots in 24h
	local now=$(date +%s) recent=0
	if [ -f "$WDHIST" ]; then
		for t in $(cat "$WDHIST"); do [ $((now - t)) -lt 86400 ] && recent=$((recent + 1)); done
	fi
	if [ "$recent" -ge "$wd_max_per_day" ]; then
		if [ "$count" -eq "$need" ]; then
			log_msg "Watchdog: $wd_iface stuck but already rebooted $recent times in 24h — not rebooting again"
			capture "$wd_iface"
		fi
		exit 0
	fi
	echo "$now" >> "$WDHIST"
	tail -n 20 "$WDHIST" > "$WDHIST.tmp" && mv "$WDHIST.tmp" "$WDHIST"

	local perr=$(dmesg | grep -c 'invalid pdev_id')
	capture "$wd_iface"
	do_reboot "Watchdog reboot: $wd_iface transmitted nothing for ~$((count * 5)) min (tx time stuck at ${tx} ms, ath11k pdev_id errors: $perr, uptime $((up / 86400))d $((up % 86400 / 3600))h)"
}

status() {
	load_cfg
	local line=$(grep "$TAG\$" "$CRON" 2>/dev/null)
	echo "enabled=$enabled"
	echo "cron=${line% $TAG}"
	echo "uptime=$(uptime_s)"
	echo "now=$(date '+%Y-%m-%d %H:%M:%S %Z')"
	echo "wd_enabled=$wd_enabled"
	echo "wd_cron=$(grep -c "$WDTAG\$" "$CRON" 2>/dev/null)"
	echo "wd_hold=$([ -e "$WDHOLD" ] && echo 1 || echo 0)"
	echo "wd_state=$(cat "$WDSTATE" 2>/dev/null)"
	echo "wd_iface=$wd_iface"
	echo "wd_tx=$(tx_time "$wd_iface")"
}

case "$1" in
	update) update ;;
	run) run ;;
	watchdog) watchdog ;;
	hold) touch "$WDHOLD"; log_msg "Watchdog paused until next reboot" ;;
	resume) rm -f "$WDHOLD" "$WDSTATE"; log_msg "Watchdog resumed" ;;
	status) status ;;
	force-reboot)
		# Called by LuCI "Force Reboot": flush disks, then reboot immediately without
		# stopping services (bypasses procd/init). Detached so the RPC call can return.
		log_msg "Force reboot requested from LuCI (uptime $(( $(uptime_s) / 3600 ))h)"
		sync
		( sleep 2; sync; reboot -f ) </dev/null >/dev/null 2>&1 &
		;;
	*) echo "Usage: $0 {update|run|watchdog|hold|resume|status|force-reboot}"; exit 1 ;;
esac
