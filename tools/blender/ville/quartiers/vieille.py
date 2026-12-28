"""La Vieille Ville : crépis chauds, arcades, tuiles, volets, lanternes."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite  # noqa: E402
from _quartier import Quartier  # noqa: E402

q = Quartier('vieille')

q.batiment(
    'vieille_immeuble_a', remplace='bloc_immeuble', graine=21, sol='pierre', note="Immeuble à arcades, 4 niveaux et combles, toit de tuiles. Porte d'immeuble au milieu de la façade.",
    volumes=[
        dict(plan=(-7.3, -5.6, 7.3, 5.8), rez=3.9, etages=4, etage=2.85, mur='ocre', mur_rez='pierre', socle='beton', attique=.35, usure=3, taches=('creme', 'tuile_rose', 'pierre'),
             facades=dict(avant=['A A Q A A', 'f F f F f', 'f*5'], droite=['f . f', 'f*3'], gauche=['f f .', 'f*3'], arriere=['S R . o', 'f*4'], style_arriere=dict(volets=None, eco=True)),
             style=dict(volets='vert_fonce', tour='creme', lf=1.05, hf=1.55, boutique='bois_fonce', porte='vert_fonce', rez_style=dict(volets=None)),
             corniche=dict(color='creme', e=.34, h=.34, modillons=1.2), chaines='creme',
             toit=('quatre_pans', dict(f=2.7, debord=.45, n=8)),
             sur=dict(avant=[('drapeau', 3.15, 2.9, 'rouge_fonce'), ('lanterne', 5.95, 2.5), ('lanterne', 8.75, 2.5), ('enseigne', 9.0, 14.0, 3.42, None, .3, 'rouge_fonce', 'laiton'), ('jardiniere', 4.35, 7.45), ('jardiniere', 10.3, 10.3, 1.2, 'jaune')],
                      gauche=[('treille', 8.0, 11.0, .3, 3.7)], arriere=[('clim_mur', 9.6, 4.6), ('gaine', [(7.6, -.2, 2.9), (7.6, -.2, 12.9)], .3)])),
    ],
    pieces=[('souche', -4.2, 1.2, 13.4, 1.5, .6, 2.6, 'tuile_rose', 3), ('souche', 4.6, 1.4, 13.4, 1.1, .6, 2.4, 'tuile_rose'), ('souche', .6, -2.4, 13.6, .8, .55, 1.7, 'tuile_rose', 1), ('antenne', (2.4, .1, 15.6), 1.2, 25),
            ('lanterneau', (-1.2, -3.55, 14.05), 1.0, .9, .3), ('bac', -7.0, -6.05, 1.0, .5, .05, 'bois_fonce'), ('bac', 7.0, -6.05, 1.0, .5, .05, 'bois_fonce'), ('poubelle', (6.2, 6.15, .05), 4), ('carton', (5.4, 6.15, .05), .5, 12)])

# --- Pièces propres au quartier : gothique et puits ------------------------------------------------------------------------------------------------
def ogive(x, z, w, h):
    a = w / 2
    return [(x - a, z), (x + a, z), (x + a, z + h * .62), (x + a * .62, z + h * .84), (x, z + h), (x - a * .62, z + h * .84), (x - a, z + h * .62)]


def lancette(b, x, z, w=.9, h=4.0, on=None, fond='verre_bleu', tour='creme', meneau=True):
    """Fenêtre en ogive dans le repère d'un mur. `on` : allumée ; None : au hasard."""
    on = b.r.random() < .45 if on is None else on
    b.forme(ogive(x, z - .15, w + .4, h + .4), -.04, tour)
    b.forme(ogive(x, z, w, h), -.08, 'fenetre_chaude' if on else fond, on)
    if meneau:
        b.quad(x - .05, z, x + .05, z + h * .84, -.11, tour)
        b.quad(x - w / 2, z + h * .58, x + w / 2, z + h * .58 + .09, -.11, tour)


def rosace(b, x, z, r=2.4, n=12):
    """Grande rose : pétales de verre éclairés entre des nervures de pierre."""
    b.disque(x, z, r + .5, -.08, 'creme', n=18)
    b.disque(x, z, r + .18, -.12, 'bois_fonce', n=18)
    tons = ('neon_orange', 'fenetre_chaude', 'neon_bleu', 'fenetre_chaude')
    for i in range(n):
        a, d = 2 * math.pi * i / n + .05, 2 * math.pi * (i + 1) / n - .05
        m = (a + d) / 2
        b.forme([(x + math.cos(t) * k * r, z + math.sin(t) * k * r) for t, k in ((a, .42), (a, .86), (m, .99), (d, .86), (d, .42))][::1 if math.sin(d - a) > 0 else -1], -.16, tons[i % 4], True)
    b.disque(x, z, r * .34, -.16, 'neon_rouge', True, n=10)
    b.disque(x, z, r * .17, -.2, 'fenetre_chaude', True, n=8)


def portail_ogive(b, x, w=2.4, h=4.6, on=True):
    """Porche à trois voussures sous un gâble."""
    b.forme([(x - w / 2 - .75, 0), (x + w / 2 + .75, 0), (x + w / 2 + .75, h * .72), (x, h + 1.7), (x - w / 2 - .75, h * .72)], -.42, 'creme')
    for k in (-1, 1):
        b.bloc(x + k * (w / 2 + .72) - .1, -.42, 0, x + k * (w / 2 + .72) + .1, 0, h * .72, 'creme', sans='bd')
        b.box((.4, .5, h * .72 + .9), (x + k * (w / 2 + .8), -.42, 0), 'pierre', sans='bd')
        b.cyl(.34, .9, (x + k * (w / 2 + .8), -.42, h * .72 + .9), 'creme', 4, r2=0, bouts='')
    for i, c in enumerate(('pierre', 'crepi', 'bois_fonce')):
        b.forme(ogive(x, 0, w + .5 - i * .42, h + .3 - i * .36), -.45 - i * .03, c)
    b.forme(ogive(x, h * .56, w - .75, h * .32), -.54, 'fenetre_chaude', on)
    b.quad(x - .04, .1, x + .04, h * .56, -.54, 'noir')
    for k in (-1, 1):
        b.quad(x + k * w * .2 - .32, .35, x + k * w * .2 + .32, h * .5, -.54, 'bois')
    b.disque(x, h + .75, .38, -.45, 'verre_bleu', n=8)


def clocher(b, x, y, z, l, h, fleche, n=8):
    """Haut d'une tour : baies des cloches sur quatre faces, pinacles et flèche."""
    b.bloc(x - l / 2, y - l / 2, z, x + l / 2, y + l / 2, z + h, 'pierre', sans='bt')
    for nom, L, rep in b.mur4(x - l / 2, y - l / 2, x + l / 2, y + l / 2):
        with rep:
            for k in (.3, .7):
                lancette(b, L * k, z + .5, 1.0, h - 1.0, False, 'noir', meneau=False)
                for i in range(3):
                    b.quad(L * k - .5, z + .8 + i * .7, L * k + .5, z + .95 + i * .7, -.1, 'bois')
            b.box((L + .5, .3, .4), (L / 2, -.15, z + h - .1), 'creme', sans='bd')
            b.box((L + .3, .2, .25), (L / 2, -.1, z - .1), 'creme', sans='bd')
    b.plat(x - l / 2, y - l / 2, x + l / 2, y + l / 2, z + h + .28, 'zinc')
    for i in (-1, 1):
        for j in (-1, 1):
            b.box((.7, .7, 1.1), (x + i * (l / 2 - .3), y + j * (l / 2 - .3), z + h + .2), 'creme', sans='bt')
            b.cyl(.5, 1.9, (x + i * (l / 2 - .3), y + j * (l / 2 - .3), z + h + 1.3), 'zinc', 4, r2=0, bouts='')
    b.fleche(x, y, z + h + .25, l / 2 - .25, fleche, n, couleurs=('zinc', 'metal'))


def arc_boutant(b, x, y, s, z0=7.4, z1=12.6):
    """Culée à pinacle et arc vers la nef. `s` : 1 à droite, -1 à gauche."""
    b.box((1.1, .8, z0 + 1.2), (x, y, 0), 'pierre', sans='bt')
    b.box((1.3, 1.0, .25), (x, y, z0 + 1.2), 'creme', sans='b')
    b.cyl(.55, 1.8, (x, y, z0 + 1.45), 'creme', 4, r2=0, bouts='')
    b.tube((x, y, z0 + .6), (x - s * 2.4, y, z0 + 3.2), .24, 'creme', 4)
    b.tube((x - s * 2.4, y, z0 + 3.2), (x - s * 4.7, y, z1), .24, 'creme', 4)


def margelle(b, x, y, z=0):
    """Puits : margelle ronde, deux montants, petit toit de tuiles, seau."""
    b.cyl(.95, .8, (x, y, z), 'pierre', 10, dessus='creme')
    b.cyl(.68, .02, (x, y, z + .81), 'noir', 10)
    b.anneau(1.5, z + .04, .95, z + .04, 'crepi', 10, (x, y))
    for k in (-.8, .8):
        b.box((.14, .14, 2.0), (x + k, y, z), 'bois_fonce', sans='bt')
    b.tube((x - .8, y, z + 1.6), (x + .8, y, z + 1.6), .09, 'bois', 6)
    b.tube((x, y, z + 1.6), (x, y, z + 1.05), .02, 'noir', 3)
    b.cyl(.15, .28, (x, y, z + .8), 'metal_fonce', 6, r2=.19)
    b.deux_pans(x - .95, y - .75, x + .95, y + .75, z + 2.0, .6, 'x', .15, .12, 'tuiles', None, 3, 'bois', pignon='.')


def vasque(b, x, y, z=0):
    """Fontaine de pierre à deux vasques, sans néon."""
    b.cyl(2.3, .16, (x, y, z), 'crepi', 12, dessus='pierre')
    b.cyl(1.95, .5, (x, y, z + .16), 'pierre', 12, dessus='creme')
    b.cyl(1.65, .02, (x, y, z + .66), 'eau', 12)
    b.cyl(.34, 1.5, (x, y, z + .5), 'pierre', 8, r2=.22)
    b.cyl(.3, .3, (x, y, z + 1.7), 'creme', 10, r2=1.0)
    b.cyl(.86, .02, (x, y, z + 2.0), 'eau', 10)
    b.cyl(.16, .6, (x, y, z + 2.0), 'pierre', 6)
    b.boule((x, y, z + 2.75), .26, 'laiton')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        b.tube((x + math.cos(a) * .95, y + math.sin(a) * .95, z + 1.98), (x + math.cos(a) * 1.2, y + math.sin(a) * 1.2, z + .7), .05, 'verre_ciel', 3)


def lanterne_pendue(b, x, y, z):
    b.tube((x, y, z + .4), (x, y, z + .8), .02, 'noir', 3)
    b.box((.22, .22, .34), (x, y, z), 'fenetre_chaude', True, sans='t')
    b.cyl(.22, .14, (x, y, z + .34), 'noir', 4, r2=.04)


for f in (lanterne_pendue, lancette, rosace, portail_ogive, clocher, arc_boutant, margelle, vasque):
    setattr(Boite, f.__name__, f)

# --- Maisons de ville : 8 x 11 m au sol, murs mitoyens presque jointifs, chacune sa hauteur, son toit et son rez-de-chaussée -----------------------
PLAN = (-3.92, -4.85, 3.92, 4.95)
RIVE = {'x': dict(rive=.06, debord=.4, n=6), 'y': dict(rive=.4, debord=.08, n=7)}   # rien ne dépasse chez le voisin
VIEUX, ROSE, SOMBRE = ('tuile_moyenne', 'tuile_claire'), ('tuile_rose', 'tuile_claire'), ('tuile', 'tuile_moyenne')


def maison(ident, h, mur, avant, etages, graine, volets=None, toit=('deux_pans', {}), rez=3.2, etage=2.75, style=None, gauche=('. o', '. .', 'f .'), droite=('.', '. f', '.'), arriere=('S f', 'f f'),
           pieces=(), mur_rez=None, note='', sol='pierre', attique=.25, usure=2, **v):
    """Une maison étroite. `avant` : une chaîne par étage. Côtés et dos ont des valeurs communes, pour garder les triangles aux façades qu'on voit."""
    genre, opt = toit
    if genre != 'terrasse':
        opt = {**(RIVE[opt.get('axe', 'x')] if genre == 'deux_pans' else {}), **opt}
    cote = dict(volets=None, eco=True)
    q.batiment(ident, taille=(8, h, 11), graine=graine, sol=sol, note=note, volumes=[dict(
        plan=PLAN, rez=rez, etages=etages, etage=etage, mur=mur, mur_rez=mur_rez, socle='beton', attique=attique, usure=usure, taches=('pierre', 'creme', 'crepi'),
        facades=dict(avant=list(avant), gauche=list(gauche), droite=list(droite), arriere=list(arriere), style_gauche=cote, style_droite=cote, style_arriere=dict(volets=volets, lf=1.0)),
        style={**dict(volets=volets, tour='creme', lf=.95, hf=1.5, appui=.75, boutique='bois_fonce', porte='bois_fonce', marquise='tuile_claire', rez_style=dict(volets=None)), **(style or {})},
        toit=(genre, opt), **v)], pieces=list(pieces))


maison('vieille_maison_a', 11.4, 'crepi_rose', ('f P f', 'f f f'), 3, 5, 'vert_fonce', ('deux_pans', dict(f=2.3, velux=[(0, -1.4, .5)])), note='Crépi rose, volets verts, faîtage le long de la rue.',
       sur=dict(avant=[('jardiniere', 1.5, 3.72, 1.1), ('jardiniere', 6.35, 6.47, 1.1, 'jaune'), ('lanterne', 2.75, 2.2)], arriere=[('treille', 4.2, 7.0, .3, 5.2)]),
       pieces=[('souche', -2.6, 1.2, 9.9, .9, .5, 1.6, 'tuile_rose'), ('bac', 2.6, -5.2, 1.2, .4, .05, 'bois_fonce'), ('poubelle', (3.2, 5.2, .05), 4)])

maison('vieille_maison_b', 12.4, 'ocre', ('A Q', 'F F', 'f f'), 3, 11, 'volet_bleu', ('deux_pans', dict(f=2.6, axe='y', pignon='O', couleurs=ROSE)), rez=3.8, mur_rez='pierre', note='Ocre à deux arcades, pignon sur rue, volets bleus.',
       sur=dict(avant=[('drapeau', 3.92, 2.85, 'rouge_fonce'), ('lanterne', .35, 2.5), ('lanterne', 7.5, 2.5)], arriere=[('linge', 1.0, 6.6, 6.6, -.35)]), chaines='creme',
       pieces=[('souche', 2.2, 1.6, 10.2, .6, .9, 2.0, 'tuile_rose')])

maison('vieille_maison_c', 11.6, 'creme', ('V1.3 v V1.3', 'f f f'), 3, 23, 'rouge_fonce', ('quatre_pans', dict(f=2.3, debord=.12, n=6)), rez=3.7, style=dict(boutique='rouge_fonce'), note='Restaurant, store rouge et blanc, terrasse contre le mur.',
       sur=dict(avant=[('store', .5, 7.3, 3.25, 1.0), ('enseigne', 1.6, 6.2, 3.32, 'OSTERIA', .42, 'rouge_fonce', 'laiton')], arriere=[('gaine', [(6.9, -.2, 2.9), (6.9, -.2, 10.2)], .3)]),
       pieces=[('souche', 1.8, .6, 10.0, .9, .5, 2.0, 'tuile_rose'), ('bac', -3.2, -5.2, 1.2, .4, .05, 'bois_fonce'), ('bac', 3.2, -5.2, 1.2, .4, .05, 'bois_fonce')])

maison('vieille_maison_d', 14.6, 'sauge', ('f P', 'F F', 'f f'), 4, 31, 'creme', ('deux_pans', dict(f=2.2, couleurs=VIEUX)), etage=2.8, style=dict(porte='rouge_fonce'), note='Haute et étroite, vert sauge, quatre niveaux, deux lucarnes.',
       lucarnes=dict(avant=2, style=dict(mur='creme', l=1.0, h=1.1, prof=1.5, toit='tuile_moyenne')), corniche=dict(color='creme', e=.26, h=.28), descentes=False,
       sur=dict(avant=[('jardiniere', 5.85, 3.3, 1.0), ('lanterne', 4.4, 2.2)]), pieces=[('souche', -3.0, .9, 12.6, .6, .9, 2.0, 'tuile_rose', 3)])

maison('vieille_maison_e', 10.6, 'pierre', ('a P', 'a a'), 2, 41, None, ('deux_pans', dict(f=3.6, axe='y', pignon='f', couleurs=SOMBRE, n=8)), rez=3.4, etage=3.0, style=dict(lf=1.15, hf=1.6), note='Vieille maison de pierre, fenêtres cintrées, grand toit pentu, lierre.', usure=4,
       sur=dict(avant=[('treille', .2, 2.4, 2.6, 6.2), ('lanterne', 4.5, 2.3)], arriere=[('treille', 4.6, 7.4, .3, 4.6)]), pieces=[('souche', -2.4, 2.2, 7.6, .9, .6, 2.4, 'crepi')])

maison('vieille_maison_f', 12.2, 'creme', ('f P f', 'f f f'), 3, 53, None, ('deux_pans', dict(f=3.0, axe='y', pignon='f', couleurs=VIEUX)), mur_rez='pierre', etage=2.7, style=dict(tour='bois_fonce', hf=1.3, porte='vert_fonce', cadre='creme'),
       note='Pans de bois sur un rez-de-chaussée de pierre, pignon sur rue.', colombages='bois_fonce', bandeaux='bois_fonce', usure=0,
       sur=dict(avant=[('jardiniere', 3.92, 3.5, 1.1, 'rouge'), ('drapeau', 6.9, 2.5, 'vert_fonce', 'carre')]), pieces=[('souche', 2.4, -.6, 9.6, .6, .8, 1.9, 'crepi')])

maison('vieille_maison_g', 11.4, 'crepi', ('R1.2 P f', 'f f f'), 3, 61, 'volet_bleu', ('deux_pans', dict(f=2.2, couleurs=ROSE, velux=[(0, 1.6, .55), (1, -1.0, .4)])), note='Crépi beige, volets bleus, atelier au rideau baissé.',
       sur=dict(avant=[('jardiniere', 3.92, 6.47, 1.1, 'rose'), ('lanterne', 5.35, 2.2)], arriere=[('clim_mur', 3.6, 4.6)]), pieces=[('souche', 2.6, 1.0, 9.9, .9, .5, 1.6, 'crepi'), ('antenne', (-1.8, .2, 11.0), 1.0, 20)])

maison('vieille_maison_h', 9.6, 'tuile_rose', ('Q A', 'F F'), 2, 71, 'rouge_fonce', ('quatre_pans', dict(f=2.4, debord=.12, n=6, couleurs=VIEUX)), rez=3.8, etage=3.0, mur_rez='creme', note='Basse, deux arcades crème, étage terre de Sienne.', chaines='creme',
       sur=dict(avant=[('lanterne', 3.92, 2.6), ('jardiniere', 5.8, 4.0, 1.1, 'jaune')], arriere=[('treille', .8, 3.4, .3, 5.4)]), pieces=[('souche', -1.8, 1.0, 7.9, .9, .5, 2.0, 'crepi')])

maison('vieille_maison_i', 13.2, 'pierre', ('V1.4 v f', 'b b', 'F F', 'f f'), 3, 83, None, ('mansarde', dict(f=2.5, retrait=1.1, f2=.4, matiere='ardoises', couleurs=('zinc', 'metal'), n=4)), rez=3.8, etage=2.9, style=dict(boutique='vert_fonce', balcon='noir', garde='noir', prof=.75, lf=1.05), note='Café au store vert, balcons de fer, comble de zinc.',
       lucarnes=dict(avant=2, arriere=1, style=dict(mur='creme', l=1.1, h=1.35, prof=1.2, y=.2)), corniche=dict(color='creme', e=.24, h=.3),
       sur=dict(avant=[('store', .4, 5.6, 3.3, .9, ('vert_fonce', 'creme')), ('enseigne', 1.5, 4.5, 3.36, 'CAFE', .4, 'vert_fonce', 'laiton'), ('lanterne', 7.4, 2.4)]), pieces=[('souche', 3.1, .4, 11.6, .6, 1.2, 1.9, 'crepi', 3)])

maison('vieille_maison_j', 8.6, 'crepi_rose', ('o P f', 'f f'), 2, 97, 'vert_fonce', ('terrasse', dict(creux=.9, sol='dalles', couv='tuile_claire')), attique=1.0, note='Petite maison à terrasse dallée : pergola, table et pots.',
       sur=dict(avant=[('treille', 5.6, 7.7, .3, 5.0), ('lanterne', 2.75, 2.2)]), dessus=[('pergola', -3.0, 1.0, 1.2, 4.2, 0, 2.2, 'bois'), ('jardin_toit', 2.0, -3.9, 3.6, 4.4, 0, 2), ('table_jardin', -1.0, 2.6, 0, 0, None), ('bac', -2.4, -4.2, 1.8, .5, 0, 'tuile_claire')])

maison('vieille_maison_k', 12.0, 'sauge', ('v V2', 'f f f'), 3, 103, 'bois', ('deux_pans', dict(f=2.4, axe='y', pignon='O', couleurs=SOMBRE)), rez=3.7, style=dict(boutique='bois', porte='bois'), note='Taverne vert sauge, bandeau de bois, tonneaux devant.', bandeaux='bois_fonce',
       sur=dict(avant=[('enseigne', 2.6, 7.5, 3.2, 'TAVERNE', .46, 'bois_fonce', 'creme'), ('drapeau', .5, 2.7, 'jaune'), ('jardiniere', 3.92, 4.22, 1.1)]),
       pieces=[('souche', -2.2, .8, 9.6, .6, .9, 2.0, 'tuile_rose'), ('tonneau', (3.3, -5.1, .05)), ('tonneau', (2.5, -5.15, .05), 'bois_clair')])

maison('vieille_maison_l', 14.4, 'ocre', ('f f P', 'f f f'), 4, 113, 'bois', ('quatre_pans', dict(f=2.1, debord=.12, n=6, couleurs=ROSE)), etage=2.75, mur_rez='pierre', style=dict(tour='creme'), note='Quatre niveaux ocre clair, volets de bois, frise crème.', chaines='creme', corniche=dict(color='creme', e=.24, h=.3),
       sur=dict(avant=[('jardiniere', 1.5, 6.47, 1.1, 'rose'), ('lanterne', 5.2, 2.2)]), pieces=[('souche', 1.9, 1.6, 12.6, .9, .5, 2.0, 'tuile_rose')])

# --- Immeuble, auberge, galerie ------------------------------------------------------------------------------------------------------------------
q.batiment(
    'vieille_immeuble_b', taille=(16, 15.5, 13), graine=131, sol='pierre', note='Immeuble de pierre à comble de zinc : deux restaurants au rez-de-chaussée, balcon filant au premier.',
    volumes=[dict(plan=(-7.7, -5.6, 7.7, 5.8), rez=3.9, etages=3, etage=2.95, mur='pierre', mur_rez='creme', socle='beton', attique=.35, usure=2, taches=('creme', 'crepi'),
                  facades=dict(avant=['V1.3 v V1.3 H V1.3 v', 'F*6', 'f*6'], droite=['f . o', 'f . f'], gauche=['o . f', 'f . f'], arriere=['S R . f', 'f*4'], style_arriere=dict(eco=True), style_gauche=dict(eco=True), style_droite=dict(eco=True)),
                  style=dict(volets=None, tour='creme', lf=1.1, hf=1.6, boutique='petrole', porte='petrole', rez_style=dict(volets=None)), corniche=dict(color='creme', e=.34, h=.34, modillons=1.4), chaines='creme',
                  toit=('mansarde', dict(f=2.5, retrait=1.2, f2=.5)), lucarnes=dict(avant=5, arriere=3, style=dict(mur='creme', l=1.15, h=1.45, prof=1.3, y=.2)),
                  sur=dict(avant=[('store', .4, 7.4, 3.3, 1.0, ('petrole', 'creme')), ('enseigne', 11.0, 15.0, 3.3, 'BISTRO', .42, 'petrole', 'laiton'), ('lanterne', 10.4, 2.5)], arriere=[('clim_mur', 9.6, 4.6), ('gaine', [(7.6, -.2, 2.9), (7.6, -.2, 12.0)], .3)]))],
    pieces=[('souche', -5.0, .8, 12.6, 1.6, .6, 2.4, 'crepi', 3), ('souche', 4.4, 1.0, 12.6, 1.6, .6, 2.4, 'crepi', 3), ('bac', -7.0, -6.05, 1.2, .5, .05, 'bois_fonce'), ('bac', 1.7, -6.05, 1.0, .5, .05, 'bois_fonce'), ('poubelle', (6.6, 6.15, .05), 4)])

q.batiment(
    'vieille_brasserie', taille=(15, 10.4, 12), graine=139, sol='pierre', note='Auberge à étage, grande salle vitrée, terrasse sous un store, toit de tuiles.',
    volumes=[dict(plan=(-7.2, -4.4, 7.2, 5.5), rez=3.9, etages=2, etage=2.8, mur='creme', mur_rez='tuile_rose', socle='beton', attique=.3, usure=2, taches=('pierre', 'crepi'),
                  facades=dict(avant=['V1.4 V1.4 v V1.4 V1.4', 'f*5'], droite=['V . f', 'f f'], gauche=['f . V', 'f f'], arriere=['S R f o', 'f*4'], style_gauche=dict(volets=None), style_droite=dict(volets=None), style_arriere=dict(eco=True)),
                  style=dict(volets='vert_fonce', tour='creme', lf=1.05, hf=1.45, boutique='bois_fonce', rez_style=dict(volets=None)), corniche=dict(color='creme', e=.26, h=.28),
                  toit=('quatre_pans', dict(f=2.4, debord=.14, n=6)), sur=dict(avant=[('store', .6, 5.6, 3.3, 1.2), ('store', 8.8, 13.8, 3.3, 1.2), ('enseigne', 4.4, 10.0, 3.95, 'AUBERGE', .5, 'bois_fonce', 'neon_or', True), ('lanterne', 5.9, 2.5), ('lanterne', 8.5, 2.5)]))],
    pieces=[('souche', -3.6, .9, 8.4, 1.4, .6, 2.2, 'tuile_rose', 3), ('souche', 3.8, 1.2, 8.2, .9, .6, 2.0, 'tuile_rose'), ('bac', -6.8, -5.6, 1.2, .5, .05, 'bois_fonce'), ('bac', 6.8, -5.6, 1.2, .5, .05, 'bois_fonce'), ('tonneau', (5.6, 5.75, .05))])

q.batiment(
    'vieille_galerie', taille=(15, 8.4, 12), graine=149, sol='pierre', note='Galerie d’antiquaires : quatre arcades de pierre, verrière en berceau sur toute la profondeur.',
    volumes=[dict(plan=(-7.2, -5.2, -2.4, 5.5), rez=4.0, etages=2, etage=2.3, mur='pierre', socle='beton', attique=.35, bandeaux='creme', facades=dict(avant=['A A', 'f f'], gauche=['f f', 'f f'], arriere=['S f', 'f f'], style_gauche=dict(eco=True), style_arriere=dict(eco=True)), style=dict(tour='creme', hf=1.2, lf=.95, appui=.6), toit=('quatre_pans', dict(f=1.7, debord=.12, n=5, couleurs=ROSE)), corniche=dict(color='creme', e=.22, h=.26)),
             dict(plan=(2.4, -5.2, 7.2, 5.5), rez=4.0, etages=2, etage=2.3, mur='pierre', socle='beton', attique=.35, bandeaux='creme', facades=dict(avant=['A A', 'f f'], droite=['f f', 'f f'], arriere=['f S', 'f f'], style_droite=dict(eco=True), style_arriere=dict(eco=True)), style=dict(tour='creme', hf=1.2, lf=.95, appui=.6), toit=('quatre_pans', dict(f=1.7, debord=.12, n=5, couleurs=ROSE)), corniche=dict(color='creme', e=.22, h=.26)),
             dict(plan=(-2.4, -4.6, 2.4, 5.2), rez=4.6, etages=1, mur='creme', socle='beton', attique=.2, facades=dict(avant='V v V', arriere='V v V'), style=dict(boutique='vert_fonce', tour='creme'), toit=('berceau', dict(f=1.9, n=7, verre=True, allume=.45, mur='creme')), descentes=False,
                  sur=dict(avant=[('enseigne', .3, 4.5, 3.75, 'GALERIE', .46, 'vert_fonce', 'laiton')]))],
    pieces=[('bac', -2.0, -5.5, 1.0, .5, .05, 'bois_fonce'), ('bac', 2.0, -5.5, 1.0, .5, .05, 'bois_fonce')])

# --- Marché couvert, maison du Doyen, cathédrale ---------------------------------------------------------------------------------------------------
BAS = dict(rez=4.1, etages=1, mur='tuile_rose', mur_rez='tuile_rose', socle='pierre', attique=.15, toit=('rien',), descentes=False)
q.batiment(
    'vieille_halle', taille=(18, 11, 26), graine=151, sol='pierre', note='Marché couvert : nef de verre et de fer, bas-côtés à arcades couverts de tuiles, horloge en façade.',
    volumes=[dict(BAS, plan=(-8.6, -12.2, -4.6, 12.2), facades=dict(avant='Q', gauche='A A Q A Q A A', arriere='R'), style=dict(tour='creme', boutique='vert_fonce')),
             dict(BAS, plan=(4.6, -12.2, 8.6, 12.2), facades=dict(avant='Q', droite='A A Q A Q A A', arriere='R'), style=dict(tour='creme', boutique='vert_fonce')),
             dict(plan=(-4.6, -12.2, 4.6, 12.2), rez=7.4, etages=1, mur='tuile_rose', socle='pierre', attique=.2, facades=dict(avant='.', arriere='.'), descentes=False, toit=('berceau', dict(f=2.8, n=8, verre=True, allume=.4, mur='creme')),
                  sur=dict(avant=[('quad', .6, .2, 8.6, 3.9, -.05, 'vert_fonce'), ('quad', .8, .4, 3.2, 3.7, -.08, 'fenetre_chaude', True), ('quad', 6.0, .4, 8.4, 3.7, -.08, 'fenetre_chaude', True), ('quad', 3.5, .1, 5.7, 3.7, -.08, 'bois_fonce'),
                                  ('quad', 3.65, .9, 4.5, 3.4, -.1, 'fenetre_chaude', True), ('quad', 4.7, .9, 5.55, 3.4, -.1, 'fenetre_chaude', True), ('croix', .8, .4, 2.4, 3.3, -.1, 'vert_fonce', 4, 3), ('croix', 6.0, .4, 2.4, 3.3, -.1, 'vert_fonce', 4, 3),
                                  ('marquise', .5, 8.7, 4.2, 1.1, 'vert_fonce', 'fenetre_chaude'), ('enseigne', 1.6, 7.6, 4.75, 'MARCHE', .8, 'vert_fonce', 'laiton'), ('disque', 4.6, 7.2, 1.15, -.08, 'creme'), ('disque', 4.6, 7.2, .92, -.12, 'fenetre_chaude', True, {'n': 12}),
                                  ('quad', 4.55, 7.2, 4.65, 7.95, -.15, 'noir'), ('quad', 4.6, 7.15, 5.1, 7.25, -.15, 'noir')],
                           arriere=[('quad', 1.0, .2, 8.2, 3.9, -.05, 'vert_fonce'), ('croix', 1.0, .2, 7.2, 3.7, -.08, 'bois_fonce', 5, 2), ('disque', 4.6, 6.0, 1.0, -.08, 'fenetre_chaude', True, {'n': 12})]))],
    pieces=[('pan', (-9.0, 12.4, 4.0), (-9.0, -12.4, 4.0), (-4.5, -12.4, 6.1), (-4.5, 12.4, 6.1), 'tuiles', None, 5), ('pan', (9.0, -12.4, 4.0), (9.0, 12.4, 4.0), (4.5, 12.4, 6.1), (4.5, -12.4, 6.1), 'tuiles', None, 5),
            ('face', [(-8.6, -12.2, 4.2), (-4.6, -12.2, 4.2), (-4.6, -12.2, 6.0)], 'tuile_rose'), ('face', [(4.6, -12.2, 4.2), (8.6, -12.2, 4.2), (4.6, -12.2, 6.0)], 'tuile_rose'),
            ('face', [(-4.6, 12.2, 4.2), (-8.6, 12.2, 4.2), (-4.6, 12.2, 6.0)], 'tuile_rose'), ('face', [(8.6, 12.2, 4.2), (4.6, 12.2, 4.2), (4.6, 12.2, 6.0)], 'tuile_rose')])

q.batiment(
    'vieille_doyen', taille=(19, 11.4, 12), graine=163, sol='pierre', note='Hôtel particulier du Doyen : pierre claire, perron, comble de zinc, tourelle d’escalier, lierre. À poser au fond de sa cour.',
    volumes=[dict(plan=(-7.4, -4.4, 7.4, 5.4), rez=3.8, etages=2, etage=3.1, mur='pierre', socle='crepi', attique=.3, usure=1, taches=('creme',), facades=dict(avant=['F f H f F', 'f*5'], droite=['f f', 'f f'], gauche=['f f', 'f f'], arriere=['f F S F f', 'f*5'], style_gauche=dict(volets=None), style_droite=dict(volets=None)),
                  style=dict(volets='vert_fonce', tour='creme', lf=1.1, hf=1.75, porte='vert_fonce'), corniche=dict(color='creme', e=.34, h=.34, modillons=1.2), chaines='creme', toit=('mansarde', dict(f=2.4, retrait=1.3, f2=.6)),
                  lucarnes=dict(avant=3, arriere=2, style=dict(mur='creme', l=1.2, h=1.4, prof=1.3, y=.2)), sur=dict(avant=[('treille', .2, 1.6, .3, 6.4), ('lanterne', 5.6, 2.6), ('lanterne', 9.2, 2.6), ('balcon', 6.1, 8.7, 3.75, .8, 'noir', 'creme', False)], droite=[('treille', 5.5, 9.4, .3, 5.0)]))],
    pieces=[('cyl', 1.9, 9.2, (7.3, -3.4, 0), 'pierre', 10), ('cyl', 2.05, .3, (7.3, -3.4, 9.1), 'creme', 10), ('fleche', 7.3, -3.4, 9.4, 2.15, 1.5, 10, {'couleurs': ('zinc', 'metal')}), ('bloc', -1.6, -5.9, .05, 1.6, -4.4, .2, 'creme'), ('bloc', -2.0, -5.4, .05, 2.0, -4.4, .12, 'creme'),
            ('bloc', -9.2, -4.0, 0, -7.4, 4.6, 3.0, 'pierre', {'haut': 'zinc'}), ('quad', -9.1, .4, -7.6, 2.6, -4.05, 'vert_fonce'), ('quad', 6.95, 2.2, 7.65, 3.7, -5.34, 'fenetre_chaude', True), ('quad', 6.95, 6.0, 7.65, 7.5, -5.34, 'verre'), ('bloc', -9.35, -4.15, 2.95, -7.4, 4.75, 3.15, 'creme'), ('souche', -4.4, .9, 9.2, 1.6, .6, 2.1, 'crepi', 3), ('souche', 4.0, .9, 9.2, 1.6, .6, 2.1, 'crepi', 3),
            ('bac', -3.2, -5.2, 1.2, .6, .05, 'pierre', 'cypres'), ('bac', 3.2, -5.2, 1.2, .6, .05, 'pierre', 'cypres')])

NEF = dict(etages=1, mur='pierre', socle='crepi', hsocle=.8, attique=0, descentes=False, bandeaux=None)
def lance(L, n, z, w, h): return [('lancette', L * (k + .5) / n, z, w, h) for k in range(n)]
PLOMB = ('zinc', 'metal')
q.batiment(
    'vieille_cathedrale', repere=True, taille=(24, 40, 40), graine=171, sol='pierre', note='Cathédrale : deux tours à flèche, grande rose allumée la nuit, trois porches, arcs-boutants, transept et chevet.',
    volumes=[
        dict(NEF, plan=(-10.6, -16.8, -4.0, -10.2), rez=19.5, toit=('rien',), chaines='creme', sur=dict(avant=[('portail_ogive', 3.3, 2.2, 4.3), ('lancette', 2.1, 8.4, 1.0, 5.0), ('lancette', 4.5, 8.4, 1.0, 5.0), ('bandeau', 6.6, 7.2, 'creme', .2, .3), ('bandeau', 6.6, 14.2, 'creme', .2, .3), ('lancette', 3.3, 15.2, 1.3, 3.6)],
             gauche=[('bandeau', 6.6, 7.2, 'creme', .2, .3), ('bandeau', 6.6, 14.2, 'creme', .2, .3), ('lancette', 3.3, 8.2, 1.1, 5.0), ('lancette', 3.3, 15.2, 1.3, 3.6)], droite=[('lancette', 3.3, 15.2, 1.2, 3.4)], arriere=[('lancette', 3.3, 13.2, 1.2, 4.6)])),
        dict(NEF, plan=(4.0, -16.8, 10.6, -10.2), rez=19.5, toit=('rien',), chaines='creme', sur=dict(avant=[('portail_ogive', 3.3, 2.2, 4.3), ('lancette', 2.1, 8.4, 1.0, 5.0), ('lancette', 4.5, 8.4, 1.0, 5.0), ('bandeau', 6.6, 7.2, 'creme', .2, .3), ('bandeau', 6.6, 14.2, 'creme', .2, .3), ('lancette', 3.3, 15.2, 1.3, 3.6)],
             droite=[('bandeau', 6.6, 7.2, 'creme', .2, .3), ('bandeau', 6.6, 14.2, 'creme', .2, .3), ('lancette', 3.3, 8.2, 1.1, 5.0), ('lancette', 3.3, 15.2, 1.3, 3.6)], gauche=[('lancette', 3.3, 15.2, 1.2, 3.4)], arriere=[('lancette', 3.3, 13.2, 1.2, 4.6)])),
        dict(NEF, plan=(-4.0, -16.2, 4.0, -10.0), rez=16.2, facades=dict(), toit=('deux_pans', dict(f=4.0, axe='y', debord=.05, rive=.25, matiere='ardoises', couleurs=PLOMB, n=4, pignon='.', bois='creme')),
             sur=dict(avant=[('portail_ogive', 4.0, 3.4, 5.9), ('rosace', 4.0, 11.6, 2.75, 12), ('bandeau', 8.0, 7.6, 'creme', .3, .35), ('bandeau', 8.0, 15.4, 'creme', .3, .35)] + [('lancette', 4.0, 16.7, 1.1, 2.4, False)])),
        dict(NEF, plan=(-4.6, -10.2, 4.6, 12.5), rez=14.2, toit=('deux_pans', dict(f=5.0, axe='y', debord=.3, rive=.1, matiere='ardoises', couleurs=PLOMB, n=6, pignon='.', bois='creme')),
             sur=dict(droite=[('lancette', x, 9.0, 1.2, 4.4) for x in (2.2, 5.4, 8.6, 21.0)], gauche=[('lancette', x, 9.0, 1.2, 4.4) for x in (1.7, 14.1, 17.3, 20.5)])),
        dict(NEF, plan=(-8.6, -10.2, -4.6, 12.0), rez=6.6, toit=('rien',), sur=dict(gauche=[('lancette', x, 1.9, 1.2, 3.9) for x in (1.9, 13.2, 16.4, 19.6)])),
        dict(NEF, plan=(4.6, -10.2, 8.6, 12.0), rez=6.6, toit=('rien',), sur=dict(droite=[('lancette', x, 1.9, 1.2, 3.9) for x in (2.6, 5.8, 9.0, 20.4)])),
        dict(NEF, plan=(-11.4, .9, 11.4, 8.3), rez=13.6, chaines='creme', toit=('deux_pans', dict(f=4.6, axe='x', debord=.3, rive=.15, matiere='ardoises', couleurs=PLOMB, n=6, pignon='.', bois='creme')),
             sur=dict(droite=[('rosace', 3.7, 10.2, 1.7, 8), ('portail_ogive', 3.7, 1.8, 4.2), ('bandeau', 7.4, 7.2, 'creme', .2, .3)], gauche=[('rosace', 3.7, 10.2, 1.7, 8), ('lancette', 2.4, 2.0, 1.1, 4.6), ('lancette', 5.0, 2.0, 1.1, 4.6), ('bandeau', 7.4, 7.2, 'creme', .2, .3)],
                      avant=[('lancette', 1.6, 8.0, 1.1, 4.6), ('lancette', 21.2, 8.0, 1.1, 4.6)], arriere=[('lancette', 1.6, 8.0, 1.1, 4.6), ('lancette', 21.2, 8.0, 1.1, 4.6)])),
        dict(NEF, plan=(-4.6, 12.4, 4.6, 16.8), rez=12.6, coins={'ard': 2.6, 'arg': 2.6}, toit=('rien',), sur=dict(arriere=[('lancette', 2.0, 7.6, 1.4, 4.2, True)], ard=[('lancette', 1.84, 7.6, 1.2, 4.2, True)], arg=[('lancette', 1.84, 7.6, 1.2, 4.2, True)])),
        dict(NEF, plan=(-8.6, 11.9, 8.6, 19.6), rez=5.6, coins={'ard': 4.4, 'arg': 4.4}, toit=('rien',), sur=dict(arriere=lance(8.4, 3, 1.4, 1.1, 3.4), ard=lance(6.2, 2, 1.4, 1.1, 3.4), arg=lance(6.2, 2, 1.4, 1.1, 3.4))),
    ],
    pieces=[('bloc', -10.9, -20, 0, 10.9, -16.6, .18, 'creme'), ('bloc', -10.4, -19.2, .18, 10.4, -16.6, .34, 'pierre'), ('bloc', -9.9, -18.4, .34, 9.9, -16.6, .5, 'creme'),
            ('clocher', -7.3, -13.5, 19.5, 6.6, 5.2, 14.0), ('clocher', 7.3, -13.5, 19.5, 6.6, 5.2, 12.6),
            ('pan', (-8.9, 12.1, 6.4), (-8.9, -10.2, 6.4), (-4.6, -10.2, 8.5), (-4.6, 12.1, 8.5), 'ardoises', PLOMB, 4), ('pan', (8.9, -10.2, 6.4), (8.9, 12.1, 6.4), (4.6, 12.1, 8.5), (4.6, -10.2, 8.5), 'ardoises', PLOMB, 4)]
           + [('arc_boutant', s * 9.6, y, s) for s in (-1, 1) for y in (-6.6, -2.6, 10.6)]
           + [('quatre_pans', [(-4.6, 12.0), (4.6, 12.0), (4.6, 14.2), (2.0, 16.8), (-2.0, 16.8), (-4.6, 14.2)], 12.6, 3.0, .25, 'ardoises', PLOMB, 4, None, .12),
              ('quatre_pans', [(-8.6, 11.0), (8.6, 11.0), (8.6, 15.2), (4.2, 19.6), (-4.2, 19.6), (-8.6, 15.2)], 5.6, 2.2, .3, 'ardoises', PLOMB, 3, None, .45),
              ('bloc', -.9, 3.7, 17.6, .9, 5.5, 20.4, 'creme'), ('fleche', 0, 4.6, 20.4, 1.25, 8.5, 8, {'couleurs': PLOMB})],
    loin=[('bloc', -10.6, -16.8, 19.5, -4.0, -10.2, 24.7, 'pierre'), ('bloc', 4.0, -16.8, 19.5, 10.6, -10.2, 24.7, 'pierre'), ('fleche', -7.3, -13.5, 24.7, 3.2, 14.0, 6, {'couleurs': PLOMB}), ('fleche', 7.3, -13.5, 24.7, 3.2, 12.6, 6, {'couleurs': PLOMB}), ('fleche', 0, 4.6, 17.6, 1.4, 11.3, 5, {'couleurs': PLOMB})])

# --- Petits lieux ------------------------------------------------------------------------------------------------------------------------------------
q.accessoire('vieille_puits', (3, 2.8, 3), 'basse', pieces=[('margelle', 0, 0)], graine=3, note='Puits couvert de tuiles.')
q.accessoire('vieille_vasque', (4.6, 3.1, 4.6), 'basse', pieces=[('vasque', 0, 0)], graine=4, note='Fontaine de pierre à deux vasques.')
q.accessoire('vieille_arche', (4, 5, 1.8), 'aucune', cases=(1, 1), graine=6, note='Arche entre deux maisons, au-dessus d’un passage de 2,8 m. Ne bloque rien : les murs voisins le font.', pieces=[
    ('bloc', -2.0, -.6, 0, -1.4, .6, 3.3, 'pierre'), ('bloc', 1.4, -.6, 0, 2.0, .6, 3.3, 'pierre'), ('bloc', -2.0, -.6, 3.3, 2.0, .6, 4.1, 'creme', {'sans': ''}),
    ('face', [(-1.4, -.6, 2.6), (-1.0, -.6, 3.1), (-.5, -.6, 3.3), (-2.0, -.6, 3.3), (-2.0, -.6, 2.6)], 'creme'), ('face', [(1.4, -.6, 2.6), (2.0, -.6, 2.6), (2.0, -.6, 3.3), (.5, -.6, 3.3), (1.0, -.6, 3.1)], 'creme'),
    ('face', [(-1.4, .6, 2.6), (-2.0, .6, 2.6), (-2.0, .6, 3.3), (-.5, .6, 3.3), (-1.0, .6, 3.1)], 'creme'), ('face', [(1.4, .6, 2.6), (1.0, .6, 3.1), (.5, .6, 3.3), (2.0, .6, 3.3), (2.0, .6, 2.6)], 'creme'),
    ('deux_pans', -2.0, -.6, 2.0, .6, 4.1, .55, 'x', .15, 0, 'tuiles', None, 3, 'creme', {'pignon': '.'}), ('lanterne_pendue', 0, 0, 2.55)])

if __name__ == '__main__':
    q.fabriquer()
