# Cap Tempête

Jeu de bataille royale en 3D dans le navigateur, en HTML, CSS et JavaScript. Aucun outil à installer : ouvre `index.html` dans Chrome, Edge ou Firefox.

Tu sautes d'un hydravion sur une île bretonne, tu fouilles les coffres, tu bâtis et tu affrontes 9, 19 ou 29 bots pendant que la tempête se resserre.

## Commandes (clavier AZERTY)

| Touche | Action |
| --- | --- |
| Z Q S D | Bouger |
| Maj / C | Courir / s'accroupir |
| Espace | Sauter, ouvrir le cerf-volant |
| Clic gauche / droit | Tirer / viser |
| 1 à 5, molette | Outil et armes |
| R / E | Recharger / ouvrir ou prendre |
| A | Mode construction |
| F X V G | Mur, sol, rampe, toit |
| Clic droit (construction) | Bois ou pierre |
| B | Changer un mur bâti en porte ou en fenêtre |
| 6 / 7 | Sardines (vie) / thermos (armure) |
| Tab / Échap | Carte / pause |

Des commandes tactiles s'affichent sur téléphone et tablette.

## Où modifier quoi

| Fichier | Contenu |
| --- | --- |
| `js/weapons.js` | Armes (`WEAPONS`), raretés, butin, effets |
| `js/storm.js` | Paliers de la tempête (`PHASES`) |
| `js/bots.js` | Niveaux (`DIFFS`) et comportement des bots |
| `js/build.js` | Pièces, solidité (`STYLES`), écroulement |
| `js/world.js` | Relief, lieux (`POIS`), villages, collisions |
| `js/actors.js` | Personnages, physique, inventaire |
| `js/ui.js`, `js/audio.js`, `js/main.js` | Interface, sons, caméra et commandes |

`vendor/` contient Three.js r160 (licence MIT) et les polices Big Shoulders Display et Barlow (licence OFL).
