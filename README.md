# ha-kiosk-lxc

Turn a Proxmox VE laptop or tablet (touchscreen optional) into a Home Assistant wall dashboard.
The host keeps the GPU and input devices; a privileged Debian 13 LXC runs Xorg + Chromium in
kiosk mode on a spare host VT (tty7 by default), with touch passed through.

Built against Proxmox VE 9.x. **Hardware status: not yet tested on real devices.**

## Install (on the Proxmox host, as root)

```bash
curl -L https://github.com/Mcp20091/ha-kiosk-lxc/archive/refs/heads/main.tar.gz | tar xz
cd ha-kiosk-lxc-main
nano ha-kiosk.conf      # set URLs, dashboard path, hostname, rotation, scale
./host-setup.sh
```

`host-setup.sh` checks the GPU, touchscreen and VT, asks for container ID / storage / bridge / IP,
prints the full plan (the `pct create` command and the LXC config lines), and changes nothing
until you answer `y`. It then creates the container and runs `container-setup.sh` inside it.

## Configuration (`ha-kiosk.conf`)

| Setting | Meaning |
|---|---|
| `HA_LOCAL_URL` / `HA_REMOTE_URL` | Base URLs. Local is used when Home Assistant answers there, otherwise remote. |
| `HA_DASHBOARD_PATH` | Path only, e.g. `dashboard-wall/0` |
| `KIOSK_VT` | Host VT for the kiosk (default 7) |
| `KIOSK_HOSTNAME` | Container hostname |
| `KIOSK_ROTATION` | `auto` (accelerometer, default), `normal`, `left`, `right`, `inverted`; touch follows |
| `KIOSK_SCALE` | UI zoom for high-DPI panels, e.g. `1.5` |
| `KIOSK_REFRESH` | Minutes between automatic refreshes back to the top of the dashboard; `0` or empty = off. Waits until the screen is untouched for a minute and Home Assistant answers |
| `KIOSK_OUTPUT` | Display output; empty = built-in panel |

To change settings later: edit `/etc/ha-kiosk.conf` inside the container, then `systemctl restart ha-kiosk`.

## Web settings page

Open `http://<kiosk IP>:8099` from any phone or PC on your network. The password is printed at the
end of setup; set a new one with `ha-kiosk-web --set-password [password]` inside the container.

- A picture of the kiosk screen: tap it to tap the kiosk, and type into the kiosk from your phone
  (handy for the first Home Assistant login)
- Screen on/off (touching the screen also wakes it) and brightness, where the panel has a backlight
- Reload the page, restart the kiosk, and how often it refreshes back to the dashboard on its own
- Local and remote address, dashboard path, zoom and rotation. Saving restarts the kiosk when needed.

It's plain HTTP with a password, meant for your home network only: don't forward port 8099 to the internet.

**On the kiosk itself:** hold three fingers on the touchscreen for about a second and the same page
opens on the kiosk screen, with no password (only the kiosk can reach it that way). It works even
when the dashboard is black or still waiting for Home Assistant. **Back to dashboard** closes it, and
so do Reload and Restart; it also closes after 3 minutes untouched. The service is
`ha-kiosk-gesture` (`journalctl -u ha-kiosk-gesture`). A hold rather than a tap, so the fingers
don't tap what's under them; a card under a finger may still open its more-info box.

**Pull to refresh:** at the top of the dashboard, drag down with one finger and let go to reload
the page, like on a phone.

**On-screen keyboard:** selecting a text box on the kiosk screen (Home Assistant's login, search and
dialogs, or the settings page) shows a keyboard at the bottom; **Done** hides it. It's a small
Chromium extension, installed to `/usr/share/chromium/extensions/ha-kiosk-keyboard`, which Debian's
Chromium loads on start.

## Rotation

`auto` reads the screen's accelerometer straight from the kernel (`/sys/bus/iio`), applies the
device's axis correction from udev's sensor database, and uses the same 35° tilt rule as
iio-sensor-proxy (what GNOME/KDE use). Lying flat keeps the current orientation; a turn must
hold for ~2 s before the screen rotates. No accelerometer = stays `normal`, manual still works.

From the Proxmox host (replace `<id>` with the container ID):

```bash
pct exec <id> -- ha-kiosk-rotate status     # mode, on-screen orientation, live sensor reading
pct exec <id> -- ha-kiosk-rotate lock       # freeze at current orientation
pct exec <id> -- ha-kiosk-rotate unlock     # back to auto
pct exec <id> -- ha-kiosk-rotate left       # manual: normal | left | right | inverted
pct exec <id> -- ha-kiosk-rotate reset      # back to KIOSK_ROTATION from the config
```

The chosen mode is saved in `/var/lib/ha-kiosk/rotation` and survives reboots.
If auto-rotate turns the wrong way, run `status` while holding the device upright and open an issue
with the output (the axis-correction data for that model is wrong or missing).

## What gets added to `/etc/pve/lxc/<id>.conf`

```
lxc.cgroup2.devices.allow: c 226:* rwm      # GPU (/dev/dri)
lxc.cgroup2.devices.allow: c 13:* rwm       # input (/dev/input)
lxc.cgroup2.devices.allow: c 4:7 rwm        # kiosk VT
lxc.mount.entry: /dev/dri dev/dri none bind,optional,create=dir
lxc.mount.entry: /dev/input dev/input none bind,optional,create=dir
lxc.mount.entry: /dev/tty7 dev/tty7 none bind,optional,create=file
lxc.mount.entry: tmpfs run tmpfs rw,nosuid,nodev,mode=755,create=dir 0 0
lxc.mount.entry: /run/udev run/udev none bind,ro,optional,create=dir
```

The `tmpfs run` entry stops the container's systemd from mounting a fresh `/run` over the
host's `/run/udev` bind mount; without udev data, libinput can't recognise the touchscreen.

## Notes and limits

- First start: log in to Home Assistant on the kiosk with a keyboard and tick "Keep me logged in".
  Local and remote URLs are separate logins.
- Proprietary NVIDIA drivers are not supported (needs a kernel modesetting driver: i915, xe, amdgpu, nouveau).
- Surface Pro 3: touch and pen work with the stock Proxmox kernel (i915, NTRG touch + stylus, accel_3d).
  The 2160×1440 panel wants `KIOSK_SCALE="2"` (or `1.5`). In the Surface dock it's always landscape: use
  `KIOSK_ROTATION="normal"`. The Type Cover reports a lid switch, so say yes to the lid change.
- Microsoft Surface Pro 4+ / Laptop touchscreens need linux-surface drivers that the Proxmox kernel
  doesn't include; those devices run display-only.
- Optional host change offered at the end: ignore lid close so the host never suspends.

## Managing the kiosk

Proxmox web UI > the kiosk container > **Console** gives a root shell inside the container.
`host-setup.sh` offers to make Console open straight to a shell (`--cmode shell`), since the container
has no root password. If you said no: `pct exec <id> -- passwd` to set one, or `pct enter <id>` from the
host's Shell. On an existing container: `pct set <id> --cmode shell`.

```bash
ha-kiosk-rotate status            # or left | right | normal | inverted | lock | unlock
nano /etc/ha-kiosk.conf           # URLs, dashboard path, scale...
systemctl restart ha-kiosk        # apply config changes
journalctl -u ha-kiosk -f         # logs
```

From the host shell, prefix any of these with `pct exec <id> --`.

## No Ethernet? Running the host on Wi-Fi

`host-setup.sh` detects a Wi-Fi card and offers to set it up, or run it on its own on any Proxmox host:

```bash
./wifi-setup.sh
```

It installs `wpasupplicant` (fixing the enterprise-repo `401` error on fresh installs if needed),
stores your Wi-Fi password as a hash, writes `/etc/network/interfaces.d/wifi`, and creates a private
NAT bridge for containers, since guests can't be bridged onto Wi-Fi. It shows the plan before
changing anything, keeps Ethernet working, and is safe to re-run. The kiosk only connects out to Home
Assistant, so NAT is fine; use Home Assistant's IP, not `homeassistant.local`. Background, manual
steps and troubleshooting: [docs/wifi.md](docs/wifi.md).

## Troubleshooting (inside the container)

```bash
journalctl -u ha-kiosk -f
cat /var/log/Xorg.0.log          # Xorg runs as root through Xwrapper, so its log is here
udevadm info -q property -n /dev/input/eventN | grep ID_INPUT
```
