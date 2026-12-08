# ÉCHO — la grotte qui chante

Un jeu d'écholocation pour Windows, en C++ natif (Win32 + GDI + waveOut), sans moteur ni bibliothèque externe.

Tu es une chauve-souris aveugle dans une grotte plongée dans le noir complet. Pour voir, tu cries :
l'onde sonore se propage, rebondit sur la roche et dessine les parois pendant quelques secondes.
Mais les **rôdeurs** qui hantent la grotte sont aveugles eux aussi… et ils entendent chacun de tes échos.

**Jouer :** télécharge [`dist/Echo.exe`](dist/Echo.exe) et lance-le. Aucune installation, aucune DLL à ajouter
(Windows 10 ou 11 en 64 bits ; il ne dépend que de DLL système, donc 7 et 8 devraient convenir aussi). Un casque est vivement conseillé : le son est ta vue.

## But

1. Trouve les **cristaux** : chacun chante une note continue. Suis son chant (gauche/droite dans le casque,
   plus fort quand tu t'approches, étouffé quand la roche est entre vous).
2. Quand tous sont ramassés, la **sortie** s'ouvre : suis le souffle du vent (une flèche verte l'indique aussi).
3. Chaque niveau est généré au hasard, plus grand, avec plus de cristaux et des rôdeurs plus rapides.

## Commandes

| Touche | Action |
| --- | --- |
| ZQSD / WASD / Flèches | voler (clavier AZERTY et QWERTY) |
| Espace | lancer un écho — révèle la grotte, mais les rôdeurs l'entendent |
| Maj | vol rapide — tes battements d'ailes s'entendent de loin |
| E | lancer un caillou : il fait diversion et éclaire un peu les alentours |
| Échap | pause (reprendre, menu, quitter) |
| F11 ou Alt+Entrée | plein écran |

## Ce qu'il faut savoir

- Le cœur qui bat de plus en plus vite : un rôdeur est tout proche.
- Les rôdeurs cliquettent en se déplaçant ; un grognement veut dire qu'ils t'ont entendu.
- La roche étouffe le son : derrière une paroi, ils t'entendent moins loin.
- Une silhouette rouge révélée par l'écho est une image figée : le rôdeur a pu bouger depuis.
- Trois vies par partie, trois cailloux par niveau. Le record est enregistré dans `%APPDATA%\EchoGrotte`.

## Sous le capot

- `src/game.cpp` : génération de grottes (automate cellulaire sur une grille grossière, agrandie puis lissée),
  sonar à 720 rayons avec deux réflexions, IA des rôdeurs (errance, chasse au bruit, fouille) avec
  recherche de chemin sur un graphe de navigation adapté à la taille des corps, rendu logiciel 640×360.
- `src/synth.cpp` : tous les sons sont synthétisés au lancement (aucun fichier audio), mixés en stéréo
  avec panoramique, filtre passe-bas d'occlusion, délais d'écho et réverbération de grotte.
- `src/main_win32.cpp` : fenêtre, clavier, affichage mis à l'échelle en pixels entiers, texte GDI net,
  audio waveOut dans un thread dédié.
- `tools/headless.cpp` : banc d'essai Linux qui fait tourner le vrai code du jeu avec un bot,
  enregistre images et son, et mesure les performances.

## Compiler

Depuis Linux (ou WSL), avec MinGW-w64 :

```sh
sudo apt install g++-mingw-w64-x86-64-posix
./build.sh          # produit dist/Echo.exe
```

Sous Windows avec MSYS2 (terminal UCRT64 ou MINGW64), ça devrait marcher aussi (non testé) :
`pacman -S mingw-w64-ucrt-x86_64-gcc`, puis `CXX_WIN=g++ WINDRES=windres ./build.sh`.

Tester sans Windows : `build/headless shots <dossier>` (captures + son) ou `build/headless sim 600`
(partie simulée par le bot, avec statistiques).
