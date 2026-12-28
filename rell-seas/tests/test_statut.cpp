// g++ -std=c++17 tests/test_statut.cpp -o /tmp/t && /tmp/t
#include <cstdio>
#include "../statut.h"
static int echecs = 0;
#define VERIF(x) do { if (!(x)) { ++echecs; std::printf("ECHEC ligne %d : %s\n", __LINE__, #x); } } while (0)
int main() {
    const long long U = 2738929784;
    // Réponses réelles relevées le 28/12/2026, avant la sortie.
    const std::string vide = R"({"previousPageCursor":null,"nextPageCursor":null,"data":[]})";
    const std::string masque = R"({"data":[{"id":0,"rootPlaceId":0,"name":"[TITLE UNAVAILABLE]","creator":{"id":0},"price":null,"playing":0,"visits":0,"updated":"0001-01-01T05:51:00Z"}]})";
    // Même forme que celle d'un jeu public.
    const std::string publie = R"({"previousPageCursor":"x","data":[{"id":5,"name":"a"},{"id":2738929784,"name":"RELL Seas","creator":{"id":11020595}}]})";
    const std::string autre = R"({"data":[{"id":27389297840,"name":"b","description":"\"id\":2738929784"}]})";
    const std::string visible = R"({"data":[{"id":2738929784,"rootPlaceId":7089993809,"description":"\"visits\": 99","price":null,"playing":12,"visits":3456,"updated":"2026-12-24T10:00:00Z"}]})";
    const std::string payant = R"({"data":[{"id":2738929784,"rootPlaceId":7089993809,"price":400,"playing":12,"visits":3456}]})";

    Resultat r = interpreter(vide, masque, U);
    VERIF(r.etat == Etat::PasSorti && r.joueurs == -1 && r.visites == -1 && r.maj.empty());
    r = interpreter(publie, visible, U);
    VERIF(r.etat == Etat::Sorti && r.joueurs == 12 && r.visites == 3456 && r.maj == "2026-12-24T10:00:00Z");
    VERIF(interpreter(publie, "", U).etat == Etat::Sorti);
    VERIF(interpreter(publie, payant, U).etat == Etat::Incertain);
    VERIF(interpreter(autre, masque, U).etat == Etat::Incertain);
    VERIF(interpreter(vide, visible, U).etat == Etat::Incertain);
    VERIF(interpreter(vide, "", U).etat == Etat::PasSorti);
    // Une réponse vide ou cassée ne doit jamais donner « pas encore ».
    for (const char* s : {"", "[]", "<html>", "{\"data\":", "{\"data\":[", "{\"data\":null}", "{\"errors\":[{\"code\":0}]}"})
        VERIF(interpreter(s, masque, U).etat == Etat::Erreur);
    std::printf(echecs ? "%d echec(s)\n" : "OK\n", echecs);
    return echecs != 0;
}
