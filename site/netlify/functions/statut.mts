// Interroge Roblox côté serveur : Roblox n'autorise pas les appels directs depuis un autre site.
const GROUPE = 11020595; // groupe officiel RELL Seas
const UNIVERS = 2738929784; // jeu officiel (place 7089993809)

export type Etat = "sorti" | "pas-sorti" | "incertain" | "erreur";
export interface Resultat {
  etat: Etat;
  detail: string;
  joueurs?: number;
  visites?: number;
  maj?: string;
}

// groupe : jeux publics du groupe ; infos : /v1/games (facultatif, null si indisponible).
// On n'utilise pas multiget-playability-status : sans compte connecté, Roblox y répond
// « GuestProhibited » pour tous les jeux, y compris ceux qui sont encore privés.
export function interpreter(groupe: any, infos: any): Resultat {
  if (!Array.isArray(groupe?.data))
    return { etat: "erreur", detail: "Roblox a donné une réponse incompréhensible. Réessaie plus tard." };

  const jeu = infos?.data?.[0];
  const visible = jeu?.rootPlaceId > 0; // 0 tant que Roblox masque la page
  const chiffres = visible ? { joueurs: jeu.playing, visites: jeu.visits, maj: jeu.updated } : {};
  const estPublic = groupe.data.some((j: any) => j?.id === UNIVERS);

  if (estPublic && jeu?.price > 0)
    return { etat: "incertain", detail: "Le jeu est public, mais payant : c'est peut-être un accès anticipé.", ...chiffres };
  if (estPublic) return { etat: "sorti", detail: "Le jeu est ouvert au public sur Roblox.", ...chiffres };
  if (groupe.data.length)
    return { etat: "incertain", detail: "Le groupe officiel a publié un autre jeu. Va voir la page Roblox." };
  if (visible)
    return { etat: "incertain", detail: "La page du jeu est devenue visible, mais il n'est pas encore public.", ...chiffres };
  return { etat: "pas-sorti", detail: "Le jeu n'est pas encore public sur Roblox." };
}

async function lire(chemin: string) {
  const r = await fetch("https://games.roblox.com" + chemin, { signal: AbortSignal.timeout(8000) });
  if (r.status === 429) throw new Error("Trop de demandes à la fois. Réessaie dans une minute.");
  if (!r.ok) throw new Error(`Roblox a renvoyé l'erreur ${r.status}. Réessaie plus tard.`);
  return r.json();
}

export default async () => {
  let resultat: Resultat;
  try {
    const [groupe, infos] = await Promise.all([
      lire(`/v2/groups/${GROUPE}/gamesV2?accessFilter=2&limit=50&sortOrder=Asc`),
      lire(`/v1/games?universeIds=${UNIVERS}`).catch(() => null), // chiffres en bonus
    ]);
    resultat = interpreter(groupe, infos);
  } catch (e: any) {
    const connu = e?.constructor === Error;
    resultat = { etat: "erreur", detail: connu ? e.message : "Roblox ne répond pas. Réessaie plus tard." };
  }
  const ok = resultat.etat !== "erreur";
  return Response.json(
    { ...resultat, verifieLe: new Date().toISOString() },
    {
      status: ok ? 200 : 502,
      headers: {
        "Cache-Control": "no-store",
        // Roblox limite à 30 demandes par minute : les visiteurs partagent une réponse de 10 s.
        "Netlify-CDN-Cache-Control": ok ? "public, durable, max-age=10" : "no-store",
      },
    },
  );
};

export const config = { path: "/api/statut", method: "GET" };
