"""Onboard flythrough of the short lap, rendered in Cycles.

Run:  blender -b blender/monaco/out/monaco.blend --python blender/monaco/render_lap.py -- [samples] [speed m/s] [scale%]
Writes out/lap.mp4 (or out/lap/####.png if this Blender build has no FFmpeg).
"""
import base64
import json
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SAMPLES = int(argv[0]) if len(argv) > 0 else 24
SPEED = float(argv[1]) if len(argv) > 1 else 72.0
SCALE = int(argv[2]) if len(argv) > 2 else 67  # of 1920x1080 -> 1280x720
FPS = 24

with open(os.path.join(HERE, "out", "scene.json"), "r", encoding="utf8") as fh:
    track = json.load(fh)["track"]
p3 = np.frombuffer(base64.b64decode(track["pts"]), dtype=np.float32).reshape(-1, 3)
pts = [Vector((float(p[0]), float(-p[2]), float(p[1]))) for p in p3]  # three -> Blender
n = len(pts)
seg = [(pts[(i + 1) % n] - pts[i]).length for i in range(n)]
total = sum(seg)


def at(s):
    s %= total
    i = 0
    while s > seg[i]:
        s -= seg[i]
        i += 1
    return pts[i].lerp(pts[(i + 1) % n], s / max(seg[i], 1e-6))


scene = bpy.context.scene
cam_data = bpy.data.cameras.new("Lap")
cam_data.lens = 22
cam_data.clip_start = 0.3
cam_data.clip_end = 20000
cam = bpy.data.objects.new("Cam Lap", cam_data)
scene.collection.objects.link(cam)
cam.rotation_mode = "QUATERNION"
frames = int(total / SPEED * FPS)
for f in range(frames + 1):
    s = f * SPEED / FPS
    eye = at(s) + Vector((0, 0, 1.15))
    look = sum((at(s + d) for d in (14, 22, 30)), Vector()) / 3 + Vector((0, 0, 0.9))
    cam.location = eye
    cam.rotation_quaternion = (look - eye).to_track_quat("-Z", "Z")
    cam.keyframe_insert("location", frame=f + 1)
    cam.keyframe_insert("rotation_quaternion", frame=f + 1)
scene.camera = cam
scene.frame_start = 1
scene.frame_end = frames + 1
scene.render.fps = FPS

prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = True
scene.cycles.use_denoising = True
scene.render.use_persistent_data = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = round(1920 * SCALE / 200) * 2  # H.264 needs even dimensions
scene.render.resolution_y = round(1080 * SCALE / 200) * 2
scene.render.use_motion_blur = True
scene.render.motion_blur_shutter = 0.35

out = os.path.join(HERE, "out")
try:
    if hasattr(scene.render.image_settings, "media_type"):
        scene.render.image_settings.media_type = "VIDEO"
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.filepath = os.path.join(out, "lap.mp4")
except (TypeError, AttributeError) as e:
    print("no ffmpeg, writing PNG frames:", e)
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(out, "lap", "")
print(f"lap {total:.0f} m, {frames} frames at {SPEED} m/s, {SAMPLES} spp -> {scene.render.filepath}")
bpy.ops.render.render(animation=True)
print("done", scene.render.filepath)
