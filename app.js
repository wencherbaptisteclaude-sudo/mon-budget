"use strict";
/* Mon Budget : app mobile, données enregistrées sur le téléphone (localStorage). */

const TYPES = [
  ["revenu", "Revenus", "Revenu", "💼"],
  ["charge_fixe", "Charges fixes", "Fixe", "🏠"],
  ["depense", "Dépenses variables", "Dépense", "🛒"],
  ["epargne", "Épargne", "Épargne", "🐷"],
  ["investissement", "Investissements", "Invest.", "📈"],
  ["dette", "Dettes", "Dette", "💳"],
];
const SORTIE = new Set(["charge_fixe", "depense", "dette"]);
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const KEY = "budget.v1";

const euro = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n || 0);
const arrondi = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const num = (s) => Number(String(s).replace(/\s/g, "").replace(",", ".")) || 0;
const virgule = (n) => String(n).replace(".", ",");
const typeInfo = (t) => TYPES.find((x) => x[0] === t) || [t, t, t, "•"];

const pad = (n) => String(n).padStart(2, "0");
const moisDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const aujourdhui = () => { const d = new Date(); return `${moisDe(d)}-${pad(d.getDate())}`; };
function decaler(mois, delta) { const [y, m] = mois.split("-").map(Number); return moisDe(new Date(y, m - 1 + delta, 1)); }
function libelle(mois) { const [y, m] = mois.split("-").map(Number); return `${MOIS[m - 1]} ${y}`; }

/* ---------- Données ---------- */
let db = charger();
function charger() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.categories) && Array.isArray(d.transactions)) { d.soldes = d.soldes || {}; return d; }
  } catch (e) {}
  return { categories: [], transactions: [], soldes: {} };
}
function sauver() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Impossible d'enregistrer : mémoire pleine"); }
}

/* ---------- Budget reporté d'un mois à l'autre ---------- */
function catsDuMois(mois) { return db.categories.filter((c) => c.mois === mois); }
function ensureMois(m) {
  if (catsDuMois(m).length) return;
  const avant = [...new Set(db.categories.filter((c) => c.mois < m).map((c) => c.mois))].sort();
  if (!avant.length) return;
  for (const c of catsDuMois(avant[avant.length - 1])) db.categories.push({ id: uid(), mois: m, type: c.type, nom: c.nom, budget: c.budget });
  sauver();
}
const suivantes = (c) => db.categories.filter((x) => x.mois > c.mois && x.type === c.type && x.nom === c.nom);
function renommerCat(c, nouveau) { const suiv = suivantes(c); c.nom = nouveau; suiv.forEach((x) => { x.nom = nouveau; }); sauver(); }
function ajouterCat(type, nom, m) {
  const c = { id: uid(), mois: m, type, nom, budget: 0 };
  db.categories.push(c);
  for (const x of moisExistants()) if (x > m && !db.categories.some((y) => y.mois === x && y.type === type && y.nom === nom)) db.categories.push({ id: uid(), mois: x, type, nom, budget: 0 });
  sauver(); return c;
}
const moisExistants = () => [...new Set(db.categories.map((c) => c.mois))].sort();

/* ---------- Calculs ---------- */
function reelParCat(mois) {
  const m = new Map();
  for (const t of db.transactions) if (t.date.slice(0, 7) === mois) m.set(t.cat, arrondi((m.get(t.cat) || 0) + t.montant));
  return m;
}
function totauxMois(mois, source) {
  const cats = catsDuMois(mois), reel = reelParCat(mois);
  const t = { revenu: 0, charge_fixe: 0, depense: 0, epargne: 0, investissement: 0, dette: 0 };
  for (const c of cats) t[c.type] += source === "budget" ? c.budget : (reel.get(c.id) || 0);
  for (const k in t) t[k] = arrondi(t[k]);
  t.solde = (db.soldes && db.soldes[mois]) || 0;
  t.reste = arrondi(t.solde + t.revenu - (t.charge_fixe + t.depense + t.epargne + t.investissement + t.dette));
  return t;
}
const pct = (v, base) => (base > 0 ? Math.round((v / base) * 1000) / 10 : 0);
function ecart(type, b, v) {
  if (SORTIE.has(type)) {
    const d = arrondi(b - v);
    return d >= 0 ? { txt: `Il reste ${euro(d)}`, cls: "" } : { txt: `Dépassé de ${euro(-d)}`, cls: "red" };
  }
  const d = arrondi(b - v);
  return d <= 0 ? { txt: b > 0 ? "Objectif atteint" : "", cls: "green" } : { txt: `Encore ${euro(d)}`, cls: "" };
}

/* ---------- État de l'interface ---------- */
let mois = moisDe(new Date());
let vue = "accueil";
let annee = new Date().getFullYear();
let filtre = "";
let form = null;
let cumul = false;
const visibles = new Set(["revenu", "depenses", "epargne", "investissement"]);
let toastTimer;

function toast(msg) {
  document.querySelectorAll(".toast").forEach((e) => e.remove());
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg; document.body.appendChild(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 2200);
}

/* ---------- Icônes ---------- */
const ICONES = {
  accueil: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  transactions: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  budget: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
  courbes: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
};
const svgIcone = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONES[k]}</svg>`;

/* ---------- Vues ---------- */
function navMois() {
  return `<div class="monthnav"><button data-a="prev" aria-label="Mois précédent">‹</button><b>${libelle(mois)}</b><button data-a="next" aria-label="Mois suivant">›</button></div>`;
}

/* ---------- Conseils (calculés avec les revenus, budgets et réels du mois) ---------- */
function conseils(m) {
  const cats = catsDuMois(m), reel = reelParCat(m);
  if (!cats.length) return { liste: [], reperes: "" };
  const t = totauxMois(m), b = totauxMois(m, "budget");
  const liste = [];
  const add = (niv, titre, txt) => liste.push({ niv, titre, txt });
  const base = t.revenu > 0 ? t.revenu : b.revenu;
  const [y, mm] = m.split("-").map(Number);
  const joursMois = new Date(y, mm, 0).getDate();
  const courant = moisDe(new Date());
  const fini = m < courant, futur = m > courant;
  const jour = fini ? joursMois : futur ? 0 : new Date().getDate();
  const v = (c) => reel.get(c.id) || 0;

  if (!futur && t.reste < 0) {
    add("red", "Compte à découvert", fini
      ? `Le mois s'est fini avec ${euro(-t.reste)} de découvert. Le mois prochain, baisse d'abord tes dépenses variables.`
      : `Il te manque ${euro(-t.reste)}. Évite toutes les dépenses non essentielles jusqu'à la fin du mois.`);
  }
  if (b.reste < 0) {
    const pistes = cats.filter((c) => c.type === "depense").sort((a, c) => c.budget - a.budget).reverse().slice(0, 2).map((c) => c.nom);
    add("red", "Ton budget ne tient pas", `Tu prévois ${euro(-b.reste)} de plus que ce que tu as.${pistes.length ? ` Commence par baisser : ${pistes.join(", ")}.` : ""}`);
  }
  const prev = decaler(m, -1);
  if (catsDuMois(prev).length) {
    const pr = totauxMois(prev, "budget").revenu;
    if (pr > 0 && b.revenu < pr * 0.9) {
      add("warn", "Tes revenus baissent", `${euro(b.revenu)} prévus contre ${euro(pr)} le mois d'avant (${euro(pr - b.revenu)} de moins). Adapte tes budgets en conséquence.`);
    }
  }
  const depasses = cats.filter((c) => SORTIE.has(c.type) && v(c) > c.budget + 0.001)
    .map((c) => ({ c, d: arrondi(v(c) - c.budget) })).sort((a, c) => c.d - a.d);
  if (depasses.length) {
    const top = depasses.slice(0, 3).map((x) => `${x.c.nom} (+${euro(x.d)})`).join(", ");
    add("warn", depasses.length > 1 ? `${depasses.length} budgets dépassés` : "1 budget dépassé",
      `${top}. ${fini ? "Si c'est normal, monte ce budget le mois prochain. Sinon, fixe-toi une limite plus stricte." : "Garde le reste du mois plus serré sur ces lignes."}`);
  }
  if (!futur && !fini && jour >= 5 && b.depense > 0 && t.depense <= b.depense) {
    const utilise = t.depense / b.depense, temps = jour / joursMois;
    const restant = arrondi(b.depense - t.depense), restJours = joursMois - jour + 1;
    if (utilise > temps + 0.15) {
      add("warn", "Tu dépenses trop vite", `${Math.round(utilise * 100)} % du budget dépenses utilisé alors que le mois est à ${Math.round(temps * 100)} %. Pour finir dans le budget : ${euro(arrondi(restant / restJours))} par jour maximum.`);
    }
  }
  if (base > 0) {
    const fixes = pct(Math.max(t.charge_fixe, b.charge_fixe), base);
    const vars = pct(futur ? b.depense : Math.max(t.depense, 0), base);
    const ep = pct(b.epargne + b.investissement, base);
    if (fixes > 55) add("warn", "Charges fixes élevées", `${virgule(fixes)} % de tes revenus (repère : 50 %). Regarde tes abonnements, forfaits et assurances : un seul à renégocier ou résilier se sent tout de suite.`);
    if (vars > 35) add("warn", "Dépenses variables élevées", `${virgule(vars)} % de tes revenus (repère : 30 %). C'est la partie sur laquelle tu peux agir le plus vite.`);
    if (b.dette > 0 && pct(b.dette, base) > 15) add("warn", "Dettes lourdes", `Elles pèsent ${pct(b.dette, base)} % de tes revenus. Rembourse en priorité celle qui coûte le plus d'intérêts.`);
    const seuil = base < 900 ? 5 : 10;
    if (ep < seuil) add("info", "Mets un peu de côté", `Tu épargnes ${ep} % de tes revenus. Même ${euro(Math.round(base * 0.05))} par mois comptent : fais-le dès que le salaire arrive, pas en fin de mois.`);
  }
  if (!futur && !fini && jour >= joursMois - 4 && t.reste > 0) {
    add("info", "Fin de mois proche", `Il reste ${euro(t.reste)}. Mets-en une partie en épargne plutôt que de le dépenser.`);
  }
  const vars = cats.filter((c) => c.type === "depense").sort((a, c) => c.budget - a.budget).reverse();
  if (vars.length > 1 && liste.length < 3) {
    const tot = vars.reduce((s, c) => s + c.budget, 0);
    if (tot > 0 && vars[0].budget / tot > 0.35) add("info", "Ta plus grosse dépense", `${vars[0].nom} : ${euro(vars[0].budget)} de budget, ${Math.round((vars[0].budget / tot) * 100)} % de tes dépenses variables. C'est là que tu peux gagner le plus.`);
  }
  if (!futur && !liste.some((x) => x.niv === "red" || x.niv === "warn")) {
    add("ok", fini ? "Mois bien tenu" : "Tout va bien", "Aucun budget n'est dépassé. Continue comme ça.");
  }
  const ordre = { red: 0, warn: 1, info: 2, ok: 3 };
  liste.sort((a, c) => ordre[a.niv] - ordre[c.niv]);
  const reperes = base > 0
    ? `Repères pour ${euro(base)} de revenus : fixes ${euro(Math.round(base * 0.5))} maximum, variables ${euro(Math.round(base * 0.3))} maximum, épargne ${euro(Math.round(base * 0.2))} si possible.`
    : "";
  return { liste: liste.slice(0, 5), reperes };
}
function carteConseils() {
  const { liste, reperes } = conseils(mois);
  if (!liste.length && !reperes) return "";
  return `<section class="card"><h2><span class="bubble">💡</span>Conseils</h2>${liste.map((x) => `<div class="tip ${x.niv}"><i></i><div><b>${esc(x.titre)}</b><p>${esc(x.txt)}</p></div></div>`).join("")}${reperes ? `<p class="hint" style="margin-top:10px">${esc(reperes)}</p>` : ""}</section>`;
}

function vueAccueil() {
  const cats = catsDuMois(mois), reel = reelParCat(mois);
  const t = totauxMois(mois), b = totauxMois(mois, "budget");
  const ok = t.reste >= 0;
  let econ = 0;
  for (const c of cats) if (SORTIE.has(c.type)) econ += c.budget - (reel.get(c.id) || 0);
  econ = arrondi(econ);
  const fixes = pct(t.charge_fixe, t.revenu), vars = pct(t.depense, t.revenu), ep = pct(t.epargne + t.investissement, t.revenu);
  let html = navMois();
  html += `<section class="hero"><div class="lbl">Il te reste ce mois-ci</div><div class="big ${ok ? "green" : "red"}">${euro(t.reste)}</div>
    <div class="pill ${ok ? "ok" : "ko"}">${ok ? "✓ Incident découvert OK" : "⚠ Attention : découvert"}</div>
    <div class="hero-sub"><div><span>Prévu au départ</span><b>${euro(b.reste)}</b></div><div><span>Par rapport au budget</span><b class="${econ >= 0 ? "green" : "red"}">${euro(Math.abs(econ))} ${econ >= 0 ? "économisés" : "de trop"}</b></div></div></section>`;
  html += `<div class="grid2">
    <div class="stat"><div class="lbl">Revenus</div><div class="val green">${euro(t.revenu)}</div></div>
    <div class="stat"><div class="lbl">Charges fixes</div><div class="val">${euro(t.charge_fixe)}</div></div>
    <div class="stat"><div class="lbl">Dépenses</div><div class="val">${euro(t.depense)}</div></div>
    <div class="stat"><div class="lbl">Épargne + invest.</div><div class="val green">${euro(t.epargne + t.investissement)}</div></div></div>`;
  html += carteConseils();
  html += `<div class="card"><h2>Répartition des revenus</h2>
    <div class="split"><i style="width:${Math.min(fixes, 100)}%;background:var(--c2)"></i><i style="width:${Math.min(vars, 100)}%;background:var(--c1)"></i><i style="width:${Math.min(ep, 100)}%;background:var(--ok)"></i></div>
    <div class="legend"><span><b>${fixes}%</b> fixes</span><span><b>${vars}%</b> variables</span><span><b>${ep}%</b> épargne</span><span>Dettes <b>${euro(t.dette)}</b></span></div></div>`;
  if (!cats.length) html += `<div class="card empty">Aucun budget pour ce mois.<br>Ajoute tes catégories dans l'onglet Budget.</div>`;
  for (const [type, nom, , emoji] of TYPES) {
    const cs = cats.filter((c) => c.type === type);
    if (!cs.length) continue;
    const tb = arrondi(cs.reduce((s, c) => s + c.budget, 0)), tr = arrondi(cs.reduce((s, c) => s + (reel.get(c.id) || 0), 0));
    html += `<section class="card"><div class="sec"><h2><span class="bubble">${emoji}</span>${nom}</h2><span class="sec-t"><b>${euro(tr)}</b> / ${euro(tb)}</span></div>`;
    for (const c of cs) {
      const v = reel.get(c.id) || 0;
      const depasse = SORTIE.has(type) && v > c.budget + 0.001;
      const w = c.budget > 0 ? Math.min((v / c.budget) * 100, 100) : v > 0 ? 100 : 0;
      const e = ecart(type, c.budget, v);
      html += `<button class="row" data-a="quick" data-id="${c.id}"><div class="l"><span>${esc(c.nom)}</span><span class="${depasse ? "red" : ""}"><b>${euro(v)}</b> <em>/ ${euro(c.budget)}</em></span></div>
        <div class="bar"><i class="${depasse ? "over" : ""}" style="width:${w}%"></i></div>${e.txt ? `<div class="cap ${e.cls}">${e.txt}</div>` : ""}</button>`;
    }
    html += `</section>`;
  }
  return html;
}

function vueTransactions() {
  const cats = catsDuMois(mois);
  const txs = db.transactions.filter((t) => t.date.slice(0, 7) === mois && (!filtre || t.cat === filtre))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  let html = navMois();
  html += `<select data-a="filtre" aria-label="Filtrer par catégorie" style="margin-bottom:12px"><option value="">Toutes les catégories</option>${cats.map((c) => `<option value="${c.id}" ${filtre === c.id ? "selected" : ""}>${esc(c.nom)}</option>`).join("")}</select>`;
  if (!txs.length) return html + `<div class="empty">Aucune transaction.</div>`;
  html += `<div class="list">`;
  for (const t of txs) {
    const c = db.categories.find((x) => x.id === t.cat);
    const sortie = c && SORTIE.has(c.type);
    const negatif = t.montant < 0;
    const signe = sortie !== negatif ? "−" : "+";
    const d = new Date(t.date + "T12:00:00").toLocaleDateString("fr-FR");
    html += `<div class="item"><span class="bubble">${typeInfo(c ? c.type : "").at(3)}</span><div style="min-width:0"><p>${esc(c ? c.nom : "—")}</p><small>${d}${t.note ? " · " + esc(t.note) : ""}</small></div>
      <span class="amt ${sortie ? "" : "green"}">${signe}${euro(Math.abs(t.montant))}</span>
      <span class="acts"><button class="icon-btn" data-a="edit" data-id="${t.id}" aria-label="Modifier">✏️</button><button class="icon-btn" data-a="del" data-id="${t.id}" aria-label="Supprimer">🗑️</button></span></div>`;
  }
  return html + `</div>`;
}

function vueBudget() {
  const cats = catsDuMois(mois), reel = reelParCat(mois);
  let html = navMois();
  html += `<p class="hint">Le budget que tu fixes ici est repris automatiquement le mois suivant. Écris le réel à côté du budget : il s'ajoute aux dépenses du mois.</p>`;
  html += `<section class="card"><h2>Solde du compte en début de mois</h2><input inputmode="decimal" data-a="solde" value="${virgule((db.soldes && db.soldes[mois]) || 0)}" aria-label="Solde du compte en début de mois"></section>`;
  for (const [type, nom, , emoji] of TYPES) {
    html += `<section class="card"><h2><span class="bubble">${emoji}</span>${nom}</h2><div class="cat-row head"><span></span><span>Budget</span><span>Réel</span><span></span></div>`;
    for (const c of cats.filter((x) => x.type === type)) {
      html += `<div class="cat-row"><input type="text" value="${esc(c.nom)}" data-a="nom" data-id="${c.id}" aria-label="Nom"><input inputmode="decimal" value="${virgule(c.budget)}" data-a="budget" data-id="${c.id}" aria-label="Budget ${esc(c.nom)}"><input inputmode="decimal" value="${virgule(reel.get(c.id) || 0)}" data-a="reel" data-id="${c.id}" aria-label="Réel ${esc(c.nom)}"><button class="icon-btn" data-a="delcat" data-id="${c.id}" aria-label="Supprimer la catégorie">🗑️</button></div>`;
    }
    html += `<div class="add-row"><input type="text" placeholder="Nouvelle catégorie" id="new-${type}"><button data-a="addcat" data-type="${type}" aria-label="Ajouter la catégorie">+</button></div></section>`;
  }
  html += `<section class="card"><h2>Sauvegarde</h2><p class="hint">Tes données sont enregistrées sur ce téléphone. Fais une copie de temps en temps.</p>
    <button class="btn" data-a="export">Télécharger une sauvegarde</button>
    <button class="btn ghost" data-a="import">Importer une sauvegarde</button>
    <input type="file" id="file" accept="application/json,.json" hidden></section>`;
  return html;
}

/* ---------- Courbes ---------- */
const SERIES = [
  ["revenu", "Revenus", "#16a34a"],
  ["depenses", "Dépenses", "#dc2626"],
  ["epargne", "Épargne", "#2563eb"],
  ["investissement", "Investissements", "#7c3aed"],
];
function donneesAnnee() {
  const mois12 = MOIS.map((nom, i) => {
    const m = `${annee}-${pad(i + 1)}`;
    const has = catsDuMois(m).length > 0;
    const t = totauxMois(m);
    return { nom, has, t, v: { revenu: t.revenu, depenses: arrondi(t.charge_fixe + t.depense + t.dette), epargne: t.epargne, investissement: t.investissement } };
  });
  if (cumul) {
    const cum = { revenu: 0, depenses: 0, epargne: 0, investissement: 0 };
    for (const l of mois12) if (l.has) { for (const k in cum) { cum[k] = arrondi(cum[k] + l.v[k]); } l.v = { ...cum }; }
  }
  return mois12;
}
function courbeLisse(pts) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}
const court = (n) => (Math.abs(n) >= 1000 ? (n / 1000).toFixed(1).replace(".0", "").replace(".", ",") + "k" : String(Math.round(n)));
const eurosCourts = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
function graphique(lignes) {
  const idx = lignes.map((l, i) => (l.has ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return `<p class="empty">Aucune donnée pour ${annee}.</p>`;
  const W = 360, H = 250, L = 40, R = 56, T = 14, B = 30;
  const debut = idx[0], fin = Math.min(11, Math.max(idx[idx.length - 1], debut + 3)), n = fin - debut;
  const actives = SERIES.filter(([k]) => visibles.has(k));
  const max = Math.max(100, ...idx.flatMap((i) => actives.map(([k]) => lignes[i].v[k])));
  const pas = max <= 400 ? 100 : max <= 1000 ? 250 : max <= 2000 ? 500 : max <= 5000 ? 1000 : 2500;
  const haut = Math.ceil(max / pas) * pas;
  const x = (i) => L + ((i - debut) * (W - L - R)) / n;
  const y = (v) => T + (1 - v / haut) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbes de l'année ${annee}">`;
  for (let g = 0; g <= haut; g += pas) s += `<line x1="${L}" x2="${W - R + 8}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${y(g) + 4}" text-anchor="end">${court(g)}</text>`;
  for (let i = debut; i <= fin; i++) s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${MOIS[i].slice(0, 3)}</text>`;
  const etiquettes = [];
  for (const [k, , col] of actives) {
    const pts = [];
    for (let i = debut; i <= fin; i++) if (lignes[i].has) pts.push([Number(x(i).toFixed(1)), Number(y(lignes[i].v[k]).toFixed(1)), lignes[i].v[k]]);
    if (pts.length > 1) s += `<path d="${courbeLisse(pts)}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    for (const p of pts) s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--card)" stroke="${col}" stroke-width="2.5"/>`;
    const d = pts[pts.length - 1];
    if (d) etiquettes.push({ x: d[0] + 9, y: d[1] + 4, txt: eurosCourts(d[2]), col });
  }
  etiquettes.sort((a, b) => a.y - b.y);
  for (let i = 1; i < etiquettes.length; i++) if (etiquettes[i].y - etiquettes[i - 1].y < 13) etiquettes[i].y = etiquettes[i - 1].y + 13;
  for (const e of etiquettes) s += `<text x="${e.x}" y="${e.y}" style="fill:${e.col};font-weight:700">${e.txt}</text>`;
  return s + `</svg>`;
}

function vueCourbes() {
  const lignes = donneesAnnee();
  let html = `<div class="monthnav"><button data-a="aprev" aria-label="Année précédente">‹</button><b>${annee}</b><button data-a="anext" aria-label="Année suivante">›</button></div>`;
  html += `<div class="seg"><button data-a="cumul" data-c="0" class="${!cumul ? "on" : ""}">Par mois</button><button data-a="cumul" data-c="1" class="${cumul ? "on" : ""}">Cumulé depuis janvier</button></div>`;
  html += `<div class="card"><h2>Évolution ${annee}</h2><div class="chart">${graphique(lignes)}</div>
    <div class="chips">${SERIES.map(([k, nom, col]) => `<button data-a="serie" data-k="${k}" class="${visibles.has(k) ? "on" : ""}" style="${visibles.has(k) ? `background:${col};border-color:${col};color:#fff` : `color:${col};border-color:${col}`}">${nom}</button>`).join("")}</div>
    <p class="hint" style="margin:0">Touche un nom pour afficher ou cacher sa courbe. Dépenses = charges fixes + dépenses variables + dettes.</p></div>`;
  const f = (v) => (v ? v.toFixed(2).replace(".", ",") : "–");
  html += `<div class="tablewrap"><table><thead><tr><th>Mois</th><th>Revenus</th><th>Fixes</th><th>Dép.</th><th>Épargne</th><th>Invest.</th><th>Dettes</th><th>Reste</th></tr></thead><tbody>`;
  for (const l of lignes) {
    const t = l.t;
    html += `<tr><td>${l.nom}</td><td>${f(t.revenu)}</td><td>${f(t.charge_fixe)}</td><td>${f(t.depense)}</td><td>${f(t.epargne)}</td><td>${f(t.investissement)}</td><td>${f(t.dette)}</td><td class="${t.reste < 0 ? "red" : t.reste > 0 ? "green" : ""}"><b>${l.has ? t.reste.toFixed(2).replace(".", ",") : "–"}</b></td></tr>`;
  }
  return html + `</tbody></table></div>`;
}

function vueSheet() {
  if (!form) return "";
  const cats = db.categories.filter((c) => c.mois === form.date.slice(0, 7) && c.type === form.type);
  const selection = cats.find((c) => c.id === form.cat);
  return `<div class="sheet-bg" data-a="fermer"><form class="sheet" id="form">
    <h3>${form.id ? "Modifier la transaction" : "Nouvelle transaction"}</h3>
    <div class="types">${TYPES.map(([k, , c, e]) => `<button type="button" data-a="ftype" data-t="${k}" class="${form.type === k ? "on" : ""}"><span>${e}</span>${c}</button>`).join("")}</div>
    <div class="amount"><input id="f-montant" inputmode="decimal" placeholder="0,00" value="${esc(form.montant)}" aria-label="Montant"><span>€</span></div>
    <div class="chips">${cats.map((c) => `<button type="button" data-a="fcat" data-id="${c.id}" class="${form.cat === c.id ? "on" : ""}">${esc(c.nom)}</button>`).join("")}<button type="button" data-a="fnouvelle" class="plus">+ Nouvelle</button></div>
    ${form.edNouvelle ? `<div class="add-row" style="margin:0 0 12px"><input type="text" id="f-nouvelle" placeholder="Nom de la nouvelle catégorie" aria-label="Nouvelle catégorie"><button type="button" data-a="fajoutcat" aria-label="Ajouter la catégorie">✓</button></div>` : ""}
    ${selection && !form.edNouvelle ? (form.edNom ? `<div class="add-row" style="margin:0 0 12px"><input type="text" id="f-nom" value="${esc(selection.nom)}" aria-label="Nouveau nom de la catégorie"><button type="button" data-a="fvalidernom" aria-label="Valider le nom">✓</button></div>` : `<button type="button" class="lien" data-a="frenommer">✏️ Renommer « ${esc(selection.nom)} »</button>`) : ""}
    <div class="two"><input type="date" id="f-date" value="${form.date}" aria-label="Date"><input type="text" id="f-note" placeholder="Note (facultatif)" value="${esc(form.note)}" aria-label="Note"></div>
    <button class="btn" type="submit">${form.id ? "Enregistrer" : "Ajouter"}</button></form></div>`;
}

function render() {
  if (vue !== "courbes") ensureMois(mois);
  const corps = { accueil: vueAccueil, transactions: vueTransactions, budget: vueBudget, courbes: vueCourbes }[vue]();
  const onglets = [["accueil", "Accueil"], ["transactions", "Transactions"], ["budget", "Budget"], ["courbes", "Courbes"]];
  document.getElementById("app").innerHTML = `<div class="wrap">
    <header class="top"><div class="brand"><img src="icons/icon.svg" alt="">Mon Budget</div><button class="icon-btn" data-a="theme" aria-label="Changer de thème">${document.documentElement.classList.contains("dark") ? "☀️" : "🌙"}</button></header>
    ${corps}</div>
    <button class="fab" data-a="ajout" aria-label="Ajouter une transaction">+</button>
    <nav class="tabs"><div>${onglets.map(([k, l]) => `<button data-a="vue" data-v="${k}" class="${vue === k ? "on" : ""}">${svgIcone(k)}${l}</button>`).join("")}</div></nav>${vueSheet()}`;
}

/* ---------- Actions ---------- */
function lireForm() {
  if (!form) return;
  const m = document.getElementById("f-montant"), d = document.getElementById("f-date"), n = document.getElementById("f-note");
  if (m) form.montant = m.value;
  if (d && d.value) form.date = d.value;
  if (n) form.note = n.value;
}
const dateParDefaut = () => (aujourdhui().slice(0, 7) === mois ? aujourdhui() : `${mois}-01`);

function ouvrirForm(tx, catId) {
  if (tx) {
    const c = db.categories.find((x) => x.id === tx.cat);
    form = { id: tx.id, type: c ? c.type : "depense", cat: tx.cat, montant: virgule(tx.montant), date: tx.date, note: tx.note || "" };
  } else {
    const c = catId ? db.categories.find((x) => x.id === catId) : null;
    form = { type: c ? c.type : "depense", cat: c ? c.id : "", montant: "", date: dateParDefaut(), note: "" };
  }
  ensureMois(form.date.slice(0, 7));
  render();
  setTimeout(() => { const m = document.getElementById("f-montant"); if (m) m.focus(); }, 50);
}

function enregistrerForm() {
  lireForm();
  const m = num(form.montant);
  if (!(m > 0)) return toast("Saisis un montant valide");
  const c = db.categories.find((x) => x.id === form.cat && x.mois === form.date.slice(0, 7));
  if (!c) return toast("Choisis une catégorie");
  const valeur = { date: form.date, montant: arrondi(m), cat: c.id, note: form.note.trim() };
  if (form.id) Object.assign(db.transactions.find((t) => t.id === form.id), valeur);
  else db.transactions.push({ id: uid(), ...valeur });
  sauver(); toast(form.id ? "Transaction modifiée" : "Transaction ajoutée");
  const date = form.date; form = null;
  mois = date.slice(0, 7);
  render();
}

function validerNomForm() {
  const i = document.getElementById("f-nom"), nom = i ? i.value.trim() : "";
  lireForm();
  const c = db.categories.find((x) => x.id === form.cat);
  if (!c || !nom) { form.edNom = false; render(); return; }
  if (db.categories.some((x) => x.mois === c.mois && x.type === c.type && x.nom === nom && x.id !== c.id)) return toast("Ce nom existe déjà");
  renommerCat(c, nom); form.edNom = false; toast("Catégorie renommée"); render();
}
function ajouterCatForm() {
  const i = document.getElementById("f-nouvelle"), nom = i ? i.value.trim() : "";
  lireForm();
  if (!nom) return toast("Écris un nom");
  const m = form.date.slice(0, 7);
  if (db.categories.some((x) => x.mois === m && x.type === form.type && x.nom === nom)) return toast("Cette catégorie existe déjà");
  form.cat = ajouterCat(form.type, nom, m).id; form.edNouvelle = false; toast("Catégorie ajoutée"); render();
}

function changerReel(id, valeur) {
  const c = db.categories.find((x) => x.id === id); if (!c) return;
  const actuel = reelParCat(c.mois).get(id) || 0, diff = arrondi(valeur - actuel);
  if (Math.abs(diff) < 0.005) return;
  const date = aujourdhui().slice(0, 7) === c.mois ? aujourdhui() : `${c.mois}-01`;
  db.transactions.push({ id: uid(), date, montant: diff, cat: id, note: "Ajustement du réel" });
  sauver(); toast("Réel enregistré"); render();
}

function reprendreBudget() {
  const prec = catsDuMois(decaler(mois, -1));
  if (!prec.length) return toast("Aucun budget le mois précédent");
  for (const p of prec) {
    const ex = db.categories.find((c) => c.mois === mois && c.type === p.type && c.nom === p.nom);
    if (ex) ex.budget = p.budget; else db.categories.push({ id: uid(), mois, type: p.type, nom: p.nom, budget: p.budget });
  }
  sauver(); toast("Budget repris du mois précédent"); render();
}

function exporter() {
  const blob = new Blob([JSON.stringify(db, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `sauvegarde-budget-${aujourdhui()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importer(fichier) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.categories) || !Array.isArray(d.transactions)) throw new Error("format");
      if (db.categories.length && !confirm("Remplacer les données actuelles par cette sauvegarde ?")) return;
      db = { categories: d.categories, transactions: d.transactions, soldes: d.soldes || {} };
      sauver(); toast("Sauvegarde importée"); render();
    } catch (e) { toast("Fichier non reconnu"); }
  };
  r.readAsText(fichier);
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el) return;
  const a = el.dataset.a, id = el.dataset.id;
  if (a === "fermer") { if (e.target === el) { form = null; render(); } return; }
  if (a === "prev") { mois = decaler(mois, -1); filtre = ""; render(); }
  else if (a === "next") { mois = decaler(mois, 1); filtre = ""; render(); }
  else if (a === "vue") { vue = el.dataset.v; render(); window.scrollTo(0, 0); }
  else if (a === "theme") {
    const d = document.documentElement.classList.toggle("dark");
    try { localStorage.setItem("budget.theme", d ? "dark" : "light"); } catch (x) {}
    render();
  }
  else if (a === "ajout") ouvrirForm();
  else if (a === "quick") ouvrirForm(null, id);
  else if (a === "edit") ouvrirForm(db.transactions.find((t) => t.id === id));
  else if (a === "del") { if (confirm("Supprimer cette transaction ?")) { db.transactions = db.transactions.filter((t) => t.id !== id); sauver(); toast("Transaction supprimée"); render(); } }
  else if (a === "ftype") { lireForm(); form.type = el.dataset.t; form.cat = ""; form.edNom = false; form.edNouvelle = false; render(); }
  else if (a === "fcat") { lireForm(); form.cat = id; form.edNom = false; form.edNouvelle = false; render(); }
  else if (a === "frenommer") { lireForm(); form.edNom = true; render(); setTimeout(() => { const i = document.getElementById("f-nom"); if (i) { i.focus(); i.select(); } }, 50); }
  else if (a === "fvalidernom") validerNomForm();
  else if (a === "fnouvelle") { lireForm(); form.edNouvelle = true; form.edNom = false; render(); setTimeout(() => { const i = document.getElementById("f-nouvelle"); if (i) i.focus(); }, 50); }
  else if (a === "fajoutcat") ajouterCatForm();
  else if (a === "addcat") {
    const inp = document.getElementById("new-" + el.dataset.type), nom = inp.value.trim();
    if (!nom) return;
    const type = el.dataset.type;
    db.categories.push({ id: uid(), mois, type, nom, budget: 0 });
    for (const m of moisExistants()) if (m > mois && !db.categories.some((c) => c.mois === m && c.type === type && c.nom === nom)) db.categories.push({ id: uid(), mois: m, type, nom, budget: 0 });
    sauver(); render();
  }
  else if (a === "delcat") {
    const c = db.categories.find((x) => x.id === id);
    if (c && confirm(`Supprimer « ${c.nom} » et ses transactions de ce mois ?`)) {
      const vides = suivantes(c).filter((x) => !db.transactions.some((t) => t.cat === x.id)).map((x) => x.id);
      const retirer = new Set([id, ...vides]);
      db.categories = db.categories.filter((x) => !retirer.has(x.id));
      db.transactions = db.transactions.filter((t) => t.cat !== id);
      sauver(); render();
    }
  }
  else if (a === "aprev") { annee -= 1; render(); }
  else if (a === "anext") { annee += 1; render(); }
  else if (a === "cumul") { cumul = el.dataset.c === "1"; render(); }
  else if (a === "serie") { const k = el.dataset.k; if (visibles.has(k)) visibles.delete(k); else visibles.add(k); render(); }
  else if (a === "reprendre") reprendreBudget();
  else if (a === "export") exporter();
  else if (a === "import") document.getElementById("file").click();
});

document.addEventListener("change", (e) => {
  const el = e.target, a = el.dataset && el.dataset.a;
  const cat = () => db.categories.find((x) => x.id === el.dataset.id);
  if (a === "filtre") { filtre = el.value; render(); }
  else if (a === "solde") { db.soldes = db.soldes || {}; db.soldes[mois] = arrondi(num(el.value)); sauver(); el.value = virgule(db.soldes[mois]); toast("Solde enregistré"); render(); }
  else if (a === "nom") {
    const c = cat(); const nouveau = el.value.trim();
    if (c && nouveau && nouveau !== c.nom) renommerCat(c, nouveau);
  }
  else if (a === "budget") {
    const c = cat();
    if (c) {
      const ancien = c.budget, nouveau = arrondi(num(el.value));
      if (nouveau !== ancien) { suivantes(c).forEach((x) => { if (x.budget === ancien) x.budget = nouveau; }); c.budget = nouveau; sauver(); }
      render();
    }
  }
  else if (a === "reel") changerReel(el.dataset.id, arrondi(num(el.value)));
  else if (el.id === "f-date") { const avant = form.date.slice(0, 7); lireForm(); if (form.date.slice(0, 7) !== avant) { form.cat = ""; form.edNom = false; form.edNouvelle = false; ensureMois(form.date.slice(0, 7)); } render(); }
  else if (el.id === "file" && el.files[0]) importer(el.files[0]);
});

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const ae = document.activeElement;
  if (ae && ae.id === "f-nom") return validerNomForm();
  if (ae && ae.id === "f-nouvelle") return ajouterCatForm();
  enregistrerForm();
});

/* Pas de zoom : on bloque le pincement et le double appui, comme une vraie app */
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
let dernierAppui = 0;
document.addEventListener("touchend", (e) => { const t = Date.now(); if (t - dernierAppui < 350 && !e.target.closest("input,select")) e.preventDefault(); dernierAppui = t; }, { passive: false });

render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
