"""Les 4 armes. Origine dans la main, canon vers -Y, côté droit (éjection) = x négatif."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def poignee_rayee(x, pts, color, n=3):
    """Stries sombres sur les deux joues d'une poignée, quad (a, z) bas arrière, bas avant, haut avant, haut arrière."""
    p = [(-a, z) for a, z in pts]
    for s in (1, -1):
        q = [(s * x, *p[i]) for i in ((1, 0, 3, 2) if s > 0 else (0, 1, 2, 3))]
        for k in range(n):
            v = (k + 0.5) / n
            plaque(q, 0.12, 0.88, v - 0.28 / n, v + 0.28 / n, color, 0.001)


def pistolet():
    debut()
    # Glissière claire : le pistolet se lit comme un éclat d'acier court.
    profil([(-.058, .036), (.172, .036), (.176, .042), (.176, .062), (.166, .070), (-.048, .070), (-.060, .058)], .019, 'acier', .005)
    profil([(-.050, .014), (.030, .014), (.150, .020), (.150, .037), (-.062, .037)], .017, 'metal_fonce', .003)
    profil([(-.034, .022), (.028, .022), (.006, -.086), (-.060, -.086), (-.058, -.070)], .019, 'noir', .005)
    poignee_rayee(.019, [(-.050, -.072), (-.002, -.072), (.016, .008), (-.030, .008)], 'bois', 3)
    bloc(-.017, .017, -.012, .064, -.094, -.085, 'metal_fonce')
    # Pontet et détente.
    barre((0, -.024, -.024), (0, -.076, -.024), .010, .006, 'metal_fonce')
    barre((0, -.076, -.026), (0, -.082, .018), .010, .006, 'metal_fonce')
    barre((0, -.040, .016), (0, -.046, -.014), .007, .006, 'acier')
    # Stries d'armement, fenêtre d'éjection, bouche, visée, chien.
    for s in 'rl':
        q = face(-.019, .019, .012, .052, .042, .063, s)
        for k in range(3):
            plaque(q, .1 + k * .3, .25 + k * .3, 0, 1, 'metal_fonce', .001)
    plaque(face(-.019, .019, -.075, -.025, .046, .064, 'l'), 0, 1, 0, 1, 'noir', .001)
    plaque(face(-.013, .004, -.075, -.025, .05, .070, 'u'), 0, 1, 0, 1, 'noir', .001)
    tour([(.170, .012), (.181, .012)], 8, 'metal_fonce', z=.053)
    tour([(.175, .007), (.182, .007)], 6, 'noir', z=.053)
    bloc(-.003, .003, -.166, -.154, .070, .077, 'noir', 'd')
    bloc(-.011, .011, .034, .044, .069, .077, 'noir', 'd')
    bloc(-.005, .005, .056, .070, .040, .060, 'metal_fonce')
    fusion('arme_pistolet')
    clan.empty('bouche', (0, -.183, .053))
    clan.empty('ejection', (-.022, -.050, .058))
    exporter('arme_pistolet')


def fusil_pompe():
    debut()
    # Crosse et poignée d'un seul morceau de bois.
    profil([(.020, .078), (.020, .022), (-.022, -.034), (-.060, -.046), (-.086, -.018), (-.312, -.092), (-.312, .034), (-.085, .058), (-.035, .080)],
           .021, 'bois', .007)
    profil([(-.311, -.095), (-.330, -.092), (-.330, .036), (-.311, .037)], .022, 'rouge_fonce', .004)
    # Boîtier.
    profil([(-.030, .024), (.180, .024), (.190, .034), (.190, .088), (.178, .096), (-.010, .096), (-.040, .078)], .022, 'metal_fonce', .006)
    plaque(face(-.022, .022, -.135, -.055, .052, .080, 'l'), 0, 1, 0, 1, 'noir', .001)
    plaque(face(-.016, .016, -.17, .0, .03, .096, 'u'), .25, .75, .05, .95, 'gris', .001)
    barre((0, .012, -.016), (0, -.050, -.016), .010, .006, 'metal_fonce')
    barre((0, -.050, -.018), (0, -.060, .028), .010, .006, 'metal_fonce')
    barre((0, -.018, .026), (0, -.024, -.006), .008, .006, 'acier')
    # Canon et tube magasin superposés.
    tour([(.185, .016), (.600, .013)], 8, 'gris', z=.076)
    tour([(.590, .017), (.620, .017)], 8, 'metal_fonce', z=.076)
    tour([(.610, .010), (.621, .010)], 6, 'noir', z=.076)
    tour([(.185, .013), (.530, .013), (.545, .008)], 6, 'metal_fonce', z=.042)
    bloc(-.016, .016, -.515, -.495, .030, .092, 'metal_fonce')
    bloc(-.004, .004, -.608, -.594, .090, .102, 'laiton', 'd')
    # Pompe large, rainurée.
    tour([(.255, .022), (.268, .029), (.402, .029), (.415, .022)], 8, 'bois_clair', z=.046)
    for k in range(4):
        a = .283 + k * .032
        tour([(a, .0305), (a + .010, .0305)], 8, 'bois_fonce', z=.046, bouts=False)
    # Cartouches de réserve sur le flanc gauche.
    bloc(.021, .025, -.160, -.020, .036, .078, 'noir', 'l')
    for k in range(4):
        a = .036 + k * .034
        tour([(.044, .011), (.092, .011)], 6, 'rouge', x=.034, z=-a, axe='z')
        tour([(.030, .012), (.044, .012)], 6, 'laiton', x=.034, z=-a, axe='z', bouts=False)
    fusion('arme_fusil_pompe')
    clan.empty('bouche', (0, -.622, .076))
    clan.empty('ejection', (-.026, -.095, .066))
    clan.empty('main_gauche', (0, -.335, .030))
    exporter('arme_fusil_pompe')


def pm():
    debut()
    # Boîtier trapu, chargeur courbe démesuré : silhouette en « L » de profil, tube épais vu de dessus.
    profil([(-.095, .030), (.170, .030), (.178, .040), (.178, .094), (.166, .106), (-.080, .106), (-.100, .088)], .027, 'gris_fonce', .008)
    profil([(-.070, .012), (.115, .012), (.115, .034), (-.085, .034)], .022, 'tissu_kaki', .004)
    profil([(-.026, .016), (.026, .016), (.004, -.090), (-.052, -.090)], .020, 'tissu_kaki', .006)
    poignee_rayee(.020, [(-.042, -.078), (-.002, -.078), (.014, .0), (-.024, .0)], 'noir', 3)
    # Chargeur : bas à z = -0,21.
    av = [(.126, .020), (.130, -.070), (.144, -.145), (.166, -.205)]
    ar = [(.128, -.215), (.104, -.150), (.090, -.072), (.086, .020)]
    profil(av + ar, .014, 'acier', .003)
    barre((0, -.112, -.082), (0, -.110, -.112), .034, .052, 'rouge')
    profil([(.080, .026), (.084, -.012), (.132, -.012), (.132, .026)], .019, 'gris_fonce')
    # Manchon ajouré, canon.
    tour([(.170, .024), (.268, .024), (.276, .019)], 8, 'metal', z=.070)
    for k in range(3):
        a = .186 + k * .029
        for s in 'rl':
            plaque(face(-.0222, .0222, -a - .016, -a, .063, .077, s), 0, 1, 0, 1, 'noir', .0012)
        plaque(face(-.007, .007, -a - .016, -a, .07, .0922, 'u'), 0, 1, 0, 1, 'noir', .0012)
    tour([(.270, .012), (.312, .012)], 8, 'noir', z=.070)
    tour([(.305, .007), (.313, .007)], 6, 'gris', z=.070)
    # Poignée avant.
    profil([(.226, .052), (.198, .052), (.194, -.040), (.222, -.040)], .014, 'tissu_kaki', .004)
    # Crosse filaire.
    for x in (-.018, .018):
        barre((x, .090, .078), (x, .182, .066), .008, .008, 'acier')
    profil([(-.180, .082), (-.190, .082), (-.190, -.018), (-.180, -.018)], .024, 'noir')
    barre((0, .182, .0), (0, .085, .046), .008, .008, 'acier')
    # Pontet, détente, levier, visée, fenêtre d'éjection.
    barre((0, -.022, -.030), (0, -.082, -.030), .010, .006, 'gris_fonce')
    barre((0, -.044, .014), (0, -.050, -.018), .008, .006, 'acier')
    bloc(.026, .036, -.120, -.104, .078, .092, 'acier', 'l')
    plaque(face(-.027, .027, -.075, -.015, .060, .088, 'l'), 0, 1, 0, 1, 'laiton', .001)
    plaque(face(-.019, .019, -.150, .060, .05, .106, 'u'), .3, .7, 0, 1, 'metal', .001)
    bloc(-.004, .004, -.160, -.148, .106, .120, 'noir', 'd')
    bloc(-.012, .012, .050, .062, .105, .118, 'noir', 'd')
    fusion('arme_pm')
    clan.empty('bouche', (0, -.314, .070))
    clan.empty('ejection', (-.031, -.045, .076))
    clan.empty('main_gauche', (0, -.208, .004))
    exporter('arme_pm')


def batte():
    debut()
    n = 10
    tour([(-.120, .014), (-.114, .024), (-.100, .024), (-.092, .016)], n, 'bois_fonce')
    # Ruban de prise, spires alternées.
    for k in range(6):
        a = -.093 + k * .040
        tour([(a, .0165), (a + .034, .0180), (a + .040, .0165)], n, 'rouge_fonce' if k % 2 else 'noir', bouts=False)
    tour([(.138, .0150), (.260, .019), (.400, .029), (.500, .0365), (.560, .039)], n, 'bois_clair')
    tour([(.560, .0395), (.580, .0395)], n, 'noir')
    tour([(.580, .0390), (.690, .0390), (.718, .033), (.730, .020)], n, 'bois_clair')
    # Anneau de marque inventée.
    tour([(.600, .0397), (.628, .0397)], n, 'rouge', bouts=False)
    fusion('arme_batte')
    clan.empty('bouche', (0, -.730, 0))
    exporter('arme_batte')


pistolet()
fusil_pompe()
pm()
batte()
