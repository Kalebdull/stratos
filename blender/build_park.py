"""Abandoned amusement park ("Skyland") for the 'park' map.
   /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_park.py
Writes public/models/park.glb and src/park_layout.json (the same layout drives
the game's collision volumes). Layout numbers are three.js world coords
(x right, y up, z toward the viewer); B() converts them to Blender (Z up).
"""
import bpy, bmesh, math, os, json, random
from mathutils import Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
random.seed(7)


def B(x, y, z):
    return (x, -z, y)


bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, metal=0.0, rough=0.7, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 3.0
    return m


def hexc(h):
    h = h.lstrip('#')
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


MT = dict(
    rust=mat('Rust', hexc('#8a4a2c'), 0.3, 0.85),
    metal=mat('Metal', hexc('#a9b0ba'), 0.7, 0.45),
    pink=mat('PaintPink', hexc('#f4a3be'), 0.0, 0.6),
    mint=mat('PaintMint', hexc('#9fe2c8'), 0.0, 0.6),
    cream=mat('PaintCream', hexc('#f3e6cc'), 0.0, 0.65),
    sky=mat('PaintSky', hexc('#a7cdf7'), 0.0, 0.6),
    lav=mat('PaintLav', hexc('#c3b3f2'), 0.0, 0.6),
    dark=mat('Dark', hexc('#2a2830'), 0.4, 0.6),
    bulb=mat('Bulb', hexc('#ffd9a0'), 0, 0.4, emit=hexc('#ffcf8a')),
)
COL = bpy.context.collection
objs_by_group = {}


def group(name, ob):
    objs_by_group.setdefault(name, []).append(ob)
    return ob


def sharpen(ob, ang=40):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(ang):
            e.smooth = False
    bm.to_mesh(ob.data); bm.free()


def prim(kind, m, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), **kw):
    fn = {'cube': bpy.ops.mesh.primitive_cube_add, 'cyl': bpy.ops.mesh.primitive_cylinder_add, 'cone': bpy.ops.mesh.primitive_cone_add,
          'sphere': bpy.ops.mesh.primitive_uv_sphere_add, 'torus': bpy.ops.mesh.primitive_torus_add}[kind]
    fn(location=loc, rotation=rot, **kw)
    ob = bpy.context.active_object
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    ob.data.materials.append(m)
    sharpen(ob)
    return ob


def tube(points, r, m, res=2):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (*p, 1)
    ob = bpy.data.objects.new('t', cu); COL.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    o2 = bpy.data.objects.new('t', me); COL.objects.link(o2)
    me.materials.clear(); me.materials.append(m)
    sharpen(o2, 60)
    return o2


def seg(a, b, r, m):
    return tube([B(*a), B(*b)], r, m, res=1)


def join(objs, name):
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


L = {}

# ------------------------------------------------------------ Ferris wheel (axle along z)
W = dict(c=[0, 160, -620], r=135, spokes=18)
L['wheel'] = W
cx, cy, cz = W['c']
parts = []
for dz in (-7, 7):
    parts.append(prim('torus', MT['pink'], loc=B(cx, cy, cz + dz), rot=(math.pi / 2, 0, 0), major_radius=W['r'], minor_radius=2.2, major_segments=128, minor_segments=10))
    parts.append(prim('torus', MT['cream'], loc=B(cx, cy, cz + dz), rot=(math.pi / 2, 0, 0), major_radius=W['r'] * 0.55, minor_radius=1.2, major_segments=96, minor_segments=8))
parts.append(prim('cyl', MT['metal'], loc=B(cx, cy, cz), rot=(math.pi / 2, 0, 0), radius=9, depth=24, vertices=32))
gond = []
for k in range(W['spokes']):
    a = 2 * math.pi * k / W['spokes']
    ex, ey = cx + math.cos(a) * W['r'], cy + math.sin(a) * W['r']
    for dz in (-7, 7):
        parts.append(seg((cx, cy, cz + dz * 0.4), (ex, ey, cz + dz), 0.9, MT['cream']))
    parts.append(seg((ex, ey, cz - 7), (ex, ey, cz + 7), 0.9, MT['metal']))
    # bulbs along the rim (some burnt out)
    for j in range(6):
        if random.random() < 0.75:
            b = a + (j / 6) * (2 * math.pi / W['spokes'])
            parts.append(prim('sphere', MT['bulb'], loc=B(cx + math.cos(b) * (W['r'] + 2.6), cy + math.sin(b) * (W['r'] + 2.6), cz + 7), radius=0.9, segments=8, ring_count=4))
    # gondola hanging under the rim point
    gx, gy = ex, ey - 9
    colr = [MT['mint'], MT['sky'], MT['lav'], MT['pink']][k % 4]
    gond.append(prim('cyl', colr, loc=B(gx, gy, cz), radius=4.2, depth=6, vertices=20))
    gond.append(prim('cone', MT['cream'], loc=B(gx, gy + 4.6, cz), radius1=5, radius2=0.5, depth=3.2, vertices=20))
    gond.append(seg((ex, ey, cz), (gx, gy + 6, cz), 0.4, MT['metal']))
for sx in (-1, 1):
    for dz in (-16, 16):
        parts.append(seg((cx, cy, cz + dz * 0.5), (cx + sx * 80, 0, cz + dz), 3.2, MT['rust']))
L['wheelLegs'] = [[[cx, cy, cz + dz * 0.5], [cx + sx * 80, 0, cz + dz]] for sx in (-1, 1) for dz in (-16, 16)]
group('Wheel', join(parts + gond, 'Wheel'))

# ------------------------------------------------------------ roller coaster with two vertical loops
pts, lat = [], []
N = 360
loops_at = {90: 62, 270: 55}
for i in range(N):
    t = 2 * math.pi * i / N
    x, z = 1080 * math.cos(t), 760 * math.sin(t)
    y = 46 + 34 * (1 + math.sin(3 * t + 0.6)) + 22 * math.sin(7 * t)
    tx, tz = -1080 * math.sin(t), 760 * math.cos(t)
    tl = math.hypot(tx, tz); tx, tz = tx / tl, tz / tl
    nx, nz = tz, -tx  # horizontal lateral
    if i in loops_at:
        R = loops_at[i]
        for u in [k * 2 * math.pi / 48 for k in range(48)]:
            off = 14 * math.sin(u / 2)
            pts.append([x + tx * R * math.sin(u) + nx * off, y + R * (1 - math.cos(u)), z + tz * R * math.sin(u) + nz * off])
            lat.append([nx, 0, nz])
    pts.append([x, y, z]); lat.append([nx, 0, nz])
pts.append(pts[0]); lat.append(lat[0])
L['coaster'] = [[round(v, 1) for v in p] for p in pts]
rails = []
for side in (-3.2, 3.2):
    rails.append(tube([B(p[0] + l[0] * side, p[1], p[2] + l[2] * side) for p, l in zip(pts, lat)], 0.7, MT['mint'], res=1))
rails.append(tube([B(p[0], p[1] - 2.2, p[2]) for p in pts], 1.3, MT['rust'], res=1))
sup = []
supports = []
in_loop = set()
k = 0
for i in range(N):
    if i in loops_at:
        in_loop.update(range(k, k + 48)); k += 48
    k += 1
for i, p in enumerate(pts[:-1]):
    if i % 7 == 0 and i not in in_loop and p[1] > 12:
        sup.append(seg((p[0], 0, p[2]), (p[0], p[1] - 3, p[2]), 1.4, MT['rust']))
        supports.append([p[0], p[2], p[1]])
# ties under the rails
for i in range(0, len(pts) - 1, 2):
    p, l = pts[i], lat[i]
    sup.append(seg((p[0] - l[0] * 3.6, p[1] - 0.8, p[2] - l[2] * 3.6), (p[0] + l[0] * 3.6, p[1] - 0.8, p[2] + l[2] * 3.6), 0.35, MT['dark']))
L['supports'] = [[round(v, 1) for v in s] for s in supports]
# an abandoned train parked on a hill
carts = []
for j in range(5):
    p, l = pts[40 + j * 3], lat[40 + j * 3]
    q = pts[41 + j * 3]
    ang = math.atan2(-(q[2] - p[2]), q[0] - p[0])
    c = prim('cube', [MT['pink'], MT['sky'], MT['lav'], MT['mint'], MT['cream']][j], loc=B(p[0], p[1] + 2.4, p[2]), rot=(0, 0, ang), scale=(4.5, 3, 2))
    carts.append(c)
group('Coaster', join(rails + sup + carts, 'Coaster'))

# ------------------------------------------------------------ drop tower
T = dict(c=[760, 0, 280], h=400, r=7)
L['tower'] = T
tp = []
bands = [MT['pink'], MT['cream'], MT['sky'], MT['cream']]
for k in range(20):
    tp.append(prim('cyl', bands[k % 4], loc=B(T['c'][0], (k + 0.5) * T['h'] / 20, T['c'][2]), radius=T['r'], depth=T['h'] / 20, vertices=24))
tp.append(prim('torus', MT['lav'], loc=B(T['c'][0], 230, T['c'][2]), major_radius=14, minor_radius=3, major_segments=48, minor_segments=10))
tp.append(prim('cone', MT['pink'], loc=B(T['c'][0], T['h'] + 10, T['c'][2]), radius1=13, radius2=0, depth=22, vertices=24))
for k in range(16):
    a = k * math.pi / 8
    tp.append(prim('sphere', MT['bulb'], loc=B(T['c'][0] + math.cos(a) * 12, T['h'] + 1, T['c'][2] + math.sin(a) * 12), radius=1.2, segments=8, ring_count=4))
group('Tower', join(tp, 'Tower'))

# ------------------------------------------------------------ circus tent
TN = dict(c=[-760, 0, 240], r=125, wall=34, h=140)
L['tent'] = TN
gores = 18
verts, faces, mats = [], [], []
tx0, tz0 = TN['c'][0], TN['c'][2]
for g in range(gores):
    a0, a1 = 2 * math.pi * g / gores, 2 * math.pi * (g + 1) / gores
    sag = 0.92
    p0 = (tx0 + math.cos(a0) * TN['r'], TN['wall'], tz0 + math.sin(a0) * TN['r'])
    p1 = (tx0 + math.cos(a1) * TN['r'], TN['wall'], tz0 + math.sin(a1) * TN['r'])
    am = (a0 + a1) / 2
    pm = (tx0 + math.cos(am) * TN['r'] * 0.6 * sag, TN['wall'] + (TN['h'] - TN['wall']) * 0.45, tz0 + math.sin(am) * TN['r'] * 0.6 * sag)
    apex = (tx0, TN['h'], tz0)
    b0 = (p0[0], 0, p0[2]); b1 = (p1[0], 0, p1[2])
    base = len(verts)
    verts += [B(*b0), B(*b1), B(*p1), B(*p0), B(*pm), B(*apex)]
    faces += [(base, base + 1, base + 2, base + 3), (base + 3, base + 2, base + 4), (base + 4, base + 2, base + 5), (base + 3, base + 4, base + 5)]
    mats += [g % 2] * 4
me = bpy.data.meshes.new('tent'); me.from_pydata(verts, [], faces); me.update()
me.materials.append(MT['pink']); me.materials.append(MT['cream'])
for i, poly in enumerate(me.polygons):
    poly.material_index = mats[i]
tent = bpy.data.objects.new('Tent', me); COL.objects.link(tent)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
flag = [tent, seg((tx0, TN['h'], tz0), (tx0, TN['h'] + 30, tz0), 0.8, MT['metal']),
        prim('cube', MT['mint'], loc=B(tx0 + 7, TN['h'] + 25, tz0), scale=(7, 0.3, 4))]
group('Tent', join(flag, 'Tent'))

# ------------------------------------------------------------ carousel
CR = dict(c=[320, 0, 720], r=62, h=46)
L['carousel'] = CR
cp = [prim('cyl', MT['cream'], loc=B(CR['c'][0], 2.5, CR['c'][2]), radius=CR['r'], depth=5, vertices=48),
      prim('cyl', MT['lav'], loc=B(CR['c'][0], 22, CR['c'][2]), radius=7, depth=40, vertices=24),
      prim('cone', MT['mint'], loc=B(CR['c'][0], CR['h'] - 6, CR['c'][2]), radius1=CR['r'] + 4, radius2=6, depth=16, vertices=36),
      prim('cyl', MT['pink'], loc=B(CR['c'][0], 34, CR['c'][2]), radius=CR['r'] + 4, depth=4, vertices=48)]
for k in range(24):
    a = k * math.pi / 12
    x, z = CR['c'][0] + math.cos(a) * (CR['r'] - 8), CR['c'][2] + math.sin(a) * (CR['r'] - 8)
    cp.append(seg((x, 5, z), (x, 32, z), 0.6, MT['metal']))
    cp.append(prim('cube', [MT['pink'], MT['sky'], MT['cream']][k % 3], loc=B(x, 13 + (k % 3) * 3, z), rot=(0, 0, -a), scale=(1.3, 4, 2.4)))
    cp.append(prim('sphere', MT['bulb'], loc=B(CR['c'][0] + math.cos(a) * (CR['r'] + 4.5), 34, CR['c'][2] + math.sin(a) * (CR['r'] + 4.5)), radius=0.9, segments=8, ring_count=4))
group('Carousel', join(cp, 'Carousel'))

# ------------------------------------------------------------ entrance gate + sign
G = dict(c=[0, 0, 1240], w=150, h=120, beam=96)
L['gate'] = G
gx, gz = G['c'][0], G['c'][2]
gp = []
for sx in (-1, 1):
    gp.append(prim('cube', MT['cream'], loc=B(gx + sx * G['w'] / 2, G['h'] / 2, gz), scale=(14, 14, G['h'] / 2)))
    gp.append(prim('cone', MT['pink'], loc=B(gx + sx * G['w'] / 2, G['h'] + 14, gz), radius1=20, radius2=0, depth=28, vertices=4, rot=(0, 0, math.pi / 4)))
    for k in range(5):
        gp.append(prim('cube', MT['sky'], loc=B(gx + sx * G['w'] / 2, 20 + k * 20, gz + 14.2), scale=(8, 0.4, 5)))
gp.append(prim('cube', MT['pink'], loc=B(gx, G['beam'], gz), scale=(G['w'] / 2, 6, 8)))
bpy.ops.object.text_add(location=B(gx, G['beam'] + 16, gz + 2))
txt = bpy.context.active_object
txt.data.body = 'SKYLAND'
txt.data.size = 30; txt.data.extrude = 2.2; txt.data.align_x = 'CENTER'; txt.data.align_y = 'CENTER'
txt.rotation_euler = (math.pi / 2, 0, 0)
tm = bpy.data.meshes.new_from_object(txt.evaluated_get(bpy.context.evaluated_depsgraph_get()))
tob = bpy.data.objects.new('sign', tm); COL.objects.link(tob)
tob.matrix_world = txt.matrix_world.copy()
bpy.data.objects.remove(txt)
tm.materials.clear(); tm.materials.append(MT['cream'])
with bpy.context.temp_override(active_object=tob, selected_editable_objects=[tob]):
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
gp.append(tob)
for k in range(26):
    gp.append(prim('sphere', MT['bulb'], loc=B(gx - G['w'] / 2 + 8 + k * (G['w'] - 16) / 25, G['beam'] - 8.5, gz + 8.5), radius=1.1, segments=8, ring_count=4))
group('Gate', join(gp, 'Gate'))

# ------------------------------------------------------------ export
os.makedirs(os.path.join(ROOT, 'public', 'models'), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'park.glb'), export_format='GLB', export_apply=True, export_yup=True)
with open(os.path.join(ROOT, 'src', 'park_layout.json'), 'w') as f:
    json.dump(L, f)
print('PARK DONE', len(pts), 'track points')
