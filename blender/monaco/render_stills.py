"""Render the hero stills from out/monaco.blend.

Run:  blender -b blender/monaco/out/monaco.blend --python blender/monaco/render_stills.py -- [samples] [scale%] [camera-substring]
Writes out/stills/<camera>.png.
"""
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
samples = int(argv[0]) if len(argv) > 0 else 256
scale = int(argv[1]) if len(argv) > 1 else 100
only = argv[2].lower() if len(argv) > 2 else ""

scene = bpy.context.scene
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = samples
scene.cycles.use_adaptive_sampling = True
scene.render.resolution_percentage = scale
out_dir = os.path.join(os.path.dirname(bpy.data.filepath), "stills")
os.makedirs(out_dir, exist_ok=True)
for ob in scene.objects:
    if ob.type != "CAMERA" or only not in ob.name.lower():
        continue
    scene.camera = ob
    name = ob.name.replace("Cam ", "").replace(" ", "-").lower()
    scene.render.filepath = os.path.join(out_dir, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", scene.render.filepath)
