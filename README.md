# oomba

A local-network web dashboard for iRobot Roomba and Braava robots. Multi-robot tabs,
live telemetry over MQTT, a Three.js 3D scene with click-to-goto, keyboard control,
and an optional video panel for an external camera (HLS/MJPEG/MP4).

No cloud roundtrip after a one-time credential extraction — everything talks to the
robots directly over your LAN via [dorita980](https://github.com/koalazak/dorita980).

## Status

Works on Roomba/Braava firmware running the v2/v3 MQTT protocol. Confirmed on
s9+ (`sku s955020`) and Braava m6 (`sku m611220`). Will not work on the newest
v4/Matter firmware until dorita980 ships v4 support — block OTA at your router
if you want to preserve current behavior.

## Features

- Multi-robot tabs (one server, many robots)
- High-level commands: start, stop, pause, resume, dock, find, evac, wake, train
- Train mode (silent mapping run — no vacuum motor) for debugging
- Live MQTT state stream with battery, phase, error codes, vSLAM landmark counts,
  optical-flow surface quality, and pose
- 3D scene (Three.js) with orbit controls, a floor grid, dock marker, robot mesh
  with heading arrow, and a trail polyline
- **Click on the floor in the 3D view to send a coordinate-based goto** (experimental —
  shape based on reverse-engineered `cleanRoom` region geometry; may be silently
  ignored by some firmware revisions)
- Keyboard shortcuts (Tab to switch robot, Space for start/pause, etc.)
- Optional GLB room model: drop a Polycam/Scaniverse scan at `public/room.glb` and
  it auto-loads as the floor/walls

## Setup

```sh
npm install
```

### 1. Discover your robots on the LAN

```sh
npm run probe
```

This UDP-broadcasts on port 5678 and prints every iRobot device it finds — name,
SKU, IP, firmware, BLID, and capability flags. Confirm `ver: 2` or `ver: 3` (the
supported MQTT protocol versions).

### 2. Get your robot password(s)

Use the credential helper bundled with dorita980. **It takes your iRobot account
credentials as command-line arguments**, so run it once and don't put the command
in your shell history:

```sh
read "EMAIL?iRobot email: "
read -s "PASS?iRobot password: "; echo
node node_modules/dorita980/bin/getPasswordCloud.js "$EMAIL" "$PASS"
unset EMAIL PASS
```

It prints a robot password (looks like `:1:1628363929:R2xUqx1XaK5FvyMr`) for each
robot on your account. These are **per-robot tokens, not your iRobot account
password** — sharing them leaks LAN control of that specific robot, no more.
Factory-resetting the robot's WiFi invalidates them.

### 3. Configure

```sh
cp robots.example.json robots.json
chmod 600 robots.json
```

Edit `robots.json` and fill in the BLID + password + IP for each robot.

Optional `.env`:

```
PORT=3030
STREAM_URL=          # HLS .m3u8, MJPEG, or MP4 URL for the video panel
```

### 4. Run

```sh
npm start
```

Open `http://localhost:3030`.

## Telemetry fields worth knowing

These fields are reverse-engineered and undocumented by iRobot. Values are
inferred from sample dumps across the dorita980, roombapy, and Roomba980-Python
communities. Confidence is medium.

| Field | Meaning |
|---|---|
| `bbnav.aGain` | Average camera auto-gain (0–~15). High = dark scene. |
| `bbnav.aExpo` | Average camera exposure (0–~128). High = dark scene. |
| `bbnav.nGoodLmrks` | Visual landmarks committed to the persistent map this mission. Healthy: 5–30. |
| `mssnNavStats.lmk` | Total landmark candidates detected (vs `gLmk` = accepted). |
| `mssnNavStats.l_squal` | Low-camera (downward optical flow) surface quality 0–100. Below ~20 indicates a dirty sensor or featureless floor. |
| `mssnNavStats.kdp` | Kidnap detection events (robot picked up unexpectedly). |
| `cleanMissionStatus.error` | Common: 1 = move and restart, 9 = bumper stuck, 15 = reboot, 19 = wheels stuck/cannot move. |

## Architecture

```
robots.json ──┐
              │
              ▼
        server.js  ── MQTT (local) ──→  Roomba/Braava
              │
              ├─ Express static  ──→  public/index.html
              ├─ REST /api/robots/:id/...
              └─ WebSocket (state stream)
                            │
                            ▼
                  public/index.html (Three.js dashboard)
```

## Click-to-goto caveat

The goto endpoint sends a `cleanRoom` command with a manual `region` containing
a center + width + height in mm. This shape is reverse-engineered from
community sources and the s-series accepts it as a small zone-clean (the robot
routes to that area and cleans briefly). **It is not realtime drive control.**
Latency from click to robot starting motion is 5–30 seconds, and the command is
ignored entirely if no persistent map exists yet — run at least one full mission
or `train` to build a pmap before trying it.

If your firmware silently ignores the geometry and starts a normal whole-house
clean instead, you'll see that in the activity log and can fall back to
pre-defined zones via the iRobot app.

## Adding a real room model

Scan your room with iPhone LiDAR (Polycam or Scaniverse, both free tiers fine),
export GLB, save as `public/room.glb`. The 3D view picks it up on next page load.

Origin and orientation tips:
- Place the scan's origin at your robot's dock
- Three's Y is up; X+ corresponds to the robot's x+, Z+ to the robot's y+
- Units are meters

## Limitations

- **No raw vSLAM data.** iRobot does not expose the camera feed, feature points,
  or the occupancy grid over any local protocol. Only pose (when published) and
  the high-level `nGoodLmrks` aggregate count are accessible.
- **No realtime drive control.** The MQTT protocol exposes only high-level
  commands. Direct motor control requires tapping the Open Interface UART under
  the brush deck — outside the scope of this project.
- **Pose data is intermittent.** Some firmware revisions publish `pose` only
  during cleaning missions (not `train`), and some not at all. Healthy `bbnav`
  numbers do not guarantee live pose telemetry.
- **v4/Matter firmware breaks dorita980.** If iRobot pushes a v4 OTA to a robot
  this project is configured for, the connection will hang.

## Acknowledgements

- [dorita980](https://github.com/koalazak/dorita980) — the protocol library this
  whole thing rides on
- [NickWaterton/Roomba980-Python](https://github.com/NickWaterton/Roomba980-Python) —
  reference for which fields exist and what they probably mean
- [Three.js](https://threejs.org/) — 3D scene rendering

## License

MIT — see [LICENSE](LICENSE).
