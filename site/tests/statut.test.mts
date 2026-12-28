// node --test tests/statut.test.mts   (Node 22.18 ou plus récent)
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import gerer, { interpreter } from "../netlify/functions/statut.mts";

const vide = { data: [] };
const publie = { data: [{ id: 5 }, { id: 2738929784 }] };
const masque = { data: [{ id: 0, rootPlaceId: 0, price: null, playing: 0, visits: 0, updated: "0001-01-01T05:51:00Z" }] };
const visible = { data: [{ rootPlaceId: 7089993809, price: null, playing: 12, visits: 34, updated: "2026-12-24T10:00:00Z" }] };
const payant = { data: [{ ...visible.data[0], price: 400 }] };

test("états", () => {
  assert.deepEqual(interpreter(vide, masque), { etat: "pas-sorti", detail: "Le jeu n'est pas encore public sur Roblox." });
  assert.equal(interpreter(vide, null).etat, "pas-sorti");
  assert.equal(interpreter(publie, visible).etat, "sorti");
  assert.equal(interpreter(publie, visible).joueurs, 12);
  assert.equal(interpreter(publie, null).etat, "sorti");
  assert.equal(interpreter(publie, payant).etat, "incertain");
  assert.equal(interpreter({ data: [{ id: 5 }] }, masque).etat, "incertain");
  assert.equal(interpreter(vide, visible).etat, "incertain");
});
test("une réponse cassée ne donne jamais « pas encore »", () => {
  for (const g of [null, {}, [], "x", { data: null }, { errors: [{ code: 0 }] }])
    assert.equal(interpreter(g, masque).etat, "erreur");
});

const vrai = globalThis.fetch;
afterEach(() => { globalThis.fetch = vrai; });
const simuler = (f: (u: string) => Response) => { globalThis.fetch = (async (u: any) => f(String(u))) as any; };

test("fonction : succès, chiffres absents, erreurs", async () => {
  simuler((u) => (u.includes("groups") ? Response.json(vide) : new Response("", { status: 500 })));
  let r = await gerer();
  assert.equal(r.status, 200);
  assert.equal((await r.json()).etat, "pas-sorti");

  simuler(() => new Response("", { status: 429 }));
  r = await gerer();
  assert.equal(r.status, 502);
  assert.equal(r.headers.get("Netlify-CDN-Cache-Control"), "no-store");
  assert.match((await r.json()).detail, /Trop de demandes/);

  simuler(() => { throw new TypeError("fetch failed"); });
  assert.match((await (await gerer()).json()).detail, /ne répond pas/);
  simuler(() => new Response("<html>"));
  assert.equal((await (await gerer()).json()).etat, "erreur");
});
