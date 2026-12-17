# python3 bl_render.py EP [shot ...]   env: BS (samples, default 10), BW (width, default 540)
import bpy, sys, os, json, math, time
from mathutils import Vector
EP = int(sys.argv[1]); ONLY = [int(x) for x in sys.argv[2:]]
TAG = '%02d' % EP; D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bl', 'ep' + TAG)
OUT = os.path.join(D, 'fr'); os.makedirs(OUT, exist_ok=True)
META = json.load(open(os.path.join(D, 'meta.json')))
SAMPLES = int(os.environ.get('BS', 3)); BW = int(os.environ.get('BW', 540)); BH = BW * 16 // 9

def hex2rgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

SKY = {'day': ('#cfeaff', '#3d9cff', 1.0), 'sunset': ('#ffb07a', '#5a4fc8', 0.8), 'night': ('#26346a', '#070b24', 0.35)}

def setup_world(sh):
    w = bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; N = nt.nodes; Lk = nt.links; N.clear()
    out = N.new('ShaderNodeOutputWorld'); bgc = N.new('ShaderNodeBackground'); bgl = N.new('ShaderNodeBackground')
    mix = N.new('ShaderNodeMixShader'); lp = N.new('ShaderNodeLightPath')
    Lk.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); Lk.new(bgl.outputs[0], mix.inputs[1]); Lk.new(bgc.outputs[0], mix.inputs[2]); Lk.new(mix.outputs[0], out.inputs[0])
    if sh['mode'] in SKY:
        hz, zen, amb = SKY[sh['mode']]
        tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); ramp = N.new('ShaderNodeValToRGB')
        Lk.new(tc.outputs['Generated'], sep.inputs[0]); Lk.new(sep.outputs['Z'], ramp.inputs[0])
        ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[0].color = (*hex2rgb(hz), 1)
        ramp.color_ramp.elements[1].position = 0.55; ramp.color_ramp.elements[1].color = (*hex2rgb(zen), 1)
        Lk.new(ramp.outputs[0], bgc.inputs[0]); bgc.inputs[1].default_value = 1.0
        hemi = next((l for l in sh['lights'] if l['type'] == 'HemisphereLight'), None)
        bgl.inputs[0].default_value = (*hex2rgb(hemi['color'] if hemi else hz), 1); bgl.inputs[1].default_value = amb * 0.9
    else:
        c = hex2rgb(sh['bg'] or '#ffffff')
        bgc.inputs[0].default_value = (*c, 1); bgc.inputs[1].default_value = 1.0
        bgl.inputs[0].default_value = (1, 0.97, 0.92, 1); bgl.inputs[1].default_value = 0.55 if sh.get('bg') != '#140a20' else 0.15

def add_lights(sh):
    for l in sh['lights']:
        if l['type'] == 'HemisphereLight' or l['intensity'] <= 0 or not l.get('vis', True): continue
        p = Vector((l['pos'][0], -l['pos'][2], l['pos'][1]))  # three (x,y,z) -> blender (x,-z,y)
        if l['type'] == 'DirectionalLight':
            ld = bpy.data.lights.new('sun', 'SUN'); ld.energy = l['intensity'] * 1.5; ld.angle = math.radians(4)
            o = bpy.data.objects.new('sun', ld); t = Vector((l['target'][0], -l['target'][2], l['target'][1]))
            o.rotation_euler = (p - t).to_track_quat('Z', 'Y').to_euler()
        elif l['type'] == 'PointLight':
            ld = bpy.data.lights.new('pt', 'POINT'); ld.energy = l['intensity'] * 22; ld.shadow_soft_size = 0.6
            o = bpy.data.objects.new('pt', ld); o.location = p
        elif l['type'] == 'SpotLight':
            ld = bpy.data.lights.new('sp', 'SPOT'); ld.energy = l['intensity'] * 22; ld.spot_size = l['angle'] * 2; ld.spot_blend = l['penumbra']
            o = bpy.data.objects.new('sp', ld); o.location = p; t = Vector((l['target'][0], -l['target'][2], l['target'][1]))
            o.rotation_euler = (p - t).to_track_quat('Z', 'Y').to_euler()
        else: continue
        ld.color = hex2rgb(l['color']); bpy.context.scene.collection.objects.link(o)

def setup_render(sc):
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.05
    sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.denoising_quality = 'FAST'; sc.cycles.denoising_prefilter = 'FAST'
    sc.cycles.max_bounces = 3; sc.cycles.diffuse_bounces = 2; sc.cycles.glossy_bounces = 1; sc.cycles.transmission_bounces = 2
    sc.cycles.transparent_max_bounces = 24; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 4
    sc.render.use_persistent_data = True
    sc.render.resolution_x = BW; sc.render.resolution_y = BH; sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0.15
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 94
    sc.render.fps = 24

for i, sh in enumerate(META['shots']):
    if ONLY and i not in ONLY: continue
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; setup_render(sc)
    bpy.ops.import_scene.gltf(filepath=os.path.join(D, sh['file']))
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT': bpy.data.objects.remove(o)
    camo = bpy.data.objects['SHOTCAM']; sc.camera = camo
    camo.data.sensor_fit = 'VERTICAL'; camo.data.angle_y = math.radians(sh['fov']); camo.data.clip_start = 0.1; camo.data.clip_end = 1500
    setup_world(sh); add_lights(sh)
    n = sh['f1'] - sh['f0'] + 1
    print('shot', i, 'import+setup %.1fs' % (time.time() - t0), 'frames', n, flush=True)
    KS = [int(x) for x in os.environ['KS'].split(',')] if os.environ.get('KS') else range(n)
    for k in KS:
        g = sh['f0'] + k; fp = os.path.join(OUT, 'f%05d.jpg' % g)
        if os.path.exists(fp) and not os.environ.get('FORCE'): continue
        sc.frame_set(k); sc.render.use_file_extension = False; sc.render.filepath = fp + '.part.jpg'
        tt = time.time(); bpy.ops.render.render(write_still=True); os.replace(fp + '.part.jpg', fp)
        if k % 12 == 0 or os.environ.get('KS'): print('  frame', g, '%.1fs' % (time.time() - tt), flush=True)
    print('shot', i, 'done %.0fs' % (time.time() - t0), flush=True)
