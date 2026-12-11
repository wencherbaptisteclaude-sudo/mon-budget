"use strict";
/* Mon Budget : app mobile, données enregistrées sur le téléphone (localStorage). */

const TYPES = [
  ["revenu", "Revenus", "Revenu"],
  ["charge_fixe", "Charges fixes", "Fixe"],
  ["depense", "Dépenses variables", "Dépense"],
  ["epargne", "Épargne", "Épargne"],
  ["dette", "Dettes", "Dette"],
];
const SORTIE = new Set(["charge_fixe", "depense", "dette"]);
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const KEY = "budget.v1";

const euro = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n || 0);
const arrondi = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const num = (s) => Number(String(s).replace(/\s/g, "").replace(",", ".")) || 0;
const typeLabel = (t) => (TYPES.find((x) => x[0] === t) || [])[1] || t;

const pad = (n) => String(n).padStart(2, "0");
const moisDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const aujourdhui = () => { const d = new Date(); return `${moisDe(d)}-${pad(d.getDate())}`; };
function decaler(mois, delta) {
  const [y, m] = mois.split("-").map(Number);
  return moisDe(new Date(y, m - 1 + delta, 1));
}
function libelle(mois) { const [y, m] = mois.split("-").map(Number); return `${MOIS[m - 1]} ${y}`; }

/* ---------- Données ---------- */
let db = charger();
function charger() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.categories) && Array.isArray(d.transactions)) { d.soldes = d.soldes || {}; return d; } } catch (e) {}
  return { categories: [], transactions: [], soldes: {} };
}
function sauver() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Impossible d'enregistrer : mémoire pleine"); }
}

/* ---------- Calculs ---------- */
function catsDuMois(mois) { return db.categories.filter((c) => c.mois === mois); }
function reelParCat(mois) {
  const m = new Map();
  for (const t of db.transactions) if (t.date.slice(0, 7) === mois) m.set(t.cat, arrondi((m.get(t.cat) || 0) + t.montant));
  return m;
}
function totauxMois(mois, source) {
  const cats = catsDuMois(mois), reel = reelParCat(mois);
  const t = { revenu: 0, charge_fixe: 0, depense: 0, epargne: 0, dette: 0 };
  for (const c of cats) t[c.type] += source === "budget" ? c.budget : (reel.get(c.id) || 0);
  for (const k in t) t[k] = arrondi(t[k]);
  t.solde = (db.soldes && db.soldes[mois]) || 0;
  t.reste = arrondi(t.solde + t.revenu - (t.charge_fixe + t.depense + t.epargne + t.dette));
  return t;
}
function pct(v, base) { return base > 0 ? Math.round((v / base) * 1000) / 10 : 0; }

/* ---------- État de l'interface ---------- */
let mois = moisDe(new Date());
let vue = "accueil";
let annee = new Date().getFullYear();
let filtre = "";
let form = null; // {id?, type, cat, montant, date, note}
let toastTimer;

function toast(msg) {
  document.querySelectorAll(".toast").forEach((e) => e.remove());
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg; document.body.appendChild(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 2200);
}

/* ---------- Vues ---------- */
function navMois() {
  return `<div class="monthnav"><button data-a="prev" aria-label="Mois précédent">‹</button><b>${libelle(mois)}</b><button data-a="next" aria-label="Mois suivant">›</button></div>`;
}

function vueAccueil() {
  const cats = catsDuMois(mois), reel = reelParCat(mois);
  const t = totauxMois(mois), b = totauxMois(mois, "budget");
  const ok = t.reste >= 0;
  const fixes = pct(t.charge_fixe, t.revenu), vars = pct(t.depense, t.revenu), ep = pct(t.epargne, t.revenu);
  let html = navMois();
  html += `<section class="hero ${ok ? "" : "neg"}"><small>Reste du mois</small><div class="big">${euro(t.reste)}</div>
    <div class="st">${ok ? "✓ Incident découvert OK" : "⚠ Attention : découvert"}</div><small>Prévu : ${euro(b.reste)}</small></section>`;
  html += `<div class="grid2">
    <div class="card"><div class="lbl">Revenus</div><div class="val green">${euro(t.revenu)}</div></div>
    <div class="card"><div class="lbl">Charges fixes</div><div class="val">${euro(t.charge_fixe)}</div></div>
    <div class="card"><div class="lbl">Dépenses</div><div class="val">${euro(t.depense)}</div></div>
    <div class="card"><div class="lbl">Épargne</div><div class="val green">${euro(t.epargne)}</div></div></div>`;
  html += `<div class="card"><h2>Répartition des revenus</h2>
    <div class="split"><i style="width:${Math.min(fixes, 100)}%;background:var(--c2)"></i><i style="width:${Math.min(vars, 100)}%;background:var(--c1)"></i><i style="width:${Math.min(ep, 100)}%;background:var(--ok)"></i></div>
    <div class="legend"><span><b>${fixes}%</b> fixes</span><span><b>${vars}%</b> variables</span><span><b>${ep}%</b> épargne</span><span>Dettes <b>${euro(t.dette)}</b></span></div></div>`;
  if (!cats.length) html += `<div class="card empty">Aucun budget pour ce mois.<br>Va dans l'onglet Budget pour copier celui du mois précédent.</div>`;
  for (const [type, nom] of TYPES) {
    const cs = cats.filter((c) => c.type === type);
    if (!cs.length) continue;
    html += `<section class="card"><h2>${nom}</h2>`;
    for (const c of cs) {
      const v = reel.get(c.id) || 0;
      const depasse = SORTIE.has(type) && v > c.budget + 0.001;
      const w = c.budget > 0 ? Math.min((v / c.budget) * 100, 100) : v > 0 ? 100 : 0;
      html += `<div class="row"><div class="l"><span>${esc(c.nom)}</span><span class="${depasse ? "red" : ""}"><b>${euro(v)}</b> <em>/ ${euro(c.budget)}</em></span></div><div class="bar"><i class="${depasse ? "over" : ""}" style="width:${w}%"></i></div></div>`;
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
    const d = new Date(t.date + "T12:00:00").toLocaleDateString("fr-FR");
    html += `<div class="item"><div style="min-width:0"><p>${esc(c ? c.nom : "—")}</p><small>${d}${t.note ? " · " + esc(t.note) : ""}</small></div>
      <span class="amt ${sortie ? "" : "green"}">${sortie ? "−" : "+"}${euro(t.montant)}</span>
      <span><button class="icon-btn" data-a="edit" data-id="${t.id}" aria-label="Modifier">✏️</button><button class="icon-btn" data-a="del" data-id="${t.id}" aria-label="Supprimer">🗑️</button></span></div>`;
  }
  return html + `</div>`;
}

function vueBudget() {
  const cats = catsDuMois(mois);
  let html = navMois();
  html += `<button class="btn ghost" data-a="copier" style="margin-bottom:12px">Copier le budget du mois précédent</button>`;
  html += `<section class="card"><h2>Solde du compte en début de mois</h2><input inputmode="decimal" data-a="solde" value="${String((db.soldes && db.soldes[mois]) || 0).replace(".", ",")}" aria-label="Solde du compte en début de mois"><p class="hint" style="margin:8px 0 0">Il est ajouté au « Reste » du mois, comme dans ton Google Sheet.</p></section>`;
  for (const [type, nom] of TYPES) {
    html += `<section class="card"><h2>${nom}</h2>`;
    for (const c of cats.filter((x) => x.type === type)) {
      html += `<div class="cat-row"><input type="text" value="${esc(c.nom)}" data-a="nom" data-id="${c.id}" aria-label="Nom"><input inputmode="decimal" value="${String(c.budget).replace(".", ",")}" data-a="budget" data-id="${c.id}" aria-label="Budget ${esc(c.nom)}"><button class="icon-btn" data-a="delcat" data-id="${c.id}" aria-label="Supprimer la catégorie">🗑️</button></div>`;
    }
    html += `<div class="add-row"><input type="text" placeholder="Nouvelle catégorie" id="new-${type}"><button data-a="addcat" data-type="${type}" aria-label="Ajouter la catégorie">+</button></div></section>`;
  }
  html += `<section class="card"><h2>Sauvegarde</h2><p class="hint">Tes données sont enregistrées sur ce téléphone. Fais une copie de temps en temps.</p>
    <button class="btn" data-a="export">Télécharger une sauvegarde</button>
    <button class="btn ghost" data-a="import">Importer une sauvegarde</button>
    <input type="file" id="file" accept="application/json,.json" hidden></section>`;
  return html;
}

function vueAnnee() {
  const lignes = MOIS.map((nom, i) => {
    const m = `${annee}-${pad(i + 1)}`;
    return { nom, ...totauxMois(m) };
  });
  const depenses = (l) => arrondi(l.charge_fixe + l.depense + l.dette);
  const max = Math.max(1, ...lignes.map((l) => Math.max(l.revenu, depenses(l))));
  const W = 360, H = 170, bw = 11, gap = (W - 12 * bw * 2) / 13;
  let svg = `<svg viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Revenus et dépenses par mois">`;
  lignes.forEach((l, i) => {
    const x = gap + i * (bw * 2 + gap);
    const h1 = (l.revenu / max) * H, h2 = (depenses(l) / max) * H;
    svg += `<rect x="${x}" y="${H - h1}" width="${bw}" height="${h1}" rx="2" fill="var(--ok)"/><rect x="${x + bw}" y="${H - h2}" width="${bw}" height="${h2}" rx="2" fill="var(--danger)"/><text x="${x + bw}" y="${H + 13}" text-anchor="middle">${l.nom.slice(0, 3)}</text>`;
  });
  svg += `</svg>`;
  const f = (v) => (v ? v.toFixed(2).replace(".", ",") : "–");
  let html = `<div class="seg">${[2026, 2027].map((a) => `<button data-a="annee" data-y="${a}" class="${a === annee ? "on" : ""}">${a}</button>`).join("")}</div>`;
  html += `<div class="chart">${svg}<div class="legend" style="justify-content:center;gap:16px;padding:4px 0"><span class="green">■ Revenus</span><span class="red">■ Dépenses</span></div></div>`;
  html += `<div class="tablewrap"><table><thead><tr><th>Mois</th><th>Revenus</th><th>Fixes</th><th>Dép.</th><th>Épargne</th><th>Dettes</th><th>Reste</th></tr></thead><tbody>`;
  for (const l of lignes) {
    const vide = !l.revenu && !l.charge_fixe && !l.depense && !l.epargne && !l.dette;
    html += `<tr><td>${l.nom}</td><td>${f(l.revenu)}</td><td>${f(l.charge_fixe)}</td><td>${f(l.depense)}</td><td>${f(l.epargne)}</td><td>${f(l.dette)}</td><td class="${l.reste < 0 ? "red" : l.reste > 0 ? "green" : ""}"><b>${vide ? "–" : l.reste.toFixed(2).replace(".", ",")}</b></td></tr>`;
  }
  return html + `</tbody></table></div>`;
}

function vueSheet() {
  if (!form) return "";
  const cats = db.categories.filter((c) => c.mois === form.date.slice(0, 7) && c.type === form.type);
  return `<div class="sheet-bg" data-a="fermer"><form class="sheet" id="form">
    <h3>${form.id ? "Modifier la transaction" : "Nouvelle transaction"}</h3>
    <div class="types">${TYPES.map(([k, , court]) => `<button type="button" data-a="ftype" data-t="${k}" class="${form.type === k ? "on" : ""}">${court}</button>`).join("")}</div>
    <div class="amount"><input id="f-montant" inputmode="decimal" placeholder="0,00" value="${esc(form.montant)}" aria-label="Montant"><span>€</span></div>
    <div class="chips">${cats.length ? cats.map((c) => `<button type="button" data-a="fcat" data-id="${c.id}" class="${form.cat === c.id ? "on" : ""}">${esc(c.nom)}</button>`).join("") : `<p class="hint">Aucune catégorie « ${typeLabel(form.type)} » ce mois-ci. Ajoute-la dans l'onglet Budget.</p>`}</div>
    <div class="two"><input type="date" id="f-date" value="${form.date}" aria-label="Date"><input type="text" id="f-note" placeholder="Note (facultatif)" value="${esc(form.note)}" aria-label="Note"></div>
    <button class="btn" type="submit">${form.id ? "Enregistrer" : "Ajouter"}</button></form></div>`;
}

function render() {
  const corps = { accueil: vueAccueil, transactions: vueTransactions, budget: vueBudget, annee: vueAnnee }[vue]();
  const onglets = [["accueil", "🏠", "Accueil"], ["transactions", "🧾", "Transactions"], ["budget", "💶", "Budget"], ["annee", "📊", "Année"]];
  document.getElementById("app").innerHTML = `<div class="wrap">
    <header class="top"><div class="brand"><img src="icons/icon.svg" alt="">Mon Budget</div><button class="icon-btn" data-a="theme" aria-label="Changer de thème">${document.documentElement.classList.contains("dark") ? "☀️" : "🌙"}</button></header>
    ${corps}</div>
    <button class="fab" data-a="ajout" aria-label="Ajouter une transaction">+</button>
    <nav class="tabs"><div>${onglets.map(([k, i, l]) => `<button data-a="vue" data-v="${k}" class="${vue === k ? "on" : ""}"><span>${i}</span>${l}</button>`).join("")}</div></nav>${vueSheet()}`;
}

/* ---------- Actions ---------- */
function lireForm() {
  if (!form) return;
  const m = document.getElementById("f-montant"), d = document.getElementById("f-date"), n = document.getElementById("f-note");
  if (m) form.montant = m.value; if (d && d.value) form.date = d.value; if (n) form.note = n.value;
}

function ouvrirForm(tx) {
  if (tx) {
    const c = db.categories.find((x) => x.id === tx.cat);
    form = { id: tx.id, type: c ? c.type : "depense", cat: tx.cat, montant: String(tx.montant).replace(".", ","), date: tx.date, note: tx.note || "" };
  } else form = { type: "depense", cat: "", montant: "", date: aujourdhui(), note: "" };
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
  if (date.slice(0, 7) !== mois) mois = date.slice(0, 7);
  render();
}

function copierBudget() {
  const prec = catsDuMois(decaler(mois, -1));
  if (!prec.length) return toast("Aucun budget le mois précédent");
  for (const p of prec) {
    const ex = db.categories.find((c) => c.mois === mois && c.type === p.type && c.nom === p.nom);
    if (ex) ex.budget = p.budget;
    else db.categories.push({ id: uid(), mois, type: p.type, nom: p.nom, budget: p.budget });
  }
  sauver(); toast("Budget copié"); render();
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
  else if (a === "edit") ouvrirForm(db.transactions.find((t) => t.id === id));
  else if (a === "del") { if (confirm("Supprimer cette transaction ?")) { db.transactions = db.transactions.filter((t) => t.id !== id); sauver(); toast("Transaction supprimée"); render(); } }
  else if (a === "ftype") { lireForm(); form.type = el.dataset.t; form.cat = ""; render(); }
  else if (a === "fcat") { lireForm(); form.cat = id; render(); }
  else if (a === "copier") copierBudget();
  else if (a === "addcat") {
    const inp = document.getElementById("new-" + el.dataset.type), nom = inp.value.trim();
    if (!nom) return;
    db.categories.push({ id: uid(), mois, type: el.dataset.type, nom, budget: 0 }); sauver(); render();
  }
  else if (a === "delcat") {
    const c = db.categories.find((x) => x.id === id);
    if (c && confirm(`Supprimer « ${c.nom} » et ses transactions ?`)) {
      db.categories = db.categories.filter((x) => x.id !== id); db.transactions = db.transactions.filter((t) => t.cat !== id); sauver(); render();
    }
  }
  else if (a === "annee") { annee = Number(el.dataset.y); render(); }
  else if (a === "export") exporter();
  else if (a === "import") document.getElementById("file").click();
});

document.addEventListener("change", (e) => {
  const el = e.target, a = el.dataset && el.dataset.a;
  if (a === "filtre") { filtre = el.value; render(); }
  else if (a === "solde") { db.soldes = db.soldes || {}; db.soldes[mois] = arrondi(num(el.value)); sauver(); el.value = String(db.soldes[mois]).replace(".", ","); toast("Solde enregistré"); }
  else if (a === "nom") { const c = db.categories.find((x) => x.id === el.dataset.id); if (c && el.value.trim()) { c.nom = el.value.trim(); sauver(); } }
  else if (a === "budget") { const c = db.categories.find((x) => x.id === el.dataset.id); if (c) { c.budget = arrondi(num(el.value)); sauver(); el.value = String(c.budget).replace(".", ","); } }
  else if (el.id === "f-date") { const avant = form.date.slice(0, 7); lireForm(); if (form.date.slice(0, 7) !== avant) form.cat = ""; render(); }
  else if (el.id === "file" && el.files[0]) importer(el.files[0]);
});

document.addEventListener("submit", (e) => { e.preventDefault(); enregistrerForm(); });

render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
