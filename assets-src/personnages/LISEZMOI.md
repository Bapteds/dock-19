# Personnages prêts à l'emploi

Source : « Ultimate Modular Men » et « Ultimate Modular Women » de Quaternius (https://quaternius.com).
Licence CC0 1.0 : usage commercial libre, sans crédit obligatoire.
Copies récupérées sur GitHub : trebeljahr/quaternius-showcase (tenues) et AtiaAbk/2x12-vision (squelettes et animations).
Modifications : tenues rattachées aux squelettes animés, maillage unique, couleurs dans les sommets, recoloration.

| Fichier | Rôle | Animations |
|---|---|---|
| homme_main_1, 2, 3 | Équipe du joueur | animations_m |
| frappe_1, 2 | Gang de la Banlieue | animations_m |
| policier_1 | Police, homme | animations_m |
| policier_2 | Police, femme | animations_f |
| passant_1 | Passant | animations_m |
| passante_1, 2 | Passantes | animations_f |

Un personnage = 1 maillage, 1 matériau, 5 200 à 7 900 triangles, environ 1,85 m. Il regarde vers +Z dans Three.js.
Les fichiers de personnages n'ont pas d'animation : elles sont dans `animations_m.glb` et `animations_f.glb`, à charger une seule fois et à jouer sur tous les personnages du même squelette (mêmes noms d'os).

## Correspondance des animations
| Nom du jeu | Animation du pack |
|---|---|
| idle | Idle_Neutral |
| walk | Walk |
| run | Run |
| aim | Idle_Gun_Pointing |
| shoot | Idle_Gun_Shoot |
| shoot_run | Run_Shoot |
| melee | Sword_Slash (batte), Punch_Right (mains nues) |
| hit | HitRecieve, HitRecieve_2 |
| down | Death, figée sur la dernière image |
| dodge | Roll |
| interact | Interact |
| crouch, reload, carry | absentes, à créer |

Os qui reçoit l'arme : `Wrist.R` (Three.js le renomme `WristR`).
Limite connue : les doigts des trois femmes sont un peu déformés, invisible à la distance de jeu.
