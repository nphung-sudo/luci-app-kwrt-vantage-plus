#!/bin/sh
# led-load: switch an LED rule between its normal trigger and "heartbeat" by CPU load.
# The LED rule is the first "led" section in /etc/config/system with option load_heartbeat 1
# (LuCI: LED Configuration > Edit > Faster blink under high load).
# Normal: whatever the rule says (e.g. timer 1000/2000). High load: heartbeat (blinks
# faster as load rises). Enter high at load1 >= HIGH, leave below LOW (hysteresis).
# Only writes /sys/class/leds/<led>/*; touches nothing else.

find_section() {
	for s in $(uci -q show system | sed -n "s/^system\.\([^.=]*\)=led$/\1/p"); do
		[ "$(uci -q get system.$s.load_heartbeat)" = 1 ] && { echo "$s"; return; }
	done
}
SECTION="${SECTION:-$(find_section)}"
[ -n "$SECTION" ] || exit 0
LOADAVG="${LOADAVG:-/proc/loadavg}"
INTERVAL="${INTERVAL:-15}"
CORES=$(grep -c ^processor /proc/cpuinfo)
HIGH="${HIGH:-$(awk "BEGIN{print $CORES*0.5}")}"
LOW="${LOW:-$(awk "BEGIN{print $CORES*0.25}")}"

led=$(uci -q get system.$SECTION.sysfs) || exit 0
L="/sys/class/leds/$led"
[ -d "$L" ] || exit 0

cur_trigger() { sed -n 's/.*\[\(.*\)\].*/\1/p' "$L/trigger"; }

set_normal() {
	t=$(uci -q get system.$SECTION.trigger)
	[ "$(cur_trigger)" = "$t" ] && return
	echo "$t" > "$L/trigger"
	if [ "$t" = timer ]; then
		on=$(uci -q get system.$SECTION.delayon); off=$(uci -q get system.$SECTION.delayoff)
		[ -n "$on" ] && echo "$on" > "$L/delay_on"
		[ -n "$off" ] && echo "$off" > "$L/delay_off"
	fi
}

set_high() { [ "$(cur_trigger)" = heartbeat ] || echo heartbeat > "$L/trigger"; }

state=normal
while :; do
	load=$(cut -d' ' -f1 "$LOADAVG")
	if [ "$state" = normal ]; then
		awk "BEGIN{exit !($load >= $HIGH)}" && { state=high; logger -t led-load "load $load >= $HIGH: heartbeat"; }
	else
		awk "BEGIN{exit !($load < $LOW)}" && { state=normal; logger -t led-load "load $load < $LOW: back to normal"; }
	fi
	# re-assert every round: /etc/init.d/led restart or diag.sh may have changed the LED
	if [ "$state" = high ]; then set_high; else set_normal; fi
	[ -n "$ONCE" ] && exit 0
	sleep "$INTERVAL"
done
