# Roadmap

Ideas for later. Not started.

## Dim the screen when nobody is there (camera presence)

Use the device's front camera to tell whether someone is in front of the screen: dim or turn off the
screen when nobody has been seen for a while, and bring it back when someone is.

- **Hardware:** on the Surface Pro 3 both cameras are standard USB webcams (uvcvideo: "Microsoft
  LifeCam Front" and "LifeCam Rear", `/dev/video0`–`video3` on the host). The front one can be bound into
  the container like the touchscreen (`/dev/video*`, cgroup major 81).
- **Distance:** the Surface sits on a TV stand about 10–12 ft from the couch, so detection has to work
  at that range. Plain motion detection is the cheapest; whole-person detection works better at a
  distance; face detection is the most likely to miss at 10+ ft.
- **Limits:** the front camera has no infrared, so it can't see in a dark room. Check whether the
  camera light stays on while it's watching.
- **Screen:** reuse what the web settings page already does (backlight brightness, `xset dpms`).
  Keep it optional, with a setting for how long before dimming.
- **Optional:** report presence to Home Assistant as a sensor (only if wanted; that adds an entity).
- **First step:** grab one frame inside the container and check the picture before building anything.
