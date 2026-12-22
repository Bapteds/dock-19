"""Publie les personnages et les animations fournis, sans les ouvrir dans Blender (squelettes intacts)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import clan

SOURCES = os.path.join(clan.ROOT, 'assets-src', 'personnages')
for asset_id in (
    'homme_main_1', 'homme_main_2', 'homme_main_3', 'frappe_1', 'frappe_2',
    'policier_1', 'policier_2', 'passant_1', 'passante_1', 'passante_2',
    'animations_m', 'animations_f',
):
    clan.publish_existing(asset_id, os.path.join(SOURCES, asset_id + '.glb'))
