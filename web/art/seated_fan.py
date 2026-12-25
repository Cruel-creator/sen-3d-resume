"""Low-poly seated spectator for the grandstands. Run: blender -b --factory-startup -P art/seated_fan.py
Part ids match crowd.tsx: 0 shirt, 1 skin, 2 right arm, 3 trousers, 4 left arm, 5 head, 6 shoes, 7 hair."""
import bpy, json, math
from pathlib import Path
from mathutils import Vector
out = Path(__file__).resolve().parents[1] / 'src/monaco/seatedFan.json'
parts = []
def loft(part, rings, sides=5, caps=(False, True)):
    """rings: (centre xyz, half width, half depth, axis) with y up, +z towards the track; axis y or z."""
    v, f = [], []
    for (x, y, z), w, d, axis in rings:
        for j in range(sides):
            a = math.tau * (j + .5) / sides
            v.append((x + math.cos(a) * w, y, z + math.sin(a) * d) if axis == 'y' else (x + math.cos(a) * w, y - math.sin(a) * d, z))
    for r in range(len(rings) - 1):
        for j in range(sides):
            a, b, c, d = r * sides + j, r * sides + (j + 1) % sides, (r + 1) * sides + (j + 1) % sides, (r + 1) * sides + j
            f += [(a, c, b), (a, d, c)]
    n = len(rings) * sides
    if caps[0]: f += [(0, j, j + 1) for j in range(1, sides - 1)]
    if caps[1]: f += [(n - sides, n - sides + j + 1, n - sides + j) for j in range(1, sides - 1)]
    m = bpy.data.meshes.new('part'); m.from_pydata(v, [], f); m.validate()
    parts.append([part, [round(q, 3) for p in v for q in p], [i for t in f for i in t]])
Y, Z = 'y', 'z'
loft(0, [((0, .42, -.02), .17, .12, Y), ((0, .66, 0), .165, .11, Y), ((0, .9, -.01), .215, .115, Y), ((0, .97, -.01), .09, .07, Y)], 6)
loft(5, [((0, .95, .01), .05, .055, Y), ((0, 1.04, .03), .078, .09, Y), ((0, 1.13, .02), .088, .1, Y)], 6, (False, False))
loft(7, [((0, 1.12, .015), .095, .107, Y), ((0, 1.2, .005), .085, .095, Y), ((0, 1.235, 0), .045, .05, Y)], 6)
for s in (-1, 1):
    loft(3, [((s * .09, .47, -.02), .085, .08, Z), ((s * .105, .47, .4), .062, .062, Z)], 5)
    loft(3, [((s * .105, .5, .41), .06, .062, Y), ((s * .105, .07, .4), .045, .05, Y)], 4, (False, False))
    loft(6, [((s * .105, .08, .43), .045, .09, Y), ((s * .105, .0, .45), .05, .12, Y)], 4, (True, False))
    # arms modelled hanging from the shoulder at y .9; the shader raises them
    loft(2 if s > 0 else 4, [((s * .235, .92, 0), .055, .06, Y), ((s * .25, .66, .02), .042, .046, Y), ((s * .24, .42, .08), .03, .034, Y)], 4)
print('TRIANGLES', sum(len(p[2]) // 3 for p in parts))
out.write_text(json.dumps(parts, separators=(',', ':')))
