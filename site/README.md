# RELL Seas est-il sorti ? (site)

- `public/index.html` : la page, avec le bouton **Actualiser**.
- `netlify/functions/statut.mts` : `/api/statut`, qui demande à Roblox si le jeu officiel
  figure parmi les jeux publics du groupe RELL Seas (réponse partagée pendant 10 s).

Projet Netlify : `rell-seas-sorti`. Tests : `node --test tests/statut.test.mts`

Polices : Lilita One et Figtree (licence SIL OFL 1.1).
