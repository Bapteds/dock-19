"""Recettes d'un quartier : contrôle, modèle de près, version de loin, aperçus, export. Propriétaire : blender-ville.

    from _quartier import Quartier
    q = Quartier('lilas')
    q.batiment('lilas_maison_a', remplace='bloc_maison', graine=4, volumes=[...], pieces=[...])
    q.variante('lilas_maison_a2', 'lilas_maison_a', graine=9, miroir=True, echange={'creme': 'sauge'})
    q.fabriquer()
Lancer : node tools/blender/quartier.mjs lilas [identifiants]. Jamais Blender à la main : c'est la commande qui compresse et déclare.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _boite import Boite, clan  # noqa: E402

# Couleurs de murs et de toits permises. Une recette qui en sort est refusée : c'est ce qui fait reconnaître un quartier.
PALETTES = {
    'lilas': dict(murs='creme blanc_sale crepi_rose sauge pierre volet_bleu brique', toits='tuile_claire tuile_rose ardoise tuile', accents='vert volet_bleu rouge_fonce bois', lumiere='fenetre_chaude'),
    'cedres': dict(murs='blanc blanc_sale pierre creme bois_clair', toits='ardoise zinc tuile_claire gazon', accents='vert_fonce laiton bois', lumiere='fenetre_chaude'),
    'terrasses': dict(murs='blanc_sale beton_clair creme volet_bleu ocre crepi_vert', toits='gravier gazon zinc tuile_rose', accents='orange petrole jaune rouge', lumiere='fenetre_chaude, un peu de froide'),
    'corniche': dict(murs='blanc blanc_sale creme crepi_rose volet_bleu', toits='tuile_rose dalles zinc bois', accents='petrole rose neon_cyan neon_rose', lumiere='neon_rose et neon_cyan'),
    'affaires': dict(murs='gris_fonce gris_nuit ardoise pierre blanc_sale zinc metal_fonce', toits='gravier gazon zinc', accents='laiton verre_bleu', lumiere='fenetre_froide et neon_or'),
    'fonderies': dict(murs='brique brique_fonce tuile metal crepi rouille beton', toits='tole rouille zinc verre_bleu tuile', accents='orange jaune', lumiere='neon_orange'),
    'vieille': dict(murs='ocre creme crepi_rose pierre tuile_rose sauge crepi', toits='tuile_claire tuile_rose tuile zinc', accents='rouge_fonce vert_fonce volet_bleu bois', lumiere='fenetre_chaude, lanternes'),
    'zone': dict(murs='blanc_sale gris_clair volet_bleu orange zinc', toits='tole zinc gravier', accents='rouge jaune petrole', lumiere='neon_orange et neon_bleu'),
    'campagne': dict(murs='pierre creme bois bois_fonce crepi blanc_sale rouge_fonce', toits='tuile_claire tuile ardoise tole rouille', accents='vert_fonce rouge_fonce', lumiere='fenetre_chaude, rare'),
    'peripherie': dict(murs='crepi blanc_sale gris_clair metal volet_bleu brique', toits='tole zinc tuile_claire gravier', accents='orange jaune rouge', lumiere='neon_orange'),
    'bois': dict(murs='bois bois_clair bois_fonce pierre', toits='ardoise tuile gazon', accents='vert_fonce rouge_fonce', lumiere='fenetre_chaude, rare'),
    'cote': dict(murs='blanc_sale blanc volet_bleu bois_clair pierre rouge_fonce', toits='ardoise zinc tuile_rose', accents='bleu rouge', lumiere='fenetre_chaude, rare'),
    'ancienne': dict(murs='crepi brique crepi_bleu pierre crepi_vert creme', toits='tuile ardoise zinc gravier tuile_claire', accents='violet orange rouge_fonce', lumiere='fenetre_chaude'),
    'commun': None,
    'lieux': None,   # vague 5 : bâtiments où l'on entre, identifiants imposés par docs/grande-carte/ETAT-LIEUX.md
}


class Quartier:
    def __init__(self, ident):
        if ident not in PALETTES:
            raise SystemExit(f'[clan] {ident} refusé : quartier inconnu ({", ".join(PALETTES)})')
        self.id, self.palette, self.recettes = ident, PALETTES[ident], {}

    # --- déclarations --------------------------------------------------------------------------------
    def _pose(self, ident, r):
        if self.palette and not ident.startswith(self.id + '_'):
            raise SystemExit(f'[clan] {ident} refusé : un identifiant commence par « {self.id}_ »')
        if ident in self.recettes:
            raise SystemExit(f'[clan] {ident} refusé : recette écrite deux fois')
        self.recettes[ident] = r

    def batiment(self, ident, remplace=None, taille=None, **r):
        """`remplace` : le volume gris dont il prend l'emprise et la hauteur. Sinon `taille` = (largeur, hauteur, profondeur)."""
        w, h, d = clan.CATALOGUE[remplace]['size'] if remplace else taille
        self._pose(ident, dict(r, genre='batiment', taille=(w, h, d), remplace=remplace))

    def accessoire(self, ident, taille, couvre='basse', cases=None, pieces=(), **r):
        """Objet posé par les données : `couvre` = aucune, basse ou haute. 400 triangles."""
        self._pose(ident, dict(r, genre='accessoire', taille=taille, couvre=couvre, cases=cases, pieces=pieces))

    def variante(self, ident, base, echange=None, miroir=False, **r):
        """Même forme, autres couleurs (`echange` : {ancienne: nouvelle}), autre graine, ou image dans un miroir."""
        self._pose(ident, {**self.recettes[base], 'note': f'Variante de `{base}`.', **r, 'echange': echange or {}, 'miroir': miroir})

    # --- fabrication ---------------------------------------------------------------------------------------
    def _spec(self, r):
        w, h, d = r['taille']
        if r['genre'] == 'batiment':
            return dict(folder='ville', category='batiment', cells=[math.ceil(w), math.ceil(d)], size=[w, h, d], tris=6000 if r.get('repere') else r.get('tris', 3000), cover='mur', attach=r.get('attache', []), note=r.get('note', ''))
        return dict(folder='ville', category='accessoire', cells=list(r['cases'] or (max(1, math.ceil(w)), max(1, math.ceil(d)))), size=[w, h, d], tris=400, cover=r['couvre'], attach=r.get('attache', []), note=r.get('note', ''))

    def _controle(self, ident, r):
        if not self.palette or r['genre'] != 'batiment':
            return
        ok, e = set(self.palette['murs'].split()), r.get('echange', {})
        for v in r.get('volumes', ()):
            for k in ('mur', 'mur_rez'):
                c = e.get(v.get(k), v.get(k))
                if c and c not in ok and not (k == 'mur_rez' and v.get('libre')):
                    raise SystemExit(f"[clan] {ident} refusé : mur « {c} » hors de la palette du quartier ({self.palette['murs']})")

    def _monte(self, r, simple):
        clan.reset()
        b = self.b = Boite(r.get('graine', 1), simple)
        if r['genre'] == 'batiment' and not simple:
            b.dalle(r['taille'][0], r['taille'][2], r.get('sol', 'beton_clair'))
        for v in r.get('volumes', ()):
            b.volume(**{k: x for k, x in v.items() if k != 'libre'})
        for p in r.get('loin' if simple else 'pieces', ()):
            b.piece(p)
        if r.get('miroir'):
            if b.textes:
                raise SystemExit("[clan] variante refusée : un mot d'enseigne serait à l'envers dans un miroir")
            b.retourne()
        b.objet('corps', echange=r.get('echange'))
        for nom, p in (r.get('noeuds') or {}).items():
            clan.empty(nom, p)

    def fabriquer(self):
        args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
        voulus = [a for a in args if not a.startswith('--')] or list(self.recettes)
        for ident in voulus:
            if ident not in self.recettes:
                raise SystemExit(f'[clan] {ident} refusé : aucune recette de ce nom ({", ".join(self.recettes)})')
            r = self.recettes[ident]
            try:   # une recette ratée n'arrête pas les autres
                self._controle(ident, r)
                self._sort(ident, r, self._spec(r), False, '--sans-apercu' not in args)
                if r['genre'] == 'batiment':
                    s = self._spec(r)
                    self._sort(ident + '_loin', r, {**s, 'tris': 300 if r.get('repere') else 150, 'attach': [], 'note': f'Version de loin de `{ident}`.'}, True, False)
            except SystemExit as e:
                print(e if 'refusé' in str(e) else f'[clan] {ident} refusé : {e}', flush=True)

    def _sort(self, ident, r, spec, simple, vue):
        self._monte({**r, 'noeuds': None} if simple else r, simple)
        lo, hi = clan.bounds()
        w, h, d = r['taille']
        if not simple and r['genre'] == 'batiment' and (hi.x - lo.x < w * .97 or hi.y - lo.y < d * .97):
            raise SystemExit(f'[clan] {ident} refusé : emprise {hi.x - lo.x:.1f} × {hi.y - lo.y:.1f} m, il en faut {w} × {d}')
        if not simple and abs(hi.z - h) > max(1.0, h * .1):
            print(f'[clan] attention, {ident} : {hi.z:.1f} m de haut, prévu {h} m')
        clan.CATALOGUE[ident] = {**spec, 'size': [hi.x - lo.x, hi.z - lo.z, hi.y - lo.y]} if simple else spec
        if vue:
            clan.preview(ident)
            clan.preview(ident, suffix='_dos', front=False)
        if clan.triangles() > spec['tris']:
            print(f'[clan]   {ident}, triangles par pièce : ' + ', '.join(f'{k} {n}' for k, n in sorted(self.b.poids.items(), key=lambda x: -x[1])[:9]))
        clan.export(ident, render=False)
        print('@@SPEC ' + json.dumps({'id': ident, 'spec': spec, 'remplace': None if simple else r.get('remplace')}, ensure_ascii=False), flush=True)
