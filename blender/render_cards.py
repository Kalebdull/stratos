"""Studio portraits of every aircraft (Cycles, transparent background) for the UI.
   /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/render_cards.py"""
import bpy, os, math
from mathutils import Vector
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
IDS = ['sparrow', 'kestrel', 'viper', 'falcon', 'wraith', 'spectre', 'celestia', 'nova']
PAINT = {'sparrow': (0.93, 0.94, 0.96), 'kestrel': (0.55, 0.6, 0.68), 'viper': (0.2, 0.4, 0.85), 'falcon': (0.85, 0.2, 0.25),
         'wraith': (0.15, 0.75, 0.7), 'spectre': (0.08, 0.08, 0.1), 'celestia': (0.97, 0.97, 0.99), 'nova': (0.25, 0.12, 0.45)}
ACCENT = {'sparrow': (0.5, 0.85, 1), 'kestrel': (0.6, 0.9, 1), 'viper': (0.5, 0.8, 1), 'falcon': (1, 0.55, 0.5),
          'wraith': (0.85, 0.4, 1), 'spectre': (1, 0.8, 0.4), 'celestia': (0.5, 0.95, 1), 'nova': (0.3, 0.9, 1)}

def principled(m):
    return m.node_tree.nodes.get('Principled BSDF')

def area(name, loc, color, power, size):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = color; l.size = size
    o = bpy.data.objects.new(name, l); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

for ac in IDS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('CPU fallback', e)
    sc.cycles.samples = 64; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.42, 0.55, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', ac + '.glb'))
    for m in bpy.data.materials:
        b = principled(m)
        if not b: continue
        n = m.name.split('.')[0]
        if n == 'Paint': b.inputs['Base Color'].default_value = (*PAINT[ac], 1); b.inputs['Roughness'].default_value = 0.28; b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.05; b.inputs['Metallic'].default_value = 0.25
        if n == 'Glass': b.inputs['Base Color'].default_value = (0.03, 0.05, 0.1, 1); b.inputs['Roughness'].default_value = 0.0; b.inputs['Coat Weight'].default_value = 1.0
        if n in ('GlowAccent',): b.inputs['Emission Color'].default_value = (*ACCENT[ac], 1); b.inputs['Emission Strength'].default_value = 8
        if n == 'GlowEngine': b.inputs['Emission Color'].default_value = (1, 0.55, 0.25, 1); b.inputs['Emission Strength'].default_value = 10
    meshes = [o for o in sc.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    ctr = sum(pts, Vector()) / len(pts); size = max((p - ctr).length for p in pts)
    area('key', (6, -8, 12), (1, 0.97, 0.94), 2600, 8)
    area('pink', (-12, 4, 4), (1, 0.62, 0.8), 1500, 6)
    area('sky', (12, 8, 3), (0.6, 0.85, 1), 1700, 6)
    area('under', (0, 0, -9), (0.75, 0.7, 1), 400, 10)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 70
    d = Vector((1.05, 1.1, 0.62)).normalized() * size * 3.35  # front three-quarter (nose is +Y in Blender)
    cam.location = ctr + d
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(ROOT, 'public', 'renders', ac + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', ac)
print('CARDS DONE')
