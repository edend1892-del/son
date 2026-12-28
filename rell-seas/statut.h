// Interprétation des réponses de l'API Roblox (sans dépendance à Windows, donc testable partout).
#pragma once
#include <cstdlib>
#include <string>

enum class Etat { Sorti, PasSorti, Incertain, Erreur };

struct Resultat {
    Etat etat = Etat::Erreur;
    std::wstring detail;
    std::string maj;                            // date ISO 8601
    long long joueurs = -1, visites = -1;
};

// Position juste après `"cle":`. Dans une chaîne JSON les guillemets sont échappés,
// donc ce motif ne peut pas apparaître dans une description de jeu.
inline size_t apresCle(const std::string& j, const std::string& cle, size_t debut = 0) {
    const std::string motif = "\"" + cle + "\"";
    for (size_t p = j.find(motif, debut); p != std::string::npos; p = j.find(motif, p + 1)) {
        size_t q = j.find_first_not_of(" \t\r\n", p + motif.size());
        if (q != std::string::npos && j[q] == ':') return j.find_first_not_of(" \t\r\n", q + 1);
    }
    return std::string::npos;
}

inline long long lireNombre(const std::string& j, const std::string& cle) {
    size_t p = apresCle(j, cle);
    if (p == std::string::npos || j[p] < '0' || j[p] > '9') return -1;
    return std::strtoll(j.c_str() + p, nullptr, 10);
}

inline std::string lireTexte(const std::string& j, const std::string& cle) {
    size_t p = apresCle(j, cle);
    if (p == std::string::npos || j[p] != '"') return "";
    size_t f = j.find('"', p + 1);
    return f == std::string::npos ? "" : j.substr(p + 1, f - p - 1);
}

// groupe : jeux publics du groupe officiel ; infos : /v1/games (facultatif, "" si indisponible).
//
// On n'utilise pas multiget-playability-status : sans compte connecté, Roblox y répond
// « GuestProhibited » pour tous les jeux, y compris ceux qui sont encore privés.
inline Resultat interpreter(const std::string& groupe, const std::string& infos, long long univers) {
    Resultat r;
    const bool visible = lireNombre(infos, "rootPlaceId") > 0;   // 0 tant que Roblox masque la page
    if (visible) {
        r.maj = lireTexte(infos, "updated");
        r.joueurs = lireNombre(infos, "playing");
        r.visites = lireNombre(infos, "visits");
    }

    const size_t d = apresCle(groupe, "data");
    const size_t e = d == std::string::npos || groupe[d] != '[' ? std::string::npos
                                                                : groupe.find_first_not_of(" \t\r\n", d + 1);
    if (e == std::string::npos) {
        r.detail = L"Réponse de Roblox incompréhensible. Réessaie plus tard.";
        return r;
    }
    bool public_ = false;
    for (size_t p = apresCle(groupe, "id", d); p != std::string::npos && !public_; p = apresCle(groupe, "id", p))
        public_ = std::strtoll(groupe.c_str() + p, nullptr, 10) == univers;

    if (public_ && lireNombre(infos, "price") > 0) {
        r.etat = Etat::Incertain;
        r.detail = L"Le jeu est public, mais payant : c'est peut-être un accès anticipé.";
    } else if (public_) {
        r.etat = Etat::Sorti;
        r.detail = L"Le jeu est ouvert au public sur Roblox.";
    } else if (groupe[e] != ']') {
        r.etat = Etat::Incertain;
        r.detail = L"Le groupe officiel a publié un autre jeu. Va voir la page Roblox.";
    } else if (visible) {
        r.etat = Etat::Incertain;
        r.detail = L"La page du jeu est devenue visible, mais il n'est pas encore public.";
    } else {
        r.etat = Etat::PasSorti;
        r.detail = L"Le jeu n'est pas encore public sur Roblox.";
    }
    return r;
}
