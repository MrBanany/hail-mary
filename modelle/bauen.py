"""Baut alle 3D-Modelle des Schiffs in Blender und schreibt sie als public/modelle.mjs.

Aufruf (Blender muss nicht offen sein):
  blender --background --factory-startup --python modelle/bauen.py
Alles ist selbst modelliert, ohne fremde Modelle oder Bilder.
"""
import base64, math, random, struct
from pathlib import Path
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

HIER = Path(__file__).resolve().parent
ZIEL = HIER.parent / "sidecars/hail-mary/public/modelle.mjs"
TAU = math.tau


class Teil:
    """Sammelt Flächen mit Farbe. Blender-Achsen: Z ist oben."""

    def __init__(self):
        self.flaechen = []  # (punkte, farbe)

    def dazu(self, bm, farbe, matrix=Matrix(), streuung=0.06, kante=1.0, rnd=random):
        bm.normal_update()
        for f in bm.faces:
            hell = 1 + rnd.uniform(-streuung, streuung)
            if f.tag:  # Fasen: abgewetzte, hellere Kanten
                hell *= kante
            self.flaechen.append(([matrix @ v.co for v in f.verts], [c * hell for c in farbe]))
        bm.free()

    def dreiecke(self):
        for punkte, farbe in self.flaechen:
            for i in range(1, len(punkte) - 1):
                yield punkte[0], punkte[i], punkte[i + 1], farbe

    def schatten(self, weite=0.35, staerke=0.65, strahlen=24):
        """Verdunkelt Flächen in Ritzen, damit die Form auch ohne Echtzeit-Schatten lesbar ist."""
        punkte, polys = [], []
        for p, _ in self.flaechen:
            polys.append(list(range(len(punkte), len(punkte) + len(p))))
            punkte.extend(p)
        baum = BVHTree.FromPolygons(punkte, polys)
        rnd = random.Random(5)
        richt = []
        while len(richt) < strahlen:
            v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
            if 0.1 < v.length < 1:
                richt.append(v.normalized())
        neu = []
        for p, farbe in self.flaechen:
            n = (p[1] - p[0]).cross(p[2] - p[0])
            if n.length < 1e-10:
                continue
            n.normalize()
            m = sum(p, Vector()) / len(p) + n * 0.004
            zu = sum(1 for r in richt if baum.ray_cast(m, r if r.dot(n) > 0 else -r, weite)[0] is not None)
            licht = 1 - staerke * zu / strahlen
            neu.append((p, [c * licht for c in farbe]))
        self.flaechen = neu


def fase(bm, breite):
    alte = set(bm.faces)
    erg = bmesh.ops.bevel(bm, geom=list(bm.edges), offset=breite, segments=1, affect="EDGES", clamp_overlap=True)
    for f in bm.faces:
        f.tag = False
    for f in erg["faces"]:
        f.tag = True


def brocken(rnd, radien, punkte=20, rau=0.16, fas=0.008, form=None):
    """Kantiger Stein: konvexe Hülle um gestreute Punkte, mit feiner Fase."""
    bm = bmesh.new()
    for i in range(punkte):
        z = 1 - 2 * (i + 0.5) / punkte
        w = i * 2.39996 + rnd.uniform(-0.35, 0.35)
        r = math.sqrt(1 - z * z)
        v = Vector((r * math.cos(w), r * math.sin(w), z)) * rnd.uniform(1 - rau, 1 + rau)
        v = Vector((v.x * radien[0], v.y * radien[1], v.z * radien[2]))
        bm.verts.new(form(v) if form else v)
    erg = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in erg["geom_interior"] if isinstance(v, bmesh.types.BMVert)], context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=0.42, verts=bm.verts, edges=bm.edges)
    if fas:
        fase(bm, fas)
    return bm


def ort(x=0, y=0, z=0, rx=0, ry=0, rz=0):
    return Matrix.Translation((x, y, z)) @ Euler((rx, ry, rz)).to_matrix().to_4x4()


# --------------------------------------------------------------------------- Steinwesen
HELL, MITTEL, DUNKEL = (0.72, 0.63, 0.53), (0.50, 0.42, 0.35), (0.27, 0.22, 0.19)


def wesen_koerper(rnd):
    t = Teil()
    t.dazu(brocken(rnd, (0.27, 0.27, 0.17), 26), DUNKEL, ort(0, 0, 0), kante=1.12, rnd=rnd)
    for i in range(5):
        w = i / 5 * TAU
        # Schulterblock über jedem Bein
        t.dazu(brocken(rnd, (0.13, 0.115, 0.11), 18), MITTEL, ort(0, 0, 0, rz=w) @ ort(0.27, 0, 0.01, ry=0.25), kante=1.15, rnd=rnd)
        # Zwei überlappende Panzerplatten zwischen den Beinen, wie Schieferschichten
        z = w + TAU / 10
        t.dazu(brocken(rnd, (0.17, 0.155, 0.05), 18, 0.14), HELL, ort(0, 0, 0, rz=z) @ ort(0.2, 0, 0.1, ry=0.62), kante=1.11, rnd=rnd)
        t.dazu(brocken(rnd, (0.12, 0.125, 0.04), 16, 0.14), MITTEL, ort(0, 0, 0, rz=z) @ ort(0.255, 0, -0.01, ry=1.05), kante=1.15, rnd=rnd)
        # Obere Schuppe über der Schulter
        t.dazu(brocken(rnd, (0.13, 0.1, 0.045), 16, 0.14), MITTEL, ort(0, 0, 0, rz=w) @ ort(0.17, 0, 0.165, ry=0.4), kante=1.15, rnd=rnd)
    # Kuppe aus drei verschobenen Schichten
    t.dazu(brocken(rnd, (0.175, 0.16, 0.05), 18, 0.12), HELL, ort(0.01, 0, 0.215, rx=0.06), kante=1.10, rnd=rnd)
    t.dazu(brocken(rnd, (0.115, 0.125, 0.045), 16, 0.12), MITTEL, ort(-0.025, 0.015, 0.262, ry=-0.1), kante=1.15, rnd=rnd)
    t.dazu(brocken(rnd, (0.06, 0.07, 0.035), 14, 0.12), HELL, ort(0.0, -0.015, 0.3, rx=0.15), kante=1.10, rnd=rnd)
    # Unterseite
    t.dazu(brocken(rnd, (0.2, 0.2, 0.09), 18), DUNKEL, ort(0, 0, -0.13), kante=1.15, rnd=rnd)
    # Insgesamt höher und wuchtiger
    t.flaechen = [([Vector((v.x * 1.12, v.y * 1.12, v.z * 1.42)) for v in q], f) for q, f in t.flaechen]
    t.schatten(0.26, 0.85)
    return t


def glied(rnd, r_unten, r_mitte, r_oben, farben, platten):
    """Beinsegment der Länge 1 entlang Z, von -0.5 bis 0.5, mit überlappenden Steinplatten."""
    t = Teil()

    def huelle(z):
        return r_unten + (r_mitte - r_unten) * min(1, (z + 0.5) * 2) if z < 0 else r_mitte + (r_oben - r_mitte) * z * 2

    bm = bmesh.new()
    for k in range(6):
        z = -0.5 + k / 5
        for i in range(6):
            w = i / 6 * TAU + k * 0.5
            r = huelle(z) * rnd.uniform(0.82, 1.05)
            bm.verts.new((r * math.cos(w), r * math.sin(w), z))
    erg = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in erg["geom_interior"] if isinstance(v, bmesh.types.BMVert)], context="VERTS")
    t.dazu(bm, farben[1], kante=1.2, rnd=rnd)
    for k in range(platten):
        z = -0.36 + 0.74 * k / max(1, platten - 1)
        w = k * 2.2 + rnd.uniform(-0.3, 0.3)
        r = huelle(z)
        t.dazu(
            brocken(rnd, (r * 0.42, r * 0.95, 0.2), 14, 0.14, 0.006), farben[0] if k % 2 else farben[2],
            ort(0, 0, z, rz=w) @ ort(r * 0.82, 0, 0, ry=0.1), kante=1.25, rnd=rnd)
    t.schatten(0.12, 0.6)
    return t


def wesen_hand(rnd):
    """Drei kräftige, zweigliedrige Finger. Außen ist -Y (wird in three.js zu +Z)."""
    t = Teil()
    t.dazu(brocken(rnd, (0.062, 0.06, 0.055), 16), MITTEL, ort(0, 0, 0.07), kante=1.3, rnd=rnd)
    for w in (-0.95, 0.0, 0.95):
        m = ort(0, 0, 0, rz=w)
        t.dazu(brocken(rnd, (0.036, 0.07, 0.034), 14), HELL, m @ ort(0, -0.075, 0.055, rx=0.35), kante=1.2, rnd=rnd)
        spitz = lambda v: Vector((v.x * (1 + v.y * 9), v.y, v.z * (1 + v.y * 9)))
        t.dazu(brocken(rnd, (0.03, 0.062, 0.03), 14, 0.08, 0.005, spitz), DUNKEL, m @ ort(0, -0.155, 0.012, rx=0.55), kante=1.4, rnd=rnd)
    t.flaechen = [([v * 1.3 for v in q], f) for q, f in t.flaechen]
    t.schatten(0.1, 0.6)
    return t


# --------------------------------------------------------------------------- Menschenschiff
WEISS, GRAU, DGRAU = (0.86, 0.86, 0.84), (0.52, 0.53, 0.55), (0.17, 0.175, 0.19)
GOLD, ORANGE, SCHWARZ = (0.72, 0.52, 0.26), (0.85, 0.42, 0.14), (0.07, 0.07, 0.08)


def profil(t, stufen, farben, seiten=28, matrix=Matrix(), streuung=0.035, rnd=random):
    """Drehkörper entlang X. stufen: (x, radius), farben: eine je Abschnitt."""
    for k in range(len(stufen) - 1):
        (x0, r0), (x1, r1) = stufen[k], stufen[k + 1]
        for i in range(seiten):
            a, b = i / seiten * TAU, (i + 1) / seiten * TAU
            p = [Vector((x, r * math.cos(w), r * math.sin(w))) for x, r, w in ((x0, r0, a), (x0, r0, b), (x1, r1, b), (x1, r1, a))]
            q = []
            for v in p:
                if not any((v - u).length < 1e-6 for u in q):
                    q.append(v)
            if len(q) < 3:
                continue
            hell = 1 + rnd.uniform(-streuung, streuung)
            t.flaechen.append(([matrix @ v for v in q], [c * hell for c in farben[k % len(farben)]]))


def kasten(t, x, y, z, sx, sy, sz, farbe, fas=0.02, dreh=(0, 0, 0), rnd=random):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    if fas:
        fase(bm, min(fas, min(sx, sy, sz) * 0.3))
    t.dazu(bm, farbe, ort(x, y, z, *dreh), 0.03, 1.12, rnd)


def stab(t, a, b, r, farbe, seiten=6):
    a, b = Vector(a), Vector(b)
    d = b - a
    m = Matrix.Translation(a) @ d.to_track_quat("X", "Z").to_matrix().to_4x4()
    profil(t, [(0, 0), (0, r), (d.length, r), (d.length, 0)], [farbe], seiten, m, 0)


def tank(t, x0, x1, r, matrix, rnd):
    """Langer Tank mit Kuppeln, Segmentringen und Plattenfugen."""
    s, f = [(x0 - r * 0.55, 0), (x0 - r * 0.42, r * 0.55), (x0 - r * 0.16, r * 0.88), (x0, r)], [WEISS, WEISS, GRAU]
    n = max(3, round((x1 - x0) / 1.5))
    dunkel = {1, n - 2}  # breite dunkle Bänder an beiden Enden
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        s += [(a + 0.09, r), (a + 0.09, r * 1.035), (a + 0.2, r * 1.035), (a + 0.2, r), (b, r)]
        f += [WEISS, GRAU, GRAU if i % 3 else DGRAU, GRAU, DGRAU if i in dunkel else WEISS]
    s += [(x1 + r * 0.16, r * 0.88), (x1 + r * 0.42, r * 0.55), (x1 + r * 0.55, 0)]
    f += [GRAU, WEISS, WEISS]
    profil(t, s, f, 26, matrix, 0.045, rnd)


def schulter(t, x0, x1, ab0, ab1, r0, r1, w, rnd, seiten=22, stufen=7):
    """Kegel mit wandernder Mitte: von Abstand ab0/Radius r0 zu ab1/r1, mit Ringfugen."""
    ringe = []
    for k in range(stufen + 1):
        p = k / stufen
        ab, r = ab0 + (ab1 - ab0) * p, r0 + (r1 - r0) * p
        ringe.append([Vector((x0 + (x1 - x0) * p, math.cos(w) * ab + math.cos(a) * r, math.sin(w) * ab + math.sin(a) * r)) for a in (i / seiten * TAU for i in range(seiten))])
    for k in range(stufen):
        for i in range(seiten):
            j = (i + 1) % seiten
            hell = 1 + rnd.uniform(-0.04, 0.04)
            f = DGRAU if k in (0, stufen - 1) else GRAU if k == 3 else WEISS
            t.flaechen.append(([ringe[k][i], ringe[k][j], ringe[k + 1][j], ringe[k + 1][i]], [c * hell for c in f]))


def menschenschiff(rnd):
    t, licht = Teil(), Teil()
    # Rückgrat: Fachwerkträger über die ganze Länge
    e = 0.42
    for y, z in ((e, e), (e, -e), (-e, e), (-e, -e)):
        stab(t, (-11.6, y, z), (6.2, y, z), 0.055, GRAU)
    for k in range(17):
        x = -11.4 + k * 1.05
        ecken = [(e, e), (-e, e), (-e, -e), (e, -e)]
        for i in range(4):
            (y0, z0), (y1, z1) = ecken[i], ecken[(i + 1) % 4]
            stab(t, (x, y0, z0), (x, y1, z1), 0.035, DGRAU)
            stab(t, (x, y0, z0), (x + 1.05, y1, z1), 0.03, GRAU)
    # Drei lange Tanks um das Rückgrat, dahinter die Triebwerke
    for i in range(3):
        w = TAU / 4 + i / 3 * TAU
        m = ort(0, math.cos(w) * 1.38, math.sin(w) * 1.38)
        tank(t, -10.8, 1.6, 0.92, m, rnd)
        # Schulter: Der Tank läuft vorn schräg in den Hals des Wohnbereichs ein
        schulter(t, 1.25, 4.05, 1.38, 0.8, 0.94, 0.5, w, rnd)
        for x in (-9.2, -5.2, -1.2):
            stab(t, (x, math.cos(w) * 0.3, math.sin(w) * 0.3), (x, math.cos(w) * 0.7, math.sin(w) * 0.7), 0.13, DGRAU)
        for s in (-0.55, 0.55):  # Leitungen
            a = w + s
            stab(t, (-10.6, math.cos(w) * 1.38 + math.cos(a) * 0.98, math.sin(w) * 1.38 + math.sin(a) * 0.98),
                 (1.4, math.cos(w) * 1.38 + math.cos(a) * 0.98, math.sin(w) * 1.38 + math.sin(a) * 0.98), 0.05, GOLD if s > 0 else GRAU)
        profil(t, [(-11.2, 0.35), (-11.5, 0.5), (-11.9, 0.42), (-12.15, 0.3), (-12.5, 0.5), (-13.0, 0.7), (-13.6, 0.84), (-13.6, 0.78), (-12.5, 0.42), (-12.2, 0)],
               [DGRAU, GRAU, GOLD, DGRAU, DGRAU, DGRAU, GRAU, SCHWARZ, SCHWARZ], 22, m, 0.04, rnd)
        profil(licht, [(-12.62, 0), (-12.62, 0.4)], [(0.55, 0.75, 1.0)], 16, m, 0)
    profil(t, [(-11.7, 0), (-11.7, 2.05), (-11.45, 2.2), (-11.3, 2.2), (-11.3, 0)], [DGRAU, GRAU, GRAU, DGRAU], 30, Matrix(), 0.05, rnd)
    # Übergang und Wohnbereich vorn
    profil(t, [(1.9, 0), (1.9, 2.1), (2.1, 2.22), (2.45, 2.22), (2.6, 2.0), (3.5, 1.45), (3.5, 1.6), (3.75, 1.6), (3.75, 1.72), (4.9, 1.72), (4.9, 1.78), (5.1, 1.78),
               (5.1, 1.72), (6.3, 1.72), (6.3, 1.78), (6.5, 1.78), (6.5, 1.72), (7.6, 1.72), (7.75, 1.6), (8.0, 1.6), (8.6, 1.05), (8.6, 1.16), (8.8, 1.16), (8.8, 1.08),
               (10.4, 1.08), (10.4, 1.15), (10.6, 1.15), (10.6, 1.05), (11.2, 0.72), (11.2, 0.82), (11.55, 0.82), (11.55, 0.6), (11.35, 0.55), (11.35, 0)],
           [DGRAU, GRAU, WEISS, GRAU, WEISS, DGRAU, GRAU, GRAU, WEISS, GRAU, ORANGE, GRAU, WEISS, GRAU, DGRAU, GRAU, WEISS, GRAU, GRAU, WEISS, DGRAU, GRAU, GRAU,
            WEISS, GRAU, ORANGE, GRAU, WEISS, DGRAU, GRAU, DGRAU, SCHWARZ, SCHWARZ], 32, Matrix(), 0.05, rnd)
    # Anbauplatten, Luken, Handläufe
    for i in range(46):
        x, w = rnd.choice([rnd.uniform(4.0, 7.4), rnd.uniform(8.95, 10.2)]), rnd.uniform(0, TAU)
        r = 1.73 if x < 8 else 1.09
        kasten(t, x, math.cos(w) * r, math.sin(w) * r, rnd.uniform(0.2, 0.6), 0.1, rnd.uniform(0.14, 0.4),
               rnd.choice([WEISS, GRAU, DGRAU, GOLD]), 0.015, (w - TAU / 4, 0, 0), rnd)
    # Fenster zur Kamera (-Y): warm beleuchtet, mit Rahmen
    for x, z, r in ((4.35, 0.35, 1.72), (5.7, 0.35, 1.72), (7.05, 0.35, 1.72), (4.35, -0.45, 1.72), (7.05, -0.45, 1.72), (9.3, 0.15, 1.08), (10.0, 0.15, 1.08)):
        y = -math.sqrt(r * r - z * z)
        w = math.atan2(z, y)
        m = ort(x, y, z) @ Euler((w - math.pi, 0, 0)).to_matrix().to_4x4() @ Euler((0, 0, -TAU / 4)).to_matrix().to_4x4()
        profil(t, [(-0.05, 0.3), (0.1, 0.3), (0.13, 0.26), (0.1, 0.21), (0.03, 0.2)], [GRAU, GRAU, DGRAU, SCHWARZ], 16, m, 0)
        profil(licht, [(0.06, 0.205), (0.06, 0)], [(1.0, 0.74, 0.42)], 16, m, 0)
    # Kuppel oben mit Fensterband
    m = ort(6.3, -0.35, 1.72, ry=-TAU / 4)
    profil(t, [(-0.2, 0.75), (0.16, 0.75), (0.2, 0.7)], [GRAU, DGRAU], 8, m, 0.03, rnd)
    profil(licht, [(0.2, 0.68), (0.5, 0.48)], [(1.0, 0.74, 0.42)], 8, m, 0.1, rnd)
    profil(t, [(0.5, 0.5), (0.56, 0.5), (0.62, 0.4), (0.62, 0)], [GRAU, DGRAU, WEISS], 8, m, 0.03, rnd)
    # Zwei hohe, dunkle Gitterflügel nach oben und unten, daneben schlanke Masten
    for s in (-1, 1):
        for x in (1.95, 3.45):
            stab(t, (x, 0, s * 1.5), (x, 0, s * 9.4), 0.055, GRAU)
        stab(t, (4.2, 0, s * 1.5), (4.2, 0, s * 8.0), 0.035, GRAU)
        for k in range(9):
            z = s * (2.75 + k * 0.76)
            kasten(t, 2.7, 0, z, 1.36, 0.05, 0.68, (0.10, 0.115, 0.135) if k % 2 else (0.135, 0.145, 0.165), 0.01, rnd=rnd)
            for x in (2.25, 2.7, 3.15):
                kasten(t, x, -0.035, z, 0.022, 0.03, 0.66, GRAU, 0, rnd=rnd)
            kasten(t, 2.7, -0.035, z + 0.38, 1.5, 0.06, 0.035, GRAU if k % 3 else GOLD, 0, rnd=rnd)
    # Antenne, Lagedüsen, Greifarm für die Kapseln
    stab(t, (8.3, -0.3, 1.2), (8.3, -0.5, 2.5), 0.05, GRAU)
    m = ort(8.3, -0.55, 2.6, 0, -0.9, -0.5)
    profil(t, [(0, 0), (0.05, 0.3), (0.2, 0.62), (0.3, 0.8), (0.26, 0.8), (0.08, 0.3), (0.04, 0)], [WEISS, WEISS, WEISS, GRAU, GRAU, GRAU], 20, m, 0.02, rnd)
    for x, r in ((2.3, 2.25), (8.15, 1.45), (-11.35, 2.25)):
        for i in range(4):
            w = TAU / 8 + i * TAU / 4
            kasten(t, x, math.cos(w) * r, math.sin(w) * r, 0.34, 0.24, 0.24, GRAU, 0.03, (w, 0, 0), rnd)
    arm = [(7.4, -0.9, 1.5), (7.9, -1.5, 2.9), (9.6, -1.8, 3.6), (10.2, -1.8, 3.35)]
    for a, b in zip(arm, arm[1:]):
        stab(t, a, b, 0.09, WEISS, 10)
    for p in arm:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.17)
        t.dazu(bm, ORANGE if p is arm[-1] else DGRAU, ort(*p), 0.05, rnd=rnd)
    t.schatten(1.3, 0.62, 20)
    return t, licht


def kapsel(rnd):
    """Botenkapsel: kantiger Zylinder mit Metallringen."""
    t, licht = Teil(), Teil()
    profil(t, [(-0.62, 0), (-0.6, 0.2), (-0.5, 0.27), (-0.34, 0.27), (-0.34, 0.22)], [GRAU, WEISS, GOLD, DGRAU], 10, Matrix(), 0.05, rnd)
    profil(licht, [(-0.34, 0.2), (0.34, 0.2)], [(1.0, 0.72, 0.38)], 10, Matrix(), 0.12, rnd)
    profil(t, [(0.34, 0.22), (0.34, 0.27), (0.5, 0.27), (0.6, 0.2), (0.62, 0)], [DGRAU, GOLD, WEISS, GRAU], 10, Matrix(), 0.05, rnd)
    for i in range(5):
        w = i / 5 * TAU
        stab(t, (-0.36, math.cos(w) * 0.235, math.sin(w) * 0.235), (0.36, math.cos(w) * 0.235, math.sin(w) * 0.235), 0.022, GOLD, 5)
    return t, licht


def beiboot(rnd):
    """Kleines Begleitschiff im Stil des Hauptschiffs: ein Tank, Cockpit, zwei Triebwerke, kurze Gitterflügel."""
    t, licht = Teil(), Teil()
    profil(t, [(-2.3, 0), (-2.3, 0.5), (-2.1, 0.62), (-1.2, 0.62), (-1.2, 0.67), (-1.0, 0.67), (-1.0, 0.62), (0.5, 0.62), (0.5, 0.68), (0.7, 0.68), (0.7, 0.62), (1.4, 0.58),
               (1.5, 0.5), (2.2, 0.42), (2.75, 0.2), (2.85, 0)],
           [DGRAU, GRAU, WEISS, GRAU, ORANGE, GRAU, WEISS, GRAU, DGRAU, GRAU, WEISS, GRAU, WEISS, WEISS, GRAU], 24, Matrix(), 0.05, rnd)
    # Cockpit: warmes Fensterband oben vorn, runde Fenster zur Kamera
    profil(licht, [(1.52, 0.47), (1.95, 0.45)], [(1.0, 0.74, 0.42)], 24, ort(0, 0, 0.035), 0.05, rnd)
    for k in range(8):
        w = k / 8 * TAU
        stab(t, (1.48, math.cos(w) * 0.5, math.sin(w) * 0.5), (2.0, math.cos(w) * 0.47, math.sin(w) * 0.47), 0.035, GRAU)
    for x in (-0.55, -0.05, 1.05):
        m = ort(x, -0.6, 0.12) @ Euler((0, 0, -TAU / 4)).to_matrix().to_4x4()
        profil(t, [(-0.05, 0.16), (0.05, 0.16), (0.07, 0.13), (0.03, 0.11)], [GRAU, DGRAU, SCHWARZ], 14, m, 0)
        profil(licht, [(0.045, 0.115), (0.045, 0)], [(1.0, 0.74, 0.42)], 14, m, 0)
    # Zwei Triebwerke an kurzen Auslegern
    for s in (-1, 1):
        kasten(t, -1.45, 0, s * 0.8, 0.8, 0.16, 0.5, GRAU, 0.03, rnd=rnd)
        m = ort(0, 0, s * 1.12)
        profil(t, [(-0.55, 0), (-0.65, 0.16), (-0.9, 0.25), (-1.9, 0.25), (-1.9, 0.29), (-2.1, 0.29), (-2.2, 0.2), (-2.65, 0.32), (-2.65, 0.28), (-2.3, 0.12), (-2.3, 0)],
               [WEISS, WEISS, WEISS, GRAU, ORANGE, DGRAU, DGRAU, GRAU, SCHWARZ, SCHWARZ], 18, m, 0.04, rnd)
        profil(licht, [(-2.36, 0), (-2.36, 0.15)], [(0.55, 0.75, 1.0)], 14, m, 0)
        # Gitterflügel wie am großen Schiff
        stab(t, (0.1, 0, s * 0.6), (0.1, 0, s * 2.35), 0.035, GRAU)
        for k in range(3):
            kasten(t, -0.3, 0, s * (0.98 + k * 0.5), 0.7, 0.04, 0.44, (0.10, 0.115, 0.135), 0.01, rnd=rnd)
            kasten(t, -0.3, -0.03, s * (0.98 + k * 0.5), 0.03, 0.03, 0.42, GRAU, 0, rnd=rnd)
    for i in range(14):
        x, w = rnd.uniform(-2.0, 0.4), rnd.uniform(0, TAU)
        kasten(t, x, math.cos(w) * 0.63, math.sin(w) * 0.63, rnd.uniform(0.12, 0.35), 0.06, rnd.uniform(0.1, 0.22), rnd.choice([WEISS, GRAU, DGRAU, GOLD]), 0.01, (w - TAU / 4, 0, 0), rnd)
    stab(t, (0.9, -0.1, 0.55), (0.75, -0.1, 1.15), 0.02, GRAU)
    t.schatten(0.8, 0.6, 20)
    return t, licht


# --------------------------------------------------------------------------- Ausgabe
def packe(teil, name):
    pos, farbe = bytearray(), bytearray()
    drei = list(teil.dreiecke())
    maxi = max(abs(c) for d in drei for p in d[:3] for c in p) or 1
    for a, b, c, f in drei:
        for p in (a, b, c):
            x, y, z = p.x, p.z, -p.y  # Z-oben nach Y-oben
            pos += struct.pack("<3h", *(round(v / maxi * 32767) for v in (x, y, z)))
        farbe += bytes(round(max(0, min(1, v)) ** (1 / 2.2) * 255) for v in f)
    print(f"{name}: {len(drei)} Dreiecke")
    b64 = lambda d: base64.b64encode(bytes(d)).decode()
    return f'  {name}: {{ masstab: {maxi:.5f}, pos: "{b64(pos)}", farbe: "{b64(farbe)}" }},\n'


def zeige(teile, datei, kamera, ziel, breite=1000, hoehe=640, linse=50):
    """Schnelles Prüfbild."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sz = bpy.context.scene
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    attr = mat.node_tree.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Farbe"
    mat.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.7
    for teil, m in teile:
        me = bpy.data.meshes.new("t")
        pts, polys, col = [], [], []
        for a, b, c, f in teil.dreiecke():
            polys.append((len(pts), len(pts) + 1, len(pts) + 2))
            pts += [m @ a, m @ b, m @ c]
            col += [(*f, 1)] * 3
        me.from_pydata(pts, [], polys)
        ca = me.color_attributes.new("Farbe", "FLOAT_COLOR", "POINT")
        for i, k in enumerate(col):
            ca.data[i].color = k
        me.materials.append(mat)
        sz.collection.objects.link(bpy.data.objects.new("t", me))
    for energie, r, f in ((3.2, (0.7, 0.3, 0.6), (1, 0.93, 0.82)), (1.6, (1.0, -0.6, -2.2), (0.6, 0.75, 1))):
        l = bpy.data.lights.new("l", "SUN")
        l.energy, l.color = energie, f
        o = bpy.data.objects.new("l", l)
        o.rotation_euler = r
        sz.collection.objects.link(o)
    w = bpy.data.worlds.new("w")
    w.color = (0.03, 0.03, 0.04)
    sz.world = w
    cam = bpy.data.cameras.new("c")
    cam.lens = linse
    co = bpy.data.objects.new("c", cam)
    co.location = kamera
    co.rotation_euler = (Vector(ziel) - Vector(kamera)).to_track_quat("-Z", "Y").to_euler()
    sz.collection.objects.link(co)
    sz.camera = co
    sz.render.engine = "CYCLES"
    sz.cycles.samples = 24
    sz.render.resolution_x, sz.render.resolution_y = breite, hoehe
    sz.view_settings.view_transform = "Standard"
    sz.render.filepath = str(HIER / "vorschau" / datei)
    bpy.ops.render.render(write_still=True)


def wesen_probe(teile, k, x):
    """Stellt ein Wesen so zusammen wie wesen.mjs (gleiche Maße)."""
    OBER, UNTER, HUEFTE, FUSS, H = 0.42, 0.56, 0.31, 0.64, 0.5
    aus = [(teile[f"koerper{k}"], ort(x, 0, H))]
    for i in range(5):
        w = i / 5 * TAU
        d = Vector((math.cos(w - TAU / 4), math.sin(w - TAU / 4), 0))
        huefte, fuss = d * HUEFTE + Vector((0, 0, H - 0.02)), d * FUSS + Vector((0, 0, 0.12))
        v = fuss - huefte
        n = v.normalized()
        a = (OBER**2 + v.length**2 - UNTER**2) / (2 * OBER * v.length)
        pol = (d * 0.35 + Vector((0, 0, 1))).normalized()
        quer = (pol - n * pol.dot(n)).normalized()
        knie = huefte + n * OBER * a + quer * OBER * math.sqrt(max(0, 1 - a * a))
        for p, q, name in ((huefte, knie, "ober"), (knie, fuss, "unter")):
            m = Matrix.Translation((p + q) / 2 + Vector((x, 0, 0))) @ (q - p).to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, (q - p).length, 1))
            aus.append((teile[name], m))
        aus.append((teile["knie"], Matrix.Translation(knie + Vector((x, 0, 0)))))
        aus.append((teile["hand"], Matrix.Translation(d * FUSS + Vector((x, 0, 0))) @ Euler((0, 0, w)).to_matrix().to_4x4()))
    return aus


if __name__ == "__main__":
    teile = {}
    for k in range(3):
        teile[f"koerper{k}"] = wesen_koerper(random.Random(11 + k * 7))
    rnd = random.Random(42)
    teile["ober"] = glied(rnd, 0.088, 0.118, 0.1, (HELL, MITTEL, DUNKEL), 5)
    teile["unter"] = glied(rnd, 0.1, 0.1, 0.058, (MITTEL, DUNKEL, HELL), 5)
    knie = Teil()
    knie.dazu(brocken(rnd, (0.122, 0.122, 0.115), 16), MITTEL, kante=1.15, rnd=rnd)
    teile["knie"] = knie
    teile["hand"] = wesen_hand(rnd)
    teile["schiff"], teile["schiffLicht"] = menschenschiff(random.Random(3))
    teile["kapsel"], teile["kapselLicht"] = kapsel(random.Random(4))
    teile["beiboot"], teile["beibootLicht"] = beiboot(random.Random(9))

    ZIEL.write_text(
        "// Erzeugt von modelle/bauen.py in Blender. Nicht von Hand ändern.\nexport const MODELLE = {\n"
        + "".join(packe(t, n) for n, t in teile.items()) + "};\n", encoding="utf-8", newline="\n")
    print("Datei:", ZIEL.stat().st_size // 1024, "KB")

    zeige(sum((wesen_probe(teile, k, k * 1.75 - 1.75) for k in range(3)), []), "wesen.png", (0.4, -5.2, 1.5), (0, 0, 0.45), linse=42)
    zeige([(teile["schiff"], Matrix()), (teile["schiffLicht"], Matrix())], "schiff.png", (3, -30, 5), (-1, 0, 0), 1400, 760, 38)
    zeige([(teile["beiboot"], Matrix()), (teile["beibootLicht"], Matrix())], "beiboot.png", (3, -9, 2.5), (0, 0, 0), 900, 520, 45)
