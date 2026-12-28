// RELL Seas est-il sorti ? — Win32 / GDI / WinHTTP
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <winhttp.h>
#include <string>
#include "statut.h"

static const long long UNIVERS = 2738929784;       // jeu officiel (place 7089993809)
static const wchar_t* GROUPE = L"11020595";        // groupe officiel RELL Seas
static const wchar_t* PAGE = L"https://www.roblox.com/games/7089993809";

#ifdef TEST_PORT   // version de test : serveur local à la place de Roblox
static const INTERNET_PORT PORT = TEST_PORT;
static const DWORD SECURISE = 0;
#define HOTE(h) L"127.0.0.1"
#else
static const INTERNET_PORT PORT = INTERNET_DEFAULT_HTTPS_PORT;
static const DWORD SECURISE = WINHTTP_FLAG_SECURE;
#define HOTE(h) h
#endif

enum { ID_ACTUALISER = 1, ID_PAGE = 2, WM_RESULTAT = WM_APP + 1 };

static HWND g_fen, g_btn, g_page;
static HFONT g_fTitre, g_fEtat, g_fTexte;
static Resultat g_res;
static bool g_enCours = false, g_aResultat = false;
static std::wstring g_heure;
static int g_dpi = 96;

static int px(int v) { return MulDiv(v, g_dpi, 96); }

static std::wstring milliers(long long v) {
    std::wstring s = std::to_wstring(v);
    for (int i = (int)s.size() - 3; i > 0; i -= 3) s.insert(i, 1, L'\u00A0');
    return s;
}

// Renvoie "" si tout va bien, sinon un message d'erreur.
static std::wstring telecharger(HINTERNET ses, const wchar_t* hote, const std::wstring& chemin, std::string& corps) {
    corps.clear();
    std::wstring err = L"Impossible de joindre Roblox. Vérifie ta connexion Internet.";
    HINTERNET con = WinHttpConnect(ses, hote, PORT, 0);
    HINTERNET req = con ? WinHttpOpenRequest(con, L"GET", chemin.c_str(), nullptr, WINHTTP_NO_REFERER,
                                             WINHTTP_DEFAULT_ACCEPT_TYPES, SECURISE | WINHTTP_FLAG_REFRESH) : nullptr;
    if (req && WinHttpSendRequest(req, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
        WinHttpReceiveResponse(req, nullptr)) {
        DWORD code = 0, t = sizeof code;
        WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &code, &t, nullptr);
        char buf[8192];
        DWORD lu = 0;
        bool ok;
        while ((ok = WinHttpReadData(req, buf, sizeof buf, &lu)) && lu) corps.append(buf, lu);
        if (code == 429) err = L"Trop de demandes : Roblox demande d'attendre une minute.";
        else if (code != 200) err = L"Roblox a renvoyé l'erreur " + std::to_wstring(code) + L". Réessaie plus tard.";
        else if (ok) err.clear();
    }
    if (req) WinHttpCloseHandle(req);
    if (con) WinHttpCloseHandle(con);
    return err;
}

static Resultat verifier() {
    Resultat r;
    HINTERNET ses = WinHttpOpen(L"RellSeasSorti/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0);
    if (!ses) // Windows antérieur à 8.1
        ses = WinHttpOpen(L"RellSeasSorti/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, nullptr, nullptr, 0);
    if (!ses) { r.detail = L"Impossible d'initialiser la connexion réseau."; return r; }
    WinHttpSetTimeouts(ses, 10000, 10000, 10000, 10000);

    std::string groupe, infos;
    r.detail = telecharger(ses, HOTE(L"games.roblox.com"),
                           std::wstring(L"/v2/groups/") + GROUPE + L"/gamesV2?accessFilter=2&limit=50&sortOrder=Asc", groupe);
    if (r.detail.empty()) {
        // Joueurs et visites sont un bonus : leur absence n'empêche pas de répondre.
        if (!telecharger(ses, HOTE(L"games.roblox.com"), L"/v1/games?universeIds=" + std::to_wstring(UNIVERS), infos).empty())
            infos.clear();
        r = interpreter(groupe, infos, UNIVERS);
    }
    WinHttpCloseHandle(ses);
    return r;
}

static DWORD WINAPI travail(void*) {
    Resultat* r = new Resultat(verifier());
    if (!PostMessageW(g_fen, WM_RESULTAT, 0, (LPARAM)r)) delete r;
    return 0;
}

static void actualiser() {
    if (g_enCours) return;
    HANDLE t = CreateThread(nullptr, 0, travail, nullptr, 0, nullptr);
    if (!t) return;
    CloseHandle(t);
    g_enCours = true;
    EnableWindow(g_btn, FALSE);
    SetWindowTextW(g_btn, L"Vérification…");
    InvalidateRect(g_fen, nullptr, FALSE);
}

static void texte(HDC dc, HFONT f, COLORREF c, int y, int h, const std::wstring& s, UINT opt = DT_SINGLELINE | DT_VCENTER) {
    RECT z;
    GetClientRect(g_fen, &z);
    z.left += px(24); z.right -= px(24); z.top = px(y); z.bottom = px(y + h);
    SelectObject(dc, f);
    SetTextColor(dc, c);
    DrawTextW(dc, s.c_str(), -1, &z, DT_CENTER | DT_NOPREFIX | DT_END_ELLIPSIS | opt);
}

static void dessiner(HDC dc) {
    RECT z;
    GetClientRect(g_fen, &z);
    HBRUSH fond = CreateSolidBrush(RGB(13, 27, 42));
    FillRect(dc, &z, fond);
    DeleteObject(fond);
    SetBkMode(dc, TRANSPARENT);
    const COLORREF blanc = RGB(240, 244, 248), gris = RGB(159, 179, 200);

    texte(dc, g_fTitre, blanc, 18, 34, L"RELL Seas est-il sorti ?");

    COLORREF coul = RGB(51, 78, 104);
    std::wstring mot = L"…", detail = L"Je demande à Roblox…";
    if (g_aResultat && !g_enCours) {
        detail = g_res.detail;
        switch (g_res.etat) {
            case Etat::Sorti:     coul = RGB(24, 128, 70);  mot = L"OUI !"; break;
            case Etat::PasSorti:  coul = RGB(176, 42, 55);  mot = L"PAS ENCORE"; break;
            case Etat::Incertain: coul = RGB(166, 94, 10);  mot = L"À VÉRIFIER"; break;
            case Etat::Erreur:    coul = RGB(82, 96, 109);  mot = L"ERREUR"; break;
        }
    }
    HBRUSH b = CreateSolidBrush(coul);
    HGDIOBJ ab = SelectObject(dc, b), ap = SelectObject(dc, GetStockObject(NULL_PEN));
    RoundRect(dc, px(24), px(66), z.right - px(24), px(166), px(20), px(20));
    SelectObject(dc, ab); SelectObject(dc, ap);
    DeleteObject(b);
    texte(dc, g_fEtat, RGB(255, 255, 255), 66, 100, mot);
    texte(dc, g_fTexte, blanc, 180, 44, detail, DT_WORDBREAK);

    if (g_aResultat && !g_enCours) {
        std::wstring l;
        if (g_res.joueurs >= 0) l = L"En jeu : " + milliers(g_res.joueurs);
        if (g_res.visites >= 0) l += (l.empty() ? L"" : L"   •   ") + (L"Visites : " + milliers(g_res.visites));
        texte(dc, g_fTexte, gris, 228, 22, l);
        if (g_res.maj.size() >= 10) {
            const std::wstring d(g_res.maj.begin(), g_res.maj.end());
            texte(dc, g_fTexte, gris, 250, 22, L"Dernière mise à jour du jeu : " + d.substr(8, 2) + L"/" + d.substr(5, 2) + L"/" + d.substr(0, 4));
        }
    }
    if (!g_heure.empty()) texte(dc, g_fTexte, gris, 272, 22, L"Vérifié le " + g_heure);
}

static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
    switch (m) {
        case WM_COMMAND:
            if (LOWORD(w) == ID_ACTUALISER) actualiser();
            if (LOWORD(w) == ID_PAGE) ShellExecuteW(h, L"open", PAGE, nullptr, nullptr, SW_SHOWNORMAL);
            return 0;
        case WM_RESULTAT: {
            Resultat* r = (Resultat*)l;
            g_res = *r;
            delete r;
            SYSTEMTIME t;
            GetLocalTime(&t);
            wchar_t s[64];
            wsprintfW(s, L"%02d/%02d/%04d à %02d:%02d:%02d", t.wDay, t.wMonth, t.wYear, t.wHour, t.wMinute, t.wSecond);
            g_heure = s;
            g_enCours = false;
            g_aResultat = true;
            EnableWindow(g_btn, TRUE);
            SetWindowTextW(g_btn, L"Actualiser (F5)");
            InvalidateRect(h, nullptr, FALSE);
            return 0;
        }
        case WM_ERASEBKGND: return 1;
        case WM_PAINT: {
            PAINTSTRUCT ps;
            HDC dc = BeginPaint(h, &ps);
            RECT z;
            GetClientRect(h, &z);
            HDC mem = CreateCompatibleDC(dc);
            HBITMAP bm = CreateCompatibleBitmap(dc, z.right, z.bottom);
            HGDIOBJ a = SelectObject(mem, bm);
            dessiner(mem);
            BitBlt(dc, 0, 0, z.right, z.bottom, mem, 0, 0, SRCCOPY);
            SelectObject(mem, a);
            DeleteObject(bm);
            DeleteDC(mem);
            EndPaint(h, &ps);
            return 0;
        }
        case WM_DESTROY: PostQuitMessage(0); return 0;
    }
    return DefWindowProcW(h, m, w, l);
}

static HFONT police(int taille, int graisse) {
    return CreateFontW(-px(taille), 0, 0, 0, graisse, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int affichage) {
    HDC ecran = GetDC(nullptr);
    g_dpi = GetDeviceCaps(ecran, LOGPIXELSY);
    ReleaseDC(nullptr, ecran);
    g_fTitre = police(22, FW_SEMIBOLD);
    g_fEtat = police(44, FW_BOLD);
    g_fTexte = police(15, FW_NORMAL);

    WNDCLASSW c = {};
    c.lpfnWndProc = proc;
    c.hInstance = inst;
    c.hCursor = LoadCursor(nullptr, IDC_ARROW);
    c.hIcon = LoadIconW(inst, MAKEINTRESOURCEW(1));
    c.lpszClassName = L"RellSeasSorti";
    RegisterClassW(&c);

    const DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN;
    RECT z = {0, 0, px(440), px(372)};
    AdjustWindowRect(&z, style, FALSE);
    const int W = z.right - z.left, H = z.bottom - z.top;
    g_fen = CreateWindowW(c.lpszClassName, L"RELL Seas est-il sorti ?", style,
                          (GetSystemMetrics(SM_CXSCREEN) - W) / 2, (GetSystemMetrics(SM_CYSCREEN) - H) / 2,
                          W, H, nullptr, nullptr, inst, nullptr);
    if (!g_fen) return 1;
    g_btn = CreateWindowW(L"BUTTON", L"Actualiser (F5)", WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_DEFPUSHBUTTON,
                          px(24), px(312), px(190), px(40), g_fen, (HMENU)ID_ACTUALISER, inst, nullptr);
    g_page = CreateWindowW(L"BUTTON", L"Ouvrir la page Roblox", WS_CHILD | WS_VISIBLE | WS_TABSTOP,
                           px(226), px(312), px(190), px(40), g_fen, (HMENU)ID_PAGE, inst, nullptr);
    SendMessageW(g_btn, WM_SETFONT, (WPARAM)g_fTexte, TRUE);
    SendMessageW(g_page, WM_SETFONT, (WPARAM)g_fTexte, TRUE);
    ShowWindow(g_fen, affichage);
    actualiser();

    MSG m;
    while (GetMessageW(&m, nullptr, 0, 0) > 0) {
        if (m.message == WM_KEYDOWN && m.wParam == VK_F5) { actualiser(); continue; }
        if (IsDialogMessageW(g_fen, &m)) continue;
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    return 0;
}
