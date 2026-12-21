"""Rendert Nebel und Sterne, dazu die Landkarten von Planet und Wolken, und schreibt public/hintergrund.mjs.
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
VORSCHAU = HIER / "vorschau"
VORSCHAU.mkdir(exist_ok=True)
zeilen = []


def rendere(name, breite, hoehe, guete, grau=False):
    sz.render.resolution_x, sz.render.resolution_y = breite, hoehe
    sz.render.image_settings.quality = guete
    sz.render.image_settings.color_mode = "BW" if grau else "RGB"
    bild = VORSCHAU / f"{name.lower()}.jpg"
    sz.render.filepath = str(bild)
    bpy.ops.render.render(write_still=True)
    zeilen.append(f"export const {name} = 'data:image/jpeg;base64,{base64.b64encode(bild.read_bytes()).decode()}';\n")
    print(name, bild.stat().st_size // 1024, "KB")


rendere("HINTERGRUND", 1920, 1200, 80)

# Landkarten: eine Panorama-Kamera mitten in einer Kugel, deren Farbe nahtlos im Raum entsteht
cam.type = "PANO"
for ziel in (cam, getattr(cam, "cycles", None)):
    if hasattr(ziel, "panorama_type"):
        ziel.panorama_type = "EQUIRECTANGULAR"
        break
o.location = (0, 0, 0)
sz.cycles.samples = 12
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=1)
kugel = bpy.context.object


def karte(name, streckung, masstab, verzerrung, stufen, *groesse):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = mat.node_tree
    b.nodes.clear()
    co = knoten(b, "ShaderNodeTexCoord")
    n1 = knoten(b, "ShaderNodeTexNoise", Scale=2.1, Detail=4.0, Distortion=1.4)
    m1 = knoten(b, "ShaderNodeMixRGB", blend_type="LINEAR_LIGHT")
    m1.inputs[0].default_value = verzerrung
    ma = knoten(b, "ShaderNodeMapping")
    ma.inputs["Scale"].default_value = streckung
    n2 = knoten(b, "ShaderNodeTexNoise", Scale=masstab, Detail=12.0, Roughness=0.6, Distortion=1.0)
    ra = rampe(b, stufen)
    em = knoten(b, "ShaderNodeEmission")
    aus = knoten(b, "ShaderNodeOutputMaterial")
    for x, y in ((co.outputs["Object"], n1.inputs["Vector"]), (co.outputs["Object"], m1.inputs[1]), (n1.outputs[1], m1.inputs[2]), (m1.outputs[0], ma.inputs[0]),
                 (ma.outputs[0], n2.inputs["Vector"]), (n2.outputs[0], ra.inputs[0]), (ra.outputs[0], em.inputs[0]), (em.outputs[0], aus.inputs[0])):
        b.links.new(x, y)
    kugel.data.materials.clear()
    kugel.data.materials.append(mat)
    rendere(name, *groesse)


# Verwirbelte Bänder: tiefes Petrol, Jadegrün, Creme und ein wenig Ocker
karte("PLANET", (0.7, 0.7, 4.6), 1.5, 0.26, [(0.24, "0c2a35"), (0.37, "17504f"), (0.46, "3a8a6c"), (0.53, "8cbf8e"), (0.58, "ece2b8"), (0.63, "c98d55"), (0.70, "4c7a5c"), (0.82, "123a40")], 2560, 1280, 84)
karte("WOLKEN", (1.0, 1.0, 2.6), 2.6, 0.32, [(0.46, "000000"), (0.60, "9a9a9a"), (0.72, "ffffff")], 1536, 768, 80, True)
ZIEL.write_text("// Erzeugt von modelle/hintergrund.py in Blender.\n" + "".join(zeilen), encoding="utf-8", newline="\n")
