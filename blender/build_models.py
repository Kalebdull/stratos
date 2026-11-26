"""STRATOS model builder — run headless:
   /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_models.py
Builds every aircraft, the hangar drone and the mystery crate procedurally and
exports GLBs to public/models/. Blender is +Z up with the nose pointing +Y, which
the glTF exporter maps to three.js +Y up / nose -Z (camera-forward convention).
Material names are a contract with the game (src/assets.js swaps them for
physically based three.js materials): Paint, Trim, Dark, Glass, GlowEngine, GlowAccent.
"""
import bpy, bmesh, math, os
from mathutils import Vector

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models'))
os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color=(1, 1, 1), metal=0.0, rough=0.4, emit=None):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 3.0
    return m


def M():
    return dict(
        paint=mat('Paint', (0.92, 0.93, 0.95), 0.2, 0.35),
        trim=mat('Trim', (0.15, 0.16, 0.18), 0.6, 0.3),
        dark=mat('Dark', (0.05, 0.05, 0.06), 0.8, 0.35),
        glass=mat('Glass', (0.05, 0.08, 0.12), 0.0, 0.05),
        engine=mat('GlowEngine', (1, 0.5, 0.2), 0, 0.5, emit=(1, 0.55, 0.25)),
        accent=mat('GlowAccent', (0.4, 0.9, 1), 0, 0.5, emit=(0.4, 0.9, 1.0)),
        navr=mat('NavRed', (1, 0.1, 0.12), 0, 0.3, emit=(1, 0.08, 0.1)),
        navg=mat('NavGreen', (0.1, 1, 0.4), 0, 0.3, emit=(0.1, 1, 0.45)),
        helmet=mat('Helmet', (0.95, 0.95, 0.97), 0.1, 0.25),
        visor=mat('Visor', (0.9, 0.6, 0.2), 0.9, 0.08),
        seat=mat('Seat', (0.08, 0.08, 0.09), 0.2, 0.7),
    )


def link(ob):
    bpy.context.collection.objects.link(ob)
    return ob


def sharpen(ob, ang=38):
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(ang):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()


def mesh_obj(name, verts, faces, m, ang=38, merge=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    if merge:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    me.materials.append(m)
    sharpen(ob, ang)
    return ob


def apply_mods(ob):
    if not ob.modifiers:
        return ob
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    return ob


def prim(kind, m, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), bevel=0.0, ang=38, **kw):
    fn = {
        'cube': bpy.ops.mesh.primitive_cube_add,
        'cyl': bpy.ops.mesh.primitive_cylinder_add,
        'cone': bpy.ops.mesh.primitive_cone_add,
        'sphere': bpy.ops.mesh.primitive_uv_sphere_add,
        'torus': bpy.ops.mesh.primitive_torus_add,
        'circle': bpy.ops.mesh.primitive_circle_add,
    }[kind]
    fn(location=loc, rotation=rot, **kw)
    ob = bpy.context.active_object
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    ob.data.materials.append(m)
    if bevel > 0:
        md = ob.modifiers.new('bev', 'BEVEL')
        md.width = bevel
        md.segments = 3
        md.limit_method = 'ANGLE'
        apply_mods(ob)
    sharpen(ob, ang)
    return ob


def tube(points, radius, m, name='tube'):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 3
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (*p, 1)
    ob = link(bpy.data.objects.new(name, cu))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    o2 = link(bpy.data.objects.new(name, me))
    me.materials.clear()
    me.materials.append(m)
    sharpen(o2, 60)
    return o2


def join(objs, name):
    objs = [o for o in objs if o and o.type == 'MESH']
    for o in objs:
        apply_mods(o)
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs,
                                   selected_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def export(name):
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True,
                              export_yup=True, use_selection=False)
    print('EXPORTED', path)


# ---------------------------------------------------------------- shapes
def superellipse(th, rx, rz, n):
    c, s = math.cos(th), math.sin(th)
    return rx * math.copysign(abs(c) ** (2 / n), c), rz * math.copysign(abs(s) ** (2 / n), s)


def fuselage(m, L, R, ws=1.0, hs=1.0, n=2.4, tn=0.34, tt=0.72, tailR=0.55, droop=0.22,
             belly=0.9, stations=52, ring=40, spine=0.0):
    verts, faces, prof = [], [], []
    for i in range(stations + 1):
        t = i / stations
        f = 1 - (1 - t / tn) ** 2 if t < tn else 1.0
        if t > tt:
            f *= 1 - (1 - tailR) * ((t - tt) / (1 - tt)) ** 1.25
        y = L / 2 - t * L
        zc = -droop * R * (1 - min(1, t / tn)) ** 1.5
        prof.append((y, max(f, 0), zc))
    verts.append((0, prof[0][0], prof[0][2]))
    for i in range(1, stations + 1):
        y, f, zc = prof[i]
        for j in range(ring):
            th = 2 * math.pi * j / ring
            x, z = superellipse(th, R * ws * f, R * hs * f, n)
            if z < 0:
                z *= belly
            else:
                # a soft dorsal spine ridge
                z += spine * R * f * math.exp(-(x / (R * ws * f * 0.35 + 1e-6)) ** 2)
            verts.append((x, y, z + zc))
    for j in range(ring):
        faces.append((0, 1 + (j + 1) % ring, 1 + j))
    for i in range(stations - 1):
        b, nb = 1 + i * ring, 1 + (i + 1) * ring
        for j in range(ring):
            faces.append((b + j, b + (j + 1) % ring, nb + (j + 1) % ring, nb + j))
    last = 1 + (stations - 1) * ring
    faces.append(tuple(last + j for j in range(ring))[::-1])
    return mesh_obj('fuselage', verts, faces, m, ang=70, merge=False)


def naca(xc, t):
    return 5 * t * (0.2969 * math.sqrt(xc) - 0.1260 * xc - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1015 * xc ** 4)


def surface(m, root, span, rootC, tipC, sweep, spanDir=(1, 0, 0), chordDir=(0, -1, 0),
            normDir=(0, 0, 1), thick=0.07, mirror=True, secs=6, pts=18, name='surf'):
    root, sd, cd, nd = Vector(root), Vector(spanDir).normalized(), Vector(chordDir).normalized(), Vector(normDir).normalized()
    verts, faces = [], []
    n = 0
    for k in range(secs + 1):
        s = k / secs
        c = rootC + (tipC - rootC) * s
        le = root + sd * (s * span) + cd * (sweep * s)
        tk = thick * (1 - 0.3 * s)
        loop = []
        for i in range(pts + 1):
            xc = (1 - math.cos(math.pi * i / pts)) / 2
            loop.append(le + cd * (xc * c) + nd * (naca(xc, tk) * c))
        for i in range(pts - 1, 0, -1):
            xc = (1 - math.cos(math.pi * i / pts)) / 2
            loop.append(le + cd * (xc * c) - nd * (naca(xc, tk) * c))
        n = len(loop)
        verts += loop
    for k in range(secs):
        for i in range(n):
            faces.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
    faces.append(tuple(range(secs * n, secs * n + n)))
    faces.append(tuple(range(0, n))[::-1])
    objs = [mesh_obj(name, verts, faces, m, ang=50)]
    if mirror:
        mv = [Vector((-v.x, v.y, v.z)) for v in verts]
        objs.append(mesh_obj(name + '_L', mv, faces, m, ang=50))
    return objs


def fin(m, x, y, z, height, rootC, tipC, sweep, cant=0.0, thick=0.06, mirror=False):
    c = math.radians(cant)
    return surface(m, (x, y, z), height, rootC, tipC, sweep,
                   spanDir=(math.sin(c), 0, math.cos(c)), normDir=(math.cos(c), 0, -math.sin(c)),
                   thick=thick, mirror=mirror, name='fin')


def nozzle(mm, x, y, z, r, length=1.3, rings=True):
    out = []
    out.append(prim('cone', mm['dark'], loc=(x, y - length / 2, z), rot=(math.pi / 2, 0, 0),
                    radius1=r, radius2=r * 0.82, depth=length, vertices=40, end_fill_type='NOTHING', ang=80))
    # nozzle petals: a ring of thin plates around the exit
    for k in range(12):
        a = 2 * math.pi * k / 12
        out.append(prim('cube', mm['trim'], loc=(x + math.cos(a) * r * 0.86, y - length + 0.05, z + math.sin(a) * r * 0.86),
                        rot=(0, -a, 0), scale=(0.02, 0.22, r * 0.2)))
    out.append(prim('circle', mm['engine'], loc=(x, y - length * 0.55, z), rot=(math.pi / 2, 0, 0),
                    radius=r * 0.8, vertices=40, fill_type='NGON'))
    if rings:
        out.append(prim('torus', mm['trim'], loc=(x, y - 0.05, z), rot=(math.pi / 2, 0, 0),
                        major_radius=r * 1.0, minor_radius=r * 0.08, major_segments=40, minor_segments=8))
    return out


def canopy(mm, y, z, ln, w, h):
    w *= 0.72; h *= 1.12; ln *= 0.92
    out = [prim('sphere', mm['glass'], loc=(0, y, z), scale=(w, ln, h), segments=48, ring_count=24, ang=80)]
    # canopy frame: windscreen bow, rear bow, sill ring
    for fy in (0.42, -0.15):
        out.append(tube([(-w * 0.97 * math.sqrt(1 - fy * fy), y + ln * fy, z), (0, y + ln * fy, z + h * math.sqrt(1 - fy * fy)),
                         (w * 0.97 * math.sqrt(1 - fy * fy), y + ln * fy, z)], 0.032, mm['trim'], 'bow'))
    ring = [(math.cos(a) * w * 1.0, y + math.sin(a) * ln * 1.0, z - 0.01) for a in [i * 2 * math.pi / 40 for i in range(41)]]
    out.append(tube(ring, 0.04, mm['trim'], 'sill'))
    # cockpit: seat, pilot with helmet + gold visor, instrument coaming
    sy = y - ln * 0.28
    out.append(prim('cube', mm['seat'], loc=(0, sy - 0.12, z - h * 0.2), scale=(w * 0.42, 0.14, h * 0.75), bevel=0.04))
    out.append(prim('cube', mm['seat'], loc=(0, sy + 0.15, z - h * 0.65), scale=(w * 0.38, 0.3, 0.12), bevel=0.04))
    out.append(prim('sphere', mm['seat'], loc=(0, sy + 0.12, z - h * 0.1), scale=(w * 0.36, 0.2, h * 0.38), segments=20, ring_count=10, ang=80))
    out.append(prim('sphere', mm['helmet'], loc=(0, sy + 0.16, z + h * 0.42), radius=min(0.19, h * 0.36), segments=24, ring_count=12, ang=80))
    out.append(prim('sphere', mm['visor'], loc=(0, sy + 0.27, z + h * 0.42), scale=(0.15, 0.09, 0.1), segments=20, ring_count=10, ang=80))
    out.append(prim('cube', mm['seat'], loc=(0, y + ln * 0.42, z - h * 0.15), scale=(w * 0.8, 0.18, h * 0.22), bevel=0.05))
    out.append(prim('cube', mm['accent'], loc=(0, y + ln * 0.36, z + h * 0.1), rot=(-0.6, 0, 0), scale=(w * 0.28, 0.005, h * 0.16)))
    return out


def missile(mm, x, y, z, ln=2.6, r=0.11):
    out = [prim('cyl', mm['paint'], loc=(x, y, z), rot=(math.pi / 2, 0, 0), radius=r, depth=ln, vertices=16)]
    out.append(prim('cone', mm['trim'], loc=(x, y + ln / 2 + 0.25, z), rot=(-math.pi / 2, 0, 0),
                    radius1=r, radius2=0, depth=0.5, vertices=16))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        out.append(prim('cube', mm['trim'], loc=(x + math.cos(a) * r * 1.8, y - ln / 2 + 0.25, z + math.sin(a) * r * 1.8),
                        rot=(0, -a, 0), scale=(0.18, 0.22, 0.012)))
    out.append(prim('cube', mm['dark'], loc=(x, y, z + 0.22), scale=(0.04, 0.6, 0.12), bevel=0.02))
    return out


def intake(mm, x, y, z, w, h, ln):
    out = [prim('cube', mm['paint'], loc=(x, y, z), scale=(w, ln, h), bevel=min(w, h) * 0.45)]
    out.append(prim('cube', mm['dark'], loc=(x, y + ln * 0.98, z), scale=(w * 0.78, 0.05, h * 0.75), bevel=0.04))
    return out


# ---------------------------------------------------------------- aircraft
def wing_pt(w, s, cf):
    """point on a wing (root,span,rootC,tipC,sweep,z) at span frac s, chord frac cf"""
    c = w['rootC'] + (w['tipC'] - w['rootC']) * s
    return (w['root'][0] + w['span'] * s, w['root'][1] - w['sweep'] * s - c * cf, w['root'][2] + w.get('dih', 0) * w['span'] * s)


def build_plane(spec):
    reset()
    mm = M()
    parts = []
    L, R = spec['L'], spec['R']
    fz = spec.get('fus', {})
    parts.append(fuselage(mm['paint'], L, R, **fz))
    ws, hs = fz.get('ws', 1.0), fz.get('hs', 1.0)
    top = R * hs
    for w in spec['wings']:
        dih = w.get('dih', 0)
        parts += surface(mm[w.get('mat', 'paint')], w['root'], w['span'], w['rootC'], w['tipC'], w['sweep'],
                         spanDir=(1, 0, dih), thick=w.get('thick', 0.06))
        if w.get('glow'):
            pts = [wing_pt(w, s, -0.004) for s in (0.12, 0.5, 0.97)]
            for sgn in (1, -1):
                parts.append(tube([(sgn * p[0], p[1], p[2]) for p in pts], 0.045, mm['accent'], 'le'))
        if w.get('tipGlow'):
            p = wing_pt(w, 1.0, 0.5)
            for sgn in (1, -1):
                parts.append(prim('cube', mm['accent'], loc=(sgn * (p[0] + 0.02), p[1], p[2]), scale=(0.05, w['tipC'] * 0.4, 0.05), bevel=0.02))
    # control-surface hinge lines and aileron cuts on every flying surface
    for w in spec['wings']:
        if w['span'] < 1.5:
            continue
        def tsurf(sv, cf):
            c = w['rootC'] + (w['tipC'] - w['rootC']) * sv
            tk = w.get('thick', 0.06) * (1 - 0.3 * sv)
            x, yy, zz = wing_pt(w, sv, cf)
            return (x, yy, zz + naca(cf, tk) * c + 0.008)
        s0 = 0.08 if w['root'][0] > 0 else 0.28
        hinge = [tsurf(sv, 0.74) for sv in (s0, 0.55, 0.94)]
        cuts = [[tsurf(sv, cf) for cf in (0.74, 0.88, 0.995)] for sv in (s0, 0.55, 0.94)]
        for sgn in (1, -1):
            parts.append(tube([(sgn * p[0], p[1], p[2]) for p in hinge], 0.014, mm['dark'], 'hinge'))
            for cl in cuts:
                parts.append(tube([(sgn * p[0], p[1], p[2]) for p in cl], 0.012, mm['dark'], 'cut'))
    mw = max(spec['wings'], key=lambda w: w['root'][0] + w['span'])
    tp = wing_pt(mw, 1.0, 0.35)
    parts.append(prim('sphere', mm['navg'], loc=(tp[0] + 0.04, tp[1], tp[2]), radius=0.09, segments=12, ring_count=8, ang=80))
    parts.append(prim('sphere', mm['navr'], loc=(-tp[0] - 0.04, tp[1], tp[2]), radius=0.09, segments=12, ring_count=8, ang=80))
    # formation light slabs + gun port + panel trim on the spine
    for sgn in (1, -1):
        parts.append(prim('cube', mm['accent'], loc=(sgn * R * ws * 0.98, L * 0.12, 0.05), scale=(0.01, 0.38, 0.035), bevel=0.008))
        parts.append(prim('cube', mm['accent'], loc=(sgn * R * ws * 0.9, -L * 0.3, 0.1), scale=(0.01, 0.38, 0.035), bevel=0.008))
    parts.append(prim('cyl', mm['dark'], loc=(R * ws * 0.62, L * 0.3, top * 0.35), rot=(math.pi / 2, 0, 0), radius=0.06, depth=0.5, vertices=12))
    parts.append(prim('cube', mm['dark'], loc=(R * ws * 0.58, L * 0.27, top * 0.35), scale=(0.08, 0.5, 0.05), bevel=0.02))
    for k in range(4):
        parts.append(prim('cube', mm['trim'], loc=(0, L * (0.05 - k * 0.09), top * 1.0 + 0.04), scale=(R * 0.22, 0.03, 0.03), bevel=0.01))
    for f in spec.get('fins', []):
        parts += fin(mm['paint'], f['x'], f['y'], f.get('z', top * 0.6), f['h'], f['rootC'], f['tipC'], f['sweep'],
                     cant=f.get('cant', 0), mirror=f['x'] != 0)
        if f.get('glow'):
            c = math.radians(f.get('cant', 0))
            for sgn in ((1, -1) if f['x'] != 0 else (1,)):
                bx, bz = f['x'] + math.sin(c) * f['h'] * 0.98, f.get('z', top * 0.6) + math.cos(c) * f['h'] * 0.98
                parts.append(prim('cube', mm['accent'], loc=(sgn * bx, f['y'] - f['sweep'] - f['tipC'] * 0.5, bz),
                                  rot=(0, sgn * c, 0), scale=(0.04, f['tipC'] * 0.45, 0.04), bevel=0.015))
    cp = spec['canopy']
    parts += canopy(mm, cp['y'], top * cp.get('zf', 0.62) + 0.12, cp['len'], cp['w'], cp['h'])
    for nz in spec['nozzles']:
        parts += nozzle(mm, nz[0], -L / 2 + 0.25, nz[1], nz[2])
    for it in spec.get('intakes', []):
        x = it['x']
        for sgn in ((1, -1) if x != 0 else (1,)):
            parts += intake(mm, sgn * x, it['y'], it['z'], it['w'], it['h'], it['len'])
    for ms in spec.get('missiles', []):
        for sgn in (1, -1):
            parts += missile(mm, sgn * ms[0], ms[1], ms[2])
    # pitot + nose cone tip
    parts.append(prim('cyl', mm['dark'], loc=(0, L / 2 + 0.35, -fz.get('droop', 0.22) * R), rot=(math.pi / 2, 0, 0), radius=0.03, depth=0.9, vertices=10))
    # dorsal accents
    if spec.get('spineGlow'):
        parts.append(tube([(0, L * 0.18, top * 1.02 + 0.02), (0, -L * 0.05, top * 1.06), (0, -L * 0.36, top * 0.9)], 0.04, mm['accent'], 'spine'))
    # panel strip under the cockpit (trim band)
    parts.append(prim('cube', mm['trim'], loc=(0, cp['y'] - cp['len'] * 1.05, top * 0.98), scale=(R * ws * 0.35, 0.05, 0.08), bevel=0.02))
    # antenna blade
    parts.append(prim('cube', mm['dark'], loc=(0, -L * 0.05, top * 1.05 + 0.15), scale=(0.02, 0.18, 0.18), bevel=0.01))
    join(parts, spec['id'])
    export(spec['id'])


PLANES = [
    dict(id='sparrow', L=12.0, R=0.78, fus=dict(ws=1.0, hs=1.05, tailR=0.6),
         wings=[dict(root=(0, 0.3, -0.3), span=4.9, rootC=3.0, tipC=1.4, sweep=0.7, dih=0.05, tipGlow=False),
                dict(root=(0, -3.9, 0.15), span=2.1, rootC=1.6, tipC=0.75, sweep=0.7)],
         fins=[dict(x=0, y=-3.3, h=2.3, rootC=2.4, tipC=1.0, sweep=1.4)],
         canopy=dict(y=2.0, len=2.3, w=0.58, h=0.62), nozzles=[(0, 0, 0.42)],
         intakes=[dict(x=0.82, y=0.9, z=0.05, w=0.28, h=0.42, len=1.1)],
         missiles=[(3.4, -0.4, -0.55)]),
    dict(id='kestrel', L=14.0, R=0.85, fus=dict(ws=1.05, hs=1.0, spine=0.12),
         wings=[dict(root=(0, 0.6, -0.15), span=5.1, rootC=4.2, tipC=1.2, sweep=2.9, dih=-0.02),
                dict(root=(0, -4.2, 0.1), span=2.4, rootC=2.0, tipC=0.7, sweep=1.4)],
         fins=[dict(x=0, y=-3.4, h=2.7, rootC=3.0, tipC=1.0, sweep=2.0)],
         canopy=dict(y=3.1, len=2.0, w=0.55, h=0.6), nozzles=[(0, 0, 0.46)],
         intakes=[dict(x=0.95, y=1.4, z=-0.05, w=0.34, h=0.5, len=1.6)],
         missiles=[(3.0, -1.3, -0.45), (4.6, -2.4, -0.4)]),
    dict(id='viper', L=15.0, R=0.9, fus=dict(ws=1.0, hs=1.0, spine=0.1, tn=0.38),
         wings=[dict(root=(0, 2.2, -0.2), span=5.0, rootC=8.2, tipC=0.6, sweep=6.6, thick=0.045, tipGlow=True),
                dict(root=(0, 4.7, 0.15), span=2.0, rootC=1.6, tipC=0.55, sweep=1.0, thick=0.05)],
         fins=[dict(x=0, y=-2.6, h=3.0, rootC=4.0, tipC=0.9, sweep=3.0)],
         canopy=dict(y=3.6, len=2.0, w=0.55, h=0.62), nozzles=[(0, 0, 0.5)],
         intakes=[dict(x=1.0, y=1.4, z=-0.2, w=0.35, h=0.55, len=1.8)],
         missiles=[(2.4, -1.5, -0.55), (3.7, -2.4, -0.5)]),
    dict(id='falcon', L=15.2, R=0.88, fus=dict(ws=1.0, hs=1.05, spine=0.18),
         wings=[dict(root=(0, 0.6, -0.12), span=5.0, rootC=4.4, tipC=1.2, sweep=3.3),
                dict(root=(0, 3.4, -0.05), span=1.25, rootC=3.0, tipC=0.25, sweep=2.6, thick=0.04),
                dict(root=(0, -4.5, -0.05), span=2.7, rootC=2.2, tipC=0.8, sweep=1.6, dih=-0.12)],
         fins=[dict(x=0, y=-3.3, h=3.0, rootC=3.4, tipC=1.1, sweep=2.4)],
         canopy=dict(y=3.4, len=2.3, w=0.56, h=0.7, zf=0.66), nozzles=[(0, 0, 0.5)],
         intakes=[dict(x=0, y=1.6, z=-0.95, w=0.55, h=0.38, len=2.0)],
         missiles=[(3.3, -1.6, -0.45), (5.0, -2.9, -0.35)]),
    dict(id='wraith', L=16.0, R=0.95, fus=dict(ws=1.15, hs=0.95, n=2.8, spine=0.1),
         wings=[dict(root=(0, -0.9, -0.1), span=5.4, rootC=4.6, tipC=1.8, sweep=-1.9, thick=0.05, glow=True),
                dict(root=(0, 4.4, 0.2), span=2.2, rootC=1.8, tipC=0.6, sweep=1.0, thick=0.05)],
         fins=[dict(x=0.75, y=-4.0, h=2.6, rootC=2.8, tipC=0.9, sweep=1.8, cant=16, glow=True)],
         canopy=dict(y=3.8, len=2.1, w=0.58, h=0.62), nozzles=[(0.52, 0, 0.42), (-0.52, 0, 0.42)],
         intakes=[dict(x=1.15, y=1.8, z=-0.1, w=0.35, h=0.55, len=2.0)],
         missiles=[(3.2, -2.0, -0.5), (4.6, -2.4, -0.45)], spineGlow=True),
    dict(id='spectre', L=16.4, R=1.0, fus=dict(ws=1.5, hs=0.78, n=4.0, belly=0.7, spine=0.08, tn=0.36),
         wings=[dict(root=(0, 1.2, 0.0), span=5.6, rootC=7.0, tipC=1.3, sweep=5.0, thick=0.04, glow=True),
                dict(root=(0, -4.6, 0.0), span=2.9, rootC=2.4, tipC=0.8, sweep=1.9, thick=0.04)],
         fins=[dict(x=1.05, y=-3.4, h=2.5, rootC=3.0, tipC=1.0, sweep=2.0, cant=26, glow=True)],
         canopy=dict(y=4.0, len=2.3, w=0.6, h=0.55, zf=0.75), nozzles=[(0.62, 0, 0.42), (-0.62, 0, 0.42)],
         intakes=[dict(x=1.45, y=2.0, z=0.0, w=0.32, h=0.42, len=2.4)],
         missiles=[], spineGlow=True),
    dict(id='celestia', L=11.0, R=1.15, fus=dict(ws=1.7, hs=0.6, n=3.0, tn=0.45, tt=0.6, tailR=0.35, spine=0.25, droop=0.05),
         wings=[dict(root=(0, 4.4, 0.0), span=7.8, rootC=9.6, tipC=1.3, sweep=7.4, thick=0.09, glow=True, tipGlow=True)],
         fins=[dict(x=2.2, y=-2.6, h=1.4, rootC=1.8, tipC=0.7, sweep=1.0, cant=38, glow=True)],
         canopy=dict(y=2.1, len=2.0, w=0.62, h=0.5, zf=0.9), nozzles=[(0.75, 0.05, 0.4), (-0.75, 0.05, 0.4)],
         missiles=[], spineGlow=True),
    dict(id='nova', L=17.0, R=0.95, fus=dict(ws=1.1, hs=0.95, n=2.6, spine=0.14, tn=0.4),
         wings=[dict(root=(0, 2.0, -0.15), span=3.2, rootC=8.4, tipC=3.6, sweep=4.4, thick=0.045, glow=True),
                dict(root=(3.2, -2.4, -0.15), span=3.4, rootC=3.6, tipC=0.7, sweep=2.6, thick=0.04, glow=True, tipGlow=True),
                dict(root=(0, 5.2, 0.2), span=2.1, rootC=1.7, tipC=0.5, sweep=1.1, thick=0.05)],
         fins=[dict(x=0.8, y=-4.4, h=2.8, rootC=3.0, tipC=0.9, sweep=2.2, cant=20, glow=True)],
         canopy=dict(y=4.5, len=2.2, w=0.56, h=0.6), nozzles=[(0.5, 0, 0.44), (-0.5, 0, 0.44)],
         intakes=[dict(x=1.1, y=2.0, z=-0.25, w=0.33, h=0.5, len=2.2)],
         missiles=[(2.6, -1.0, -0.5), (4.2, -3.2, -0.45)], spineGlow=True),
]


# ---------------------------------------------------------------- drone
def build_drone():
    reset()
    mm = M()
    parts = [prim('cube', mm['dark'], scale=(0.26, 0.32, 0.07), bevel=0.05),
             prim('sphere', mm['paint'], loc=(0, 0.02, 0.06), scale=(0.22, 0.28, 0.09), segments=32, ring_count=16, ang=80)]
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        ex, ey = math.cos(a) * 0.5, math.sin(a) * 0.5
        parts.append(tube([(math.cos(a) * 0.12, math.sin(a) * 0.12, 0.0), (ex, ey, 0.03)], 0.022, mm['paint'], 'arm'))
        parts.append(prim('cyl', mm['trim'], loc=(ex, ey, 0.06), radius=0.045, depth=0.08, vertices=20))
        parts.append(prim('torus', mm['dark'], loc=(ex, ey, 0.09), major_radius=0.22, minor_radius=0.012, major_segments=40, minor_segments=6))
        parts.append(prim('torus', mm['accent'], loc=(ex, ey, 0.075), major_radius=0.22, minor_radius=0.006, major_segments=40, minor_segments=6))
    parts.append(prim('sphere', mm['dark'], loc=(0, 0.26, -0.08), radius=0.07, segments=24, ring_count=12, ang=80))
    parts.append(prim('cyl', mm['accent'], loc=(0, 0.325, -0.08), rot=(math.pi / 2, 0, 0), radius=0.035, depth=0.02, vertices=24))
    parts.append(prim('cube', mm['accent'], loc=(0, -0.33, 0.0), scale=(0.12, 0.01, 0.015), bevel=0.005))
    for sgn in (1, -1):
        parts.append(tube([(sgn * 0.12, 0.18, -0.06), (sgn * 0.16, 0.16, -0.2), (sgn * 0.16, -0.16, -0.2), (sgn * 0.12, -0.18, -0.06)], 0.012, mm['trim'], 'skid'))
    join(parts, 'DroneBody')
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        ex, ey = math.cos(a) * 0.5, math.sin(a) * 0.5
        b1 = prim('cube', mm['paint'], loc=(ex, ey, 0.115), scale=(0.2, 0.022, 0.004), bevel=0.003)
        b2 = prim('cube', mm['paint'], loc=(ex, ey, 0.115), rot=(0, 0, math.pi / 2), scale=(0.2, 0.022, 0.004), bevel=0.003)
        hub = prim('cyl', mm['trim'], loc=(ex, ey, 0.115), radius=0.02, depth=0.02, vertices=12)
        r = join([b1, b2, hub], 'Rotor%d' % k)
        # put the rotor origin at its hub so the game can spin it in place
        me = r.data
        for v in me.vertices:
            v.co.x -= ex
            v.co.y -= ey
        r.location = (ex, ey, 0)
    export('drone')


# ---------------------------------------------------------------- crate
def build_crate():
    reset()
    mm = M()
    parts = [prim('cube', mm['dark'], scale=(0.5, 0.5, 0.36), loc=(0, 0, 0.36), bevel=0.04)]
    for sx, sy, rz in ((1, 0, 0), (-1, 0, 0), (0, 1, math.pi / 2), (0, -1, math.pi / 2)):
        parts.append(prim('cube', mm['paint'], loc=(sx * 0.505, sy * 0.505, 0.34), rot=(0, 0, rz), scale=(0.01, 0.36, 0.24), bevel=0.008))
        parts.append(prim('cube', mm['accent'], loc=(sx * 0.52, sy * 0.52, 0.34), rot=(0, 0, rz), scale=(0.006, 0.2, 0.012), bevel=0.003))
    for cx in (1, -1):
        for cy in (1, -1):
            parts.append(prim('cube', mm['trim'], loc=(cx * 0.48, cy * 0.48, 0.36), scale=(0.06, 0.06, 0.37), bevel=0.02))
    parts.append(prim('torus', mm['accent'], loc=(0, 0, 0.72), major_radius=0.5, minor_radius=0.012, major_segments=4, minor_segments=6, rot=(0, 0, math.pi / 4)))
    join(parts, 'CrateBody')
    lid = [prim('cube', mm['trim'], loc=(0, 0, 0.0), scale=(0.53, 0.53, 0.07), bevel=0.03),
           prim('cube', mm['paint'], loc=(0, 0, 0.07), scale=(0.4, 0.4, 0.02), bevel=0.02),
           prim('torus', mm['accent'], loc=(0, 0, 0.095), major_radius=0.18, minor_radius=0.015, major_segments=48, minor_segments=8),
           prim('cube', mm['accent'], loc=(0, 0, 0.095), scale=(0.02, 0.12, 0.012), bevel=0.005)]
    l = join(lid, 'Lid')
    l.location = (0, 0, 0.79)
    export('crate')


for p in PLANES:
    build_plane(p)
build_drone()
build_crate()
print('ALL MODELS DONE')
