# RELL Seas est-il sorti ?

Petite application Windows (Win32, sans installation) : lance `RellSeasSorti.exe`,
puis **Actualiser** ou **F5** pour revérifier.

- **PAS ENCORE** : le jeu n'est pas dans les jeux publics du groupe officiel.
- **OUI !** : il y est.
- **À VÉRIFIER** : cas ambigu (jeu payant, page visible mais pas publique, autre jeu publié).
- **ERREUR** : Roblox est injoignable ou a mal répondu.

Source : la liste des jeux publics du groupe Roblox RELL Seas (11020595), dont la page
désigne le jeu officiel 7089993809. Les imitations sont donc ignorées.

Compilation sous Linux : `apt install g++-mingw-w64-x86-64 && ./build.sh`
Tests : `g++ -std=c++17 tests/test_statut.cpp -o /tmp/t && /tmp/t`
