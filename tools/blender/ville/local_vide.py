"""Terrain à business non construit : local fermé, rideaux baissés, tags, toit à l'abandon."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(57)
X0, Y0, X1, Y1, H = -5.9, -4.2, 5.9, 4.95, 4.2
r1, r2, p1 = (.7, 0, 4.2, 2.6), (6.9, 0, 4.2, 2.6), (5.3, 0, 1.1, 2.15)
plan = {
    'avant': [(r1, 'rideau'), (p1, 'planches'), (r2, 'rideau')],
    'droite': [((1.2, 1.7, 1.5, 1), 'planches'), ((4, 1.7, 1.5, 1), None), ((6.6, 1.7, 1.5, 1), 'volet')],
    'arriere': [((1.4, 0, 1.1, 2.15), 'planches'), ((4.4, 1.7, 1.7, 1), None), ((8.2, 1.7, 1.7, 1), 'planches')],
    'gauche': [((1.2, 1.7, 1.5, 1), None), ((5.8, 1.7, 1.5, 1), 'planches')],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.mur(L, H, [t for t, _ in plan[nom]], 'crepi_bleu' if nom == 'avant' else 'beton', socle='gris_fonce', hsocle=.6)
        for t, e in plan[nom]:
            if e == 'rideau':
                b.rideau(t)
                b.box((t[2] + .3, .16, .28), (t[0] + t[2] / 2, -.08, 2.6), 'metal_fonce', sans='bd')
                b.box((.16, .08, .1), (t[0] + t[2] / 2, .06, .08), 'laiton', sans='bd')
            else:
                b.fenetre(t, e, cadre='metal_fonce', rebord='beton' if t[1] else None)
        b.usure(5, L, .8, 3.7, [t for t, _ in plan[nom]], ['brique', 'gris', 'crepi'], (.2, .45), 1.8)
        for _i in range(4):
            b.coulure(b.r.uniform(.5, L - .6), H, b.r.uniform(.4, .9), 'gris_nuit', .2)
        if nom == 'avant':
            b.tag(1.0, .25, 3.6, 1.7, ['noir', 'rose', 'bleu', 'jaune', 'vert'], y=.05)
            b.tag(7.3, .35, 3.4, 1.4, ['noir', 'orange', 'blanc_sale', 'rouge'], y=.05)
            b.tag(4.95, .5, 1.7, .9, ['noir', 'vert'], y=.03)
            # panneau « à louer » de travers et ancienne enseigne éteinte
            with b.at((8.9, -.05, 3.05), ry=4):
                b.box((3.0, .08, .82), (0, 0, 0), 'blanc_sale', sans='d')
                b.texte('A LOUER', .42, (0, -.05, .2), 'rouge', e=.07, saillie=.03)
            b.box((3.8, .1, .7), (2.8, -.05, 3.1), 'gris_nuit', sans='d')
            b.texte('MEUBLES', .36, (2.8, -.1, 3.27), 'gris', e=.06, saillie=.05, eteintes=(1, 5), eteint='gris_fonce')
            b.descente(5.0, 3.7, color='rouille')
        elif nom == 'droite':
            b.tag(1.4, .2, 5, 1.3, ['noir', 'violet', 'rose', 'bleu'])
            b.descente(8.8, 3.7)
        elif nom == 'arriere':
            b.tag(3.4, .2, 4.4, 1.35, ['noir', 'jaune', 'orange', 'rouge'])
            b.coffret(3, 1.2, 'rouille', cable=2)
        else:
            b.tag(3.2, .3, 2.6, 2.2, ['noir', 'blanc_sale', 'vert', 'bleu'])
            b.descente(.4, 3.7, color='rouille')
Z = 3.65
b.terrasse(X0, Y0, X1, Y1, Z, H, sol='gris_nuit', bandes='gris_fonce', couv='beton')
# trou dans la toiture : solives à nu, tôle et bâche
b.plat(-4.6, -1.6, -1.6, 1.2, Z + .02, 'noir')
for i in range(5):
    b.box((.12, 3.0, .1), (-4.3 + i * .62, -.2, Z + .03), 'bois_fonce', rz=b.r.uniform(-4, 4))
b.box((1.7, 1.1, .04), (-4.2, 1.1, Z + .16), 'rouille', rz=14)
b.box((1.3, .9, .04), (-1.9, -1.3, Z + .16), 'metal', rz=-22)
b.box((.2, 2.6, .05), (-2.6, .3, Z + .15), 'bois_clair', rz=35)
b.edicule((3.6, 2.8, Z), 2.3, 1.9, 1.5, 'beton')
b.clim((.6, 2.6, Z), 8, 1.4, 1, .8, 'rouille')
b.lanterneau((2.4, -1.9, Z), 2.2, 1.2, .3)
b.box((1.0, .7, .04), (2.8, -1.9, Z + .35), 'bois', rz=10)
b.box((1.9, .9, .22), (.2, -2.9, Z), 'tissu_beige', rz=-12)  # matelas
b.palette_bois((5.0, -.6, Z), 20)
b.palette_bois((5.0, -.6, Z + .14), 8)
b.flaque(.6, .4, .9, Z)
b.flaque(-3.8, 3.3, .7, Z)
b.flaque(4.7, -3.1, .45, Z)
b.cheminee((-1.2, 4.2, Z), .8, .5, .9)
b.tube((-5.3, 3.8, Z), (-4.7, 3.4, Z + 1.3), .025, 'acier', 4)
for x, y, k in ((-5.3, -3.4, .22), (-5.4, 1.9, .28), (-.6, -3.5, .2), (1.8, 4.4, .25)):  # herbes folles
    b.cyl(k, .4, (x, y, Z), 'vert_fonce', 5, r2=0, bouts='')
    b.cyl(k * .7, .5, (x + .2, y + .1, Z), 'feuillage', 5, r2=0, bouts='')
# --- devant : déchets contre la façade ---
b.bloc(-6, -5, 0, 6, Y0, .02, 'gris_fonce')
b.tache(-1, -4.6, .3, .04, 'gris_nuit', 7, ex=2.5)
b.carton((.9, -4.55, .02), .55, 20)
b.carton((1.5, -4.6, .02), .4, -15)
b.box((.5, .45, .4), (-5.5, -4.55, .02), 'noir', rz=25)
b.cyl(.28, .42, (-5.0, -4.6, .02), 'gris_nuit', 6, r2=.12)
b.cyl(.25, .38, (5.5, -4.6, .02), 'noir', 6, r2=.1)
b.pneu((5.0, -4.6, .02))
for x in (-.2, .35, 5.8):
    b.cyl(.14, .35, (x, -4.35, .02), 'vert_fonce', 5, r2=0, bouts='')
b.objet('corps')
clan.empty('enseigne', (0, -4.5, 3.4))
sortir('local_vide')
