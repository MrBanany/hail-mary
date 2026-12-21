"""Rendert den Hintergrund (Gasplanet, Nebel) in Blender und schreibt public/hintergrund.mjs.
  blender --background --factory-startup --python modelle/hintergrund.py
"""
import base64, math
from pathlib import Path
import bpy

HIER = Path(__file__).resolve().parent
ZIEL = HIER.parent / "sidecars/hail-mary/public/hintergrund.mjs"
bpy.ops.wm.read_factory_settings(use_empty=True)
sz = bpy.context.scene
lin = lambda h: tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)


def knoten(baum, typ, **werte):
    n = baum.nodes.new(typ)
    for k, v in werte.items():
        if hasattr(n, k):
            setattr(n, k, v)
        else:
            n.inputs[k.replace("_", " ")].default_value = v
    return n


def rampe(baum, stufen):
    r = knoten(baum, "ShaderNodeValToRGB")
    e = r.color_ramp.elements
    while len(e) < len(stufen):
        e.new(0.5)
    for el, (p, f) in zip(e, stufen):
        el.position, el.color = p, lin(f)
    return r


# Weltall: fast schwarz, voller feiner Sterne, mit Staubwolken in Goldbraun und Blaugrün
w = bpy.data.worlds.new("All")
sz.world = w
w.use_nodes = True
b = w.node_tree
b.nodes.clear()
co = knoten(b, "ShaderNodeTexCoord")
ma = knoten(b, "ShaderNodeMapping")
ma.inputs["Scale"].default_value = (1.6, 3.4, 1)
ma.inputs["Rotation"].default_value = (0, 0, 0.45)
no = knoten(b, "ShaderNodeTexNoise", Scale=1.5, Detail=7.0, Roughness=0.6, Distortion=0.9)
ra = rampe(b, [(0.30, "0a141a"), (0.44, "090b13"), (0.55, "120f17"), (0.66, "2f2119"), (0.78, "553823"), (0.9, "7a5230")])
bg = knoten(b, "ShaderNodeBackground")
aus = knoten(b, "ShaderNodeOutputWorld")
for x, y in ((co.outputs["Window"], ma.inputs[0]), (ma.outputs[0], no.inputs["Vector"]), (no.outputs[0], ra.inputs[0]), (ra.outputs[0], bg.inputs[0]), (bg.outputs[0], aus.inputs[0])):
    b.links.new(x, y)

# Sterne: drei Lagen Punkte, viele feine und wenige helle, einzelne orange oder blau
summe = ra.outputs[0]
for menge, radius, kraft in ((150, 0.13, 1.6), (75, 0.085, 2.6), (24, 0.04, 5.0)):
    ms = knoten(b, "ShaderNodeMapping")
    ms.inputs["Scale"].default_value = (1.6, 1, 1)
    vo = knoten(b, "ShaderNodeTexVoronoi", Scale=menge)
    fl = knoten(b, "ShaderNodeMapRange")
    fl.inputs["From Min"].default_value, fl.inputs["From Max"].default_value = radius * 0.35, radius
    fl.inputs["To Min"].default_value, fl.inputs["To Max"].default_value = 1, 0
    se = knoten(b, "ShaderNodeSeparateColor")
    he = knoten(b, "ShaderNodeMath", operation="POWER")
    he.inputs[1].default_value = 3.0
    ml = knoten(b, "ShaderNodeMath", operation="MULTIPLY")
    kr = knoten(b, "ShaderNodeMath", operation="MULTIPLY")
    kr.inputs[1].default_value = kraft
    fa = rampe(b, [(0.0, "ffb27a"), (0.25, "ffe6cc"), (0.7, "ffffff"), (1.0, "a9cbff")])
    mi = knoten(b, "ShaderNodeMixRGB", blend_type="ADD")
    mf = knoten(b, "ShaderNodeMixRGB", blend_type="MULTIPLY")
    mf.inputs[0].default_value = mi.inputs[0].default_value = 1
    for x, y in ((co.outputs["Window"], ms.inputs[0]), (ms.outputs[0], vo.inputs["Vector"]), (vo.outputs["Distance"], fl.inputs[0]), (vo.outputs["Color"], se.inputs[0]),
                 (se.outputs[0], he.inputs[0]), (fl.outputs[0], ml.inputs[0]), (he.outputs[0], ml.inputs[1]), (ml.outputs[0], kr.inputs[0]), (se.outputs[1], fa.inputs[0]),
                 (fa.outputs[0], mf.inputs[1]), (kr.outputs[0], mf.inputs[2]), (summe, mi.inputs[1]), (mf.outputs[0], mi.inputs[2])):
        b.links.new(x, y)
    summe = mi.outputs[0]
b.links.new(summe, bg.inputs[0])


def kugel(radius, ort, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=radius, location=ort)
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    o.visible_shadow = False
    return o


# Gasplanet: verwirbelte Bänder in gedämpftem Grün mit Ocker
mat = bpy.data.materials.new("Planet")
mat.use_nodes = True
b = mat.node_tree
b.nodes.clear()
co = knoten(b, "ShaderNodeTexCoord")
n1 = knoten(b, "ShaderNodeTexNoise", Scale=1.7, Detail=5.0, Distortion=1.6)
m1 = knoten(b, "ShaderNodeMixRGB", blend_type="LINEAR_LIGHT")
m1.inputs[0].default_value = 0.3
ma = knoten(b, "ShaderNodeMapping")
ma.inputs["Scale"].default_value = (0.5, 0.5, 4.2)
n2 = knoten(b, "ShaderNodeTexNoise", Scale=1.5, Detail=10.0, Roughness=0.62, Distortion=1.1)
ra = rampe(b, [(0.26, "12302f"), (0.40, "2f6a52"), (0.50, "6fa06a"), (0.57, "c3b26c"), (0.64, "b9763f"), (0.72, "5a4a34"), (0.82, "1f4a42")])
di = knoten(b, "ShaderNodeBsdfDiffuse")
aus = knoten(b, "ShaderNodeOutputMaterial")
for x, y in ((co.outputs["Object"], n1.inputs["Vector"]), (co.outputs["Object"], m1.inputs[1]), (n1.outputs[1], m1.inputs[2]), (m1.outputs[0], ma.inputs[0]),
             (ma.outputs[0], n2.inputs["Vector"]), (n2.outputs[0], ra.inputs[0]), (ra.outputs[0], di.inputs[0]), (di.outputs[0], aus.inputs[0])):
    b.links.new(x, y)
planet = kugel(3.0, (2.3, 0, -3.0), mat)
planet.rotation_euler = (0.35, 0.42, 0.6)

# Dünne Atmosphäre: leuchtet nur am Rand
mat = bpy.data.materials.new("Luft")
mat.use_nodes = True
b = mat.node_tree
b.nodes.clear()
lw = knoten(b, "ShaderNodeLayerWeight", Blend=0.5)
ra = rampe(b, [(0.0, "000000"), (0.55, "000000"), (0.86, "6fb39a"), (1.0, "000000")])
di = knoten(b, "ShaderNodeBsdfDiffuse")
tr = knoten(b, "ShaderNodeBsdfTransparent")
ad = knoten(b, "ShaderNodeAddShader")
aus = knoten(b, "ShaderNodeOutputMaterial")
for x, y in ((lw.outputs["Facing"], ra.inputs[0]), (ra.outputs[0], di.inputs[0]), (di.outputs[0], ad.inputs[0]), (tr.outputs[0], ad.inputs[1]), (ad.outputs[0], aus.inputs[0])):
    b.links.new(x, y)
kugel(3.09, (2.3, 0, -3.0), mat)

l = bpy.data.lights.new("Sonne", "SUN")
l.energy, l.color, l.angle = 1.15, (1.0, 0.93, 0.8), 0.05
o = bpy.data.objects.new("Sonne", l)
o.rotation_euler = (math.radians(38), math.radians(52), 0)
sz.collection.objects.link(o)

cam = bpy.data.cameras.new("c")
cam.type, cam.ortho_scale = "ORTHO", 8.0
o = bpy.data.objects.new("c", cam)
o.location, o.rotation_euler = (0, -20, 0), (math.pi / 2, 0, 0)
sz.collection.objects.link(o)
sz.camera = o
sz.render.engine = "CYCLES"
sz.cycles.samples = 48
sz.render.resolution_x, sz.render.resolution_y = 1920, 1200
sz.view_settings.view_transform = "Standard"
sz.render.image_settings.file_format = "JPEG"
sz.render.image_settings.quality = 82
bild = HIER / "vorschau" / "hintergrund.jpg"
sz.render.filepath = str(bild)
bpy.ops.render.render(write_still=True)
ZIEL.write_text("// Erzeugt von modelle/hintergrund.py in Blender.\nexport const HINTERGRUND = 'data:image/jpeg;base64," + base64.b64encode(bild.read_bytes()).decode() + "';\n", encoding="utf-8", newline="\n")
print("Bild:", bild.stat().st_size // 1024, "KB")
