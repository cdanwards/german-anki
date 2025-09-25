/* eslint-disable no-console */
// Prettier: {"semi": false, "useTabs": true, "singleQuote": true}
import fs from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";
import pLimit from "p-limit";

/**
 * Output fields (CSV for Anki):
 * Front,Back,Tags
 * Front: German infinitive verb
 * Back: Simple text with conjugations
 */

const LIST_URL = "https://verben.org/en/top-500-german-verbs/";

// Some mixed/edge verbs whose forms aren’t purely weak or purely strong.
// We hardcode a minimal override map so we don’t have to over-scrape.
// Values: { praet: string, part2: string, aux?: 'hat' | 'ist' }
const OVERRIDES: Record<
  string,
  { praet: string; part2: string; aux?: "hat" | "ist" }
> = {
  bringen: { praet: "brachte", part2: "gebracht", aux: "hat" },
  denken: { praet: "dachte", part2: "gedacht", aux: "hat" },
  kennen: { praet: "kannte", part2: "gekannt", aux: "hat" },
  nennen: { praet: "nannte", part2: "genannt", aux: "hat" },
  brennen: { praet: "brannte", part2: "gebrannt", aux: "hat" },
  mischen: undefined as any, // place-holder example if you want to expand later
  senden: { praet: "sandte", part2: "gesandt", aux: "hat" }, // also regular: 'sendete/gesendet'
  wenden: { praet: "wandte", part2: "gewandt", aux: "hat" }, // also regular: 'wendete/gewendet'
  wissen: { praet: "wusste", part2: "gewusst", aux: "hat" },
  sein: { praet: "war", part2: "gewesen", aux: "ist" },
  haben: { praet: "hatte", part2: "gehabt", aux: "hat" },
  werden: { praet: "wurde", part2: "geworden", aux: "ist" },
  bleiben: { praet: "blieb", part2: "geblieben", aux: "ist" },
  gehen: { praet: "ging", part2: "gegangen", aux: "ist" },
  kommen: { praet: "kam", part2: "gekommen", aux: "ist" },
  laufen: { praet: "lief", part2: "gelaufen", aux: "ist" },
  fahren: { praet: "fuhr", part2: "gefahren", aux: "ist" },
  essen: { praet: "aß", part2: "gegessen", aux: "hat" },
  sehen: { praet: "sah", part2: "gesehen", aux: "hat" },
  geben: { praet: "gab", part2: "gegeben", aux: "hat" },
  nehmen: { praet: "nahm", part2: "genommen", aux: "hat" },
  finden: { praet: "fand", part2: "gefunden", aux: "hat" },
  stehen: { praet: "stand", part2: "gestanden", aux: "hat" },
  lassen: { praet: "ließ", part2: "gelassen", aux: "hat" },
  trinken: { praet: "trank", part2: "getrunken", aux: "hat" },
  schreiben: { praet: "schrieb", part2: "geschrieben", aux: "hat" },
  lesen: { praet: "las", part2: "gelesen", aux: "hat" },
  helfen: { praet: "half", part2: "geholfen", aux: "hat" },
  sprechen: { praet: "sprach", part2: "gesprochen", aux: "hat" },
  tragen: { praet: "trug", part2: "getragen", aux: "hat" },
  treffen: { praet: "traf", part2: "getroffen", aux: "hat" },
  schlafen: { praet: "schlief", part2: "geschlafen", aux: "hat" },
  fallen: { praet: "fiel", part2: "gefallen", aux: "ist" },
  ziehen: { praet: "zog", part2: "gezogen", aux: "hat" }, // can be 'ist' with motion; default 'hat'
  mögen: { praet: "mochte", part2: "gemocht", aux: "hat" },
  können: { praet: "konnte", part2: "gekonnt", aux: "hat" },
  müssen: { praet: "musste", part2: "gemusst", aux: "hat" },
  dürfen: { praet: "durfte", part2: "gedurft", aux: "hat" },
  sollen: { praet: "sollte", part2: "gesollt", aux: "hat" },
  wollen: { praet: "wollte", part2: "gewollt", aux: "hat" },
};

/**
 * Weak-verb heuristics
 * - Partizip II: ge + stem + t (unless endsWith -ieren, then just stem + -iert; separable handled on the page)
 * - Präteritum (ich): stem + -te
 */
const partizipWeak = (inf: string): string => {
  if (inf.endsWith("ieren")) return inf.slice(0, -5) + "iert";
  // strip -en or -n
  let stem = inf.endsWith("en")
    ? inf.slice(0, -2)
    : inf.endsWith("n")
    ? inf.slice(0, -1)
    : inf;
  return `ge${stem}t`;
};
const praetWeak = (inf: string): string => {
  let stem = inf.endsWith("en")
    ? inf.slice(0, -2)
    : inf.endsWith("n")
    ? inf.slice(0, -1)
    : inf;
  return `${stem}te`;
};

/**
 * Known motion verbs that almost always take 'sein'
 */
const MOTION_SEIN = new Set([
  "gehen",
  "kommen",
  "fahren",
  "laufen",
  "fallen",
  "fliegen",
  "rennen",
  "steigen",
  "aufstehen",
  "aufgehen",
  "auftreten",
  "aufwachen",
  "sterben",
  "werden",
  "bleiben",
]);

// Common reflexive verbs (without "sich")
const REFLEXIVE_VERBS = new Set([
  "anziehen",
  "ausziehen",
  "waschen",
  "rasieren",
  "kämmen",
  "schminken",
  "entschuldigen",
  "freuen",
  "ärgern",
  "wundern",
  "sorgen",
  "erinnern",
  "vorstellen",
  "unterhalten",
  "verabschieden",
  "treffen",
  "kennen",
  "lieben",
  "streiten",
  "versöhnen",
  "setzen",
  "hinlegen",
  "umdrehen",
  "bewegen",
  "entspannen",
  "konzentrieren",
  "interessieren",
  "aufregen",
  "beruhigen",
  "entscheiden",
  "beeilen",
  "verhalten",
  "benehmen",
  "schämen",
  "fürchten",
  "sehnen",
  "streben",
  "bemühen",
  "beeilen",
  "verspäten",
  "verirren",
  "verlaufen",
  "verschließen",
  "öffnen",
  "schließen",
  "verstecken",
  "zeigen",
  "ausruhen",
  "erholen",
  "entspannen",
  "konzentrieren",
  "beteiligen",
  "einmischen",
  "interessieren",
  "spezialisieren",
  "beschäftigen",
  "aufhalten",
  "aufregen",
  "beruhigen",
  "entspannen",
  "entscheiden",
  "einigen",
  "trennen",
  "verabschieden",
  "verabreden",
  "versprechen",
  "vornehmen",
  "vorbereiten",
  "vorstellen",
  "wundern",
  "freuen",
  "ärgern",
  "schämen",
  "fürchten",
  "interessieren",
  "sorgen",
  "kümmern",
]);

// Common English translations for German verbs
const ENGLISH_TRANSLATIONS: Record<string, string> = {
  // Essential verbs
  sein: "to be",
  haben: "to have",
  werden: "to become",
  können: "to be able to, can",
  müssen: "to have to, must",
  sollen: "to be supposed to, should",
  wollen: "to want",
  dürfen: "to be allowed to, may",
  mögen: "to like",
  machen: "to make, do",
  gehen: "to go, walk",
  kommen: "to come",
  sagen: "to say, tell",
  sehen: "to see",
  wissen: "to know",
  geben: "to give",
  nehmen: "to take",
  finden: "to find",
  denken: "to think",
  stehen: "to stand",
  bleiben: "to stay, remain",
  liegen: "to lie",
  sitzen: "to sit",
  bringen: "to bring",
  lassen: "to let, allow",
  sprechen: "to speak",
  arbeiten: "to work",
  leben: "to live",
  fahren: "to drive, ride",
  schreiben: "to write",
  lesen: "to read",
  hören: "to hear, listen",
  helfen: "to help",
  lernen: "to learn",
  fragen: "to ask",
  antworten: "to answer",
  zeigen: "to show",
  kaufen: "to buy",
  verkaufen: "to sell",
  bezahlen: "to pay",
  kosten: "to cost",
  beginnen: "to begin, start",
  enden: "to end",
  öffnen: "to open",
  schließen: "to close",
  warten: "to wait",
  besuchen: "to visit",
  treffen: "to meet",
  vergessen: "to forget",
  erinnern: "to remember",
  verstehen: "to understand",
  erklären: "to explain",
  erzählen: "to tell, narrate",
  singen: "to sing",
  tanzen: "to dance",
  spielen: "to play",
  gewinnen: "to win",
  verlieren: "to lose",
  kochen: "to cook",
  essen: "to eat",
  trinken: "to drink",
  schlafen: "to sleep",
  waschen: "to wash",
  putzen: "to clean",
  reparieren: "to repair",
  bauen: "to build",
  pflanzen: "to plant",
  wachsen: "to grow",
  sterben: "to die",
  heiraten: "to marry",
  lieben: "to love",
  hassen: "to hate",
  brauchen: "to need",
  suchen: "to search, look for",
  versuchen: "to try",
  schaffen: "to manage, create",
  passieren: "to happen",
  entwickeln: "to develop",
  verbessern: "to improve",
  ändern: "to change",
  bewegen: "to move",
  halten: "to hold, keep",
  legen: "to lay, put",
  setzen: "to set, put",
  stellen: "to place, put",
  hängen: "to hang",
  ziehen: "to pull, draw",
  drücken: "to press, push",
  schlagen: "to hit, beat",
  treten: "to kick, step",
  springen: "to jump",
  rennen: "to run",
  laufen: "to run, walk",
  fliegen: "to fly",
  steigen: "to climb, rise",
  fallen: "to fall",
  sinken: "to sink",
  aufstehen: "to get up",

  // Additional common verbs from the list
  abgeben: "to give away, hand over",
  abkommen: "to depart, deviate",
  abrufen: "to call up, retrieve",
  aktivieren: "to activate",
  aktualisieren: "to update",
  akzeptieren: "to accept",
  anbieten: "to offer",
  anfangen: "to begin, start",
  anfragen: "to inquire",
  angeben: "to state, specify",
  anlegen: "to invest, create",
  anmelden: "to register, log in",
  annehmen: "to accept, assume",
  anpassen: "to adapt, adjust",
  anrufen: "to call (phone)",
  ansehen: "to look at, regard",
  anzeigen: "to display, report",
  assoziieren: "to associate",
  aufhören: "to stop, cease",
  aufnehmen: "to record, accept",
  auftreten: "to appear, occur",
  aufweisen: "to show, display",
  ausführen: "to execute, carry out",
  aussehen: "to look, appear",
  äußern: "to express, voice",
  auswählen: "to select, choose",
  basieren: "to base",
  beachten: "to observe, note",
  bearbeiten: "to edit, process",
  bedenken: "to consider, think about",
  bedeuten: "to mean, signify",
  beeinflussen: "to influence, affect",
  beeinträchtigen: "to impair, affect",
  beenden: "to end, finish",
  befassen: "to deal with",
  befinden: "to be located",
  begrüßen: "to greet, welcome",
  behalten: "to keep, retain",
  behandeln: "to treat, handle",
  behaupten: "to claim, assert",
  beibehalten: "to maintain, keep",
  beinhalten: "to include, contain",
  beitragen: "to contribute",
  bekämpfen: "to fight, combat",
  bekommen: "to get, receive",
  bemühen: "to endeavor, try",
  benötigen: "to require, need",
  benutzen: "to use, utilize",
  beobachten: "to observe, watch",
  berechnen: "to calculate, compute",
  bereitstellen: "to provide, make available",
  berichten: "to report, inform",
  berücksichtigen: "to consider, take into account",
  beruhen: "to be based on, rest on",
  beschäftigen: "to employ, occupy",
  beschleunigen: "to accelerate, speed up",
  beschränken: "to limit, restrict",
  besitzen: "to own, possess",
  bestätigen: "to confirm, verify",
  bestehen: "to exist, consist",
  bestimmen: "to determine, define",
  betonen: "to emphasize, stress",
  betrachten: "to consider, view",
  betreffen: "to concern, affect",
  betreiben: "to operate, run",
  beweisen: "to prove, demonstrate",
  bewerten: "to evaluate, assess",
  bewirken: "to cause, bring about",
  beziehen: "to relate, refer",
  bieten: "to offer, provide",
  bilden: "to form, educate",
  bitten: "to ask, request",
  brechen: "to break, fracture",
  danken: "to thank",
  darstellen: "to represent, depict",
  deaktivieren: "to deactivate",
  decken: "to cover, meet",
  definieren: "to define",
  dienen: "to serve",
  diskutieren: "to discuss",
  drehen: "to turn, rotate",
  drucken: "to print",
  durchführen: "to carry out, conduct",
  einen: "to unite",
  einfügen: "to insert, add",
  eingeben: "to enter, input",
  eingehen: "to go into, deal with",
  einigen: "to unite, agree",
  einrichten: "to set up, establish",
  einschließen: "to include, enclose",
  einsetzen: "to use, deploy",
  einstellen: "to set, adjust",
  empfangen: "to receive, welcome",
  empfehlen: "to recommend, advise",
  entfernen: "to remove, delete",
  enthalten: "to contain, include",
  entscheiden: "to decide",
  entschuldigen: "to apologize, excuse",
  entsprechen: "to correspond, match",
  entstehen: "to arise, develop",
  erfahren: "to experience, learn",
  erfassen: "to capture, record",
  erfolgen: "to take place, occur",
  erfordern: "to require, demand",
  erfüllen: "to fulfill, meet",
  ergeben: "to result, yield",
  ergreifen: "to seize, take",
  erhalten: "to receive, maintain",
  erheben: "to raise, levy",
  erhöhen: "to increase, raise",
  erkennen: "to recognize, identify",
  erlassen: "to issue, enact",
  erlauben: "to allow, permit",
  erleben: "to experience",
  erleichtern: "to facilitate, ease",
  ermitteln: "to determine, investigate",
  ermöglichen: "to enable, make possible",
  erreichen: "to reach, achieve",
  erscheinen: "to appear, be published",
  ersetzen: "to replace, substitute",
  erstellen: "to create, generate",
  ersuchen: "to request, ask",
  erteilen: "to grant, give",
  erwarten: "to expect, await",
  erweitern: "to expand, extend",
  erzeugen: "to generate, produce",
  erzielen: "to achieve, attain",
  exportieren: "to export",
  fällen: "to fell, decide",
  fangen: "to catch, capture",
  feiern: "to celebrate",
  festlegen: "to establish, define",
  feststellen: "to establish, determine",
  folgen: "to follow",
  fordern: "to demand, require",
  fördern: "to promote, support",
  formen: "to form, shape",
  fortsetzen: "to continue",
  freien: "to court, woo",
  fügen: "to add, join",
  fühlen: "to feel",
  führen: "to lead, conduct",
  funktionieren: "to function, work",
  garantieren: "to guarantee",
  gebieten: "to command, order",
  gefallen: "to please, like",
  gehören: "to belong",
  gelangen: "to reach, get to",
  geleiten: "to guide, lead",
  gelten: "to be valid, count",
  genießen: "to enjoy",
  geraten: "to get into, turn out",
  geschehen: "to happen, occur",
  gestalten: "to design, shape",
  gestatten: "to permit, allow",
  gewähren: "to grant, provide",
  gewährleisten: "to guarantee, ensure",
  glauben: "to believe, think",
  gleichen: "to equal, resemble",
  grenzen: "to border",
  gründen: "to found, establish",
  haken: "to hook, catch",
  handeln: "to act, trade",
  heißen: "to be called, mean",
  herausfinden: "to find out, discover",
  herstellen: "to produce, manufacture",
  herunterladen: "to download",
  hinzufügen: "to add",
  hoffen: "to hope",
  holen: "to fetch, get",
  identifizieren: "to identify",
  importieren: "to import",
  informieren: "to inform",
  installieren: "to install",
  investieren: "to invest",
  kämpfen: "to fight, struggle",
  kanten: "to edge, border",
  klicken: "to click",
  knoten: "to knot, tie",
  komplizieren: "to complicate",
  konfigurieren: "to configure",
  kontrollieren: "to control, check",
  konzentrieren: "to concentrate",
  kopieren: "to copy",
  korrigieren: "to correct",
  kriegen: "to get, receive",
  kümmern: "to care, worry",
  lachen: "to laugh",
  laden: "to load, invite",
  lasten: "to burden, weigh",
  leiben: "to remain",
  leiden: "to suffer",
  leisten: "to perform, achieve",
  liefern: "to deliver, supply",
  linken: "to link",
  listen: "to list",
  lodern: "to blaze, flare",
  löschen: "to delete, extinguish",
  lösen: "to solve, dissolve",
  markieren: "to mark, highlight",
  meinen: "to mean, think",
  meistern: "to master",
  melden: "to report, announce",
  mengen: "to mix",
  messen: "to measure",
  mitteilen: "to inform, communicate",
  mosern: "to complain, grumble",
  navigieren: "to navigate",
  nennen: "to name, call",
  normen: "to standardize",
  nutzen: "to use, utilize",
  passen: "to fit, suit",
  planen: "to plan",
  polen: "to polarize",
  positionieren: "to position",
  posten: "to post",
  preisen: "to praise",
  proben: "to rehearse, test",
  profitieren: "to profit, benefit",
  prüfen: "to test, examine",
  punkten: "to score, point",
  qualifizieren: "to qualify",
  quellen: "to source, originate",
  rahmen: "to frame",
  reagieren: "to react, respond",
  rechnen: "to calculate, count",
  rechten: "to right, correct",
  reden: "to talk, speak",
  reduzieren: "to reduce",
  regeln: "to regulate, rule",
  reichen: "to reach, suffice",
  reifen: "to mature, ripen",
  reisen: "to travel",
  retten: "to save, rescue",
  richten: "to direct, judge",
  riechen: "to smell",
  rinnen: "to flow, run",
  rollen: "to roll",
  rücken: "to move, push",
  rufen: "to call, shout",
  sammeln: "to collect, gather",
  saufen: "to drink heavily",
  schaden: "to damage, harm",
  schalten: "to switch, shift",
  schatten: "to shadow",
  schätzen: "to estimate, appreciate",
  schauen: "to look, watch",
  scheiden: "to separate, divorce",
  scheinen: "to seem, shine",
  scheren: "to shear, cut",
  schichten: "to layer, stack",
  schicken: "to send",
  schmelzen: "to melt",
  schmerzen: "to hurt, ache",
  schneiden: "to cut",
  schnellen: "to shoot, spring",
  schönen: "to beautify",
  schreiten: "to stride, proceed",
  schulden: "to owe",
  schützen: "to protect",
  schwellen: "to swell",
  seihen: "to strain, filter",
  senden: "to send",
  senken: "to lower, reduce",
  sichern: "to secure, save",
  sicherstellen: "to ensure",
  sieben: "to sieve, filter",
  sondern: "to separate",
  sorgen: "to worry, care",
  spalten: "to split, divide",
  sparen: "to save",
  speichern: "to save, store",
  spuren: "to track, trace",
  stammen: "to originate, come from",
  stärken: "to strengthen",
  starten: "to start, launch",
  stattfinden: "to take place",
  steigern: "to increase, boost",
  steuern: "to control, steer",
  stimmen: "to vote, agree",
  stoppen: "to stop",
  stunden: "to bill by the hour",
  stürzen: "to fall, overthrow",
  stützen: "to support, prop up",
  tagen: "to meet, convene",
  teilen: "to share, divide",
  teilnehmen: "to participate",
  testen: "to test",
  ticken: "to tick",
  töten: "to kill",
  tragen: "to carry, wear",
  treiben: "to drive, push",
  trennen: "to separate",
  tun: "to do",
  übereinkommen: "to agree",
  überfragen: "to overcharge",
  überleben: "to survive",
  überlegen: "to think over",
  übermitteln: "to transmit, convey",
  übernehmen: "to take over, assume",
  überprüfen: "to check, verify",
  übertragen: "to transfer, broadcast",
  überwachen: "to monitor, supervise",
  überzeugen: "to convince",
  umbringen: "to kill",
  umfassen: "to include, encompass",
  umgeben: "to surround",
  umsetzen: "to implement, convert",
  unterliegen: "to be subject to, lose",
  unternehmen: "to undertake",
  unterscheiden: "to distinguish, differ",
  unterstützen: "to support",
  untersuchen: "to examine, investigate",
  verändern: "to change, alter",
  verbinden: "to connect, link",
  verbrechen: "to commit a crime",
  verbringen: "to spend (time)",
  verdienen: "to earn, deserve",
  verfahren: "to proceed, act",
  verfolgen: "to pursue, track",
  verfügen: "to have, dispose of",
  vergleichen: "to compare",
  verhalten: "to behave",
  verhindern: "to prevent",
  verlangen: "to demand, require",
  verleihen: "to lend, grant",
  vermeiden: "to avoid",
  veröffentlichen: "to publish",
  verraten: "to betray, reveal",
  verringern: "to reduce, decrease",
  verschieben: "to postpone, move",
  verschwinden: "to disappear",
  versehen: "to provide, equip",
  versprechen: "to promise",
  verstärken: "to strengthen, amplify",
  verstecken: "to hide",
  verteidigen: "to defend",
  vertrauen: "to trust",
  vertreten: "to represent, substitute",
  verwalten: "to manage, administer",
  verwenden: "to use, employ",
  verzichten: "to waive, give up",
  vorgehen: "to proceed, advance",
  vorhaben: "to plan, intend",
  vorlegen: "to present, submit",
  vorliegen: "to be present, exist",
  vornehmen: "to carry out, make",
  vorstellen: "to introduce, imagine",
  vorwerfen: "to accuse, reproach",
  wagen: "to dare, risk",
  wählen: "to choose, vote",
  weben: "to weave",
  wechseln: "to change, exchange",
  weisen: "to point, indicate",
  weißen: "to whiten",
  wenden: "to turn, address",
  werten: "to evaluate, assess",
  wesen: "to be, exist",
  wetten: "to bet",
  wiederherstellen: "to restore, recover",
  wiederholen: "to repeat",
  winken: "to wave",
  wirken: "to work, act",
  wohnen: "to live, reside",
  wundernehmen: "to amaze, astonish",
  wünschen: "to wish, want",
  zahlen: "to pay",
  zählen: "to count",
  zeichnen: "to draw, sign",
  zerstören: "to destroy",
  zielen: "to aim, target",
  zugreifen: "to access, grab",
  zulassen: "to allow, permit",
  zuordnen: "to assign, classify",
  zusammenstoßen: "to collide",
  zustimmen: "to agree",
  zuweisen: "to assign, allocate",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getHTML(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": "dan-anki-scraper/1.0" },
  });
  if (!res.ok) throw new Error(`GET ${url} ${res.status}`);
  return await res.text();
}

async function scrapeTop500(): Promise<Array<string>> {
  const html = await getHTML(LIST_URL);
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  // On the list page, verbs are anchor elements under the content; grab their text
  const anchors = [...doc.querySelectorAll("a")].map(
    (a) => a.textContent?.trim() ?? ""
  );
  // Filter to likely verbs (lowercase, no spaces, has letters)
  const raw = anchors.filter((t) => /^[a-zäöüß]+$/i.test(t));
  // Deduplicate + basic scrub (the page occasionally repeats or includes odd tokens)
  const uniq = [...new Set(raw)];
  // Optional: filter out obvious non-verbs you don’t want
  const blacklist = new Set([
    "jungen",
    "frieden",
    "leiben",
    "listen",
    "kanten",
    "länden",
    "langen",
  ]); // noisy entries seen on page
  const verbs = uniq.filter((v) => !blacklist.has(v));
  return verbs;
}

function conjUrl(inf: string): string {
  // verben.org uses umlautful slugs; their EN route accepts ascii for common umlauts too,
  // but we keep it verbatim to be safe.
  return `https://verben.org/en/conjugation/${encodeURIComponent(inf)}`;
}

type Row = {
  inf: string;
  praet: string;
  part2: string;
  aux: "hat" | "ist";
  url: string;
  tags: string;
  english?: string;
  isReflexive?: boolean;
};

type AnkiCard = {
  front: string;
  back: string;
  tags: string;
};

async function scrapeConjugationBasics(inf: string): Promise<Partial<Row>> {
  const url = conjUrl(inf);
  const html = await getHTML(url);
  const dom = new JSDOM(html);
  const doc = dom.window.document;

  // Get English translation from page title or header
  let english = "";
  const title = doc.querySelector("title")?.textContent ?? "";
  const titleMatch = title.match(/\b(\w+(?:\s+\w+)*)\s*meaning/i);
  if (titleMatch) {
    english = titleMatch[1];
  } else {
    // Try to find translation in the page content
    const allText = doc.body?.textContent ?? "";
    const translationMatch = allText.match(
      new RegExp(`${inf}\\s*meaning\\s*([^\\n]+)`, "i")
    );
    if (translationMatch) {
      english = translationMatch[1].trim();
    }
  }

  // Pull a couple of canonical forms off the page. The site renders labeled sections:
  // - "Simple past / Präteritum" list, first bullet = ich-form
  // - "Past participle / Partizip Perfekt"
  // - Auxiliary can often be inferred by presence of 'ist' vs 'hat' in Perfekt lines.
  const getTextList = (selector: string) =>
    [...doc.querySelectorAll(selector)].map(
      (li) => li.textContent?.trim().replace(/\s+/g, " ") ?? ""
    );

  const praetItems = getTextList(
    'h3:contains("Simple past"), h3:contains("Präteritum"), h3:contains("Simple past") + ul li'
  );
  // Fallback: grep all lists and pick the first ich- form with 1 word
  let praet = "";
  const allLis = getTextList("li");
  const ichPraet = allLis.find((t) => /^ich\s+[^\s]+$/.test(t));
  if (ichPraet) praet = ichPraet.split(/\s+/)[1];

  // Partizip II
  let part2 = "";
  const partHeader = [...doc.querySelectorAll("h3")].find((h) =>
    /Partizip\s+Perfekt|Past participle/i.test(h.textContent ?? "")
  );
  if (partHeader) {
    const ul = partHeader.nextElementSibling;
    if (ul?.nodeName === "UL") {
      const li = ul.querySelector("li:last-child");
      if (li) {
        const raw = li.textContent?.trim() ?? "";
        const m = raw.match(/ge\S+/i);
        if (m) part2 = m[0].replace(/\s+/g, "");
      }
    }
  }

  // Auxiliary: look in Perfekt lines; if contains 'bin/bist/ist/sind/seid', choose 'ist' else 'hat'
  let aux: "hat" | "ist" = "hat";
  const perfektLines = allLis.filter((l) =>
    /\b(habe|hast|hat|haben|habt|bin|bist|ist|sind|seid)\b/i.test(l)
  );
  if (
    perfektLines.some((l) =>
      /\bbin\b|\bbist\b|\bist\b|\bsind\b|\bseid\b/i.test(l)
    )
  ) {
    aux = "ist";
  }

  return { praet, part2, aux, url, english };
}

function buildWeakRow(inf: string): Row {
  const part2 = partizipWeak(inf);
  const praet = praetWeak(inf);
  const aux = MOTION_SEIN.has(inf) ? "ist" : "hat";
  const english = ENGLISH_TRANSLATIONS[inf] || "to [verb]";
  const isReflexive = REFLEXIVE_VERBS.has(inf);
  return {
    inf,
    praet,
    part2,
    aux,
    url: conjUrl(inf),
    tags: "weak",
    english,
    isReflexive,
  };
}

async function buildRow(inf: string): Promise<Row> {
  // 1) Overrides for irregular/mixed/common tricky verbs
  const ov = OVERRIDES[inf];
  if (ov) {
    const english = ENGLISH_TRANSLATIONS[inf] || "to [verb]";
    const isReflexive = REFLEXIVE_VERBS.has(inf);
    return {
      inf,
      praet: ov.praet,
      part2: ov.part2,
      aux: ov.aux ?? (MOTION_SEIN.has(inf) ? "ist" : "hat"),
      url: conjUrl(inf),
      tags: "irregular",
      english,
      isReflexive,
    };
  }

  // 2) Try to scrape minimal forms from the verb page
  try {
    const basics = await scrapeConjugationBasics(inf);
    if (basics.praet && basics.part2) {
      const english =
        basics.english || ENGLISH_TRANSLATIONS[inf] || "to [verb]";
      const isReflexive = REFLEXIVE_VERBS.has(inf);
      return {
        inf,
        praet: basics.praet,
        part2: basics.part2,
        aux: basics.aux ?? (MOTION_SEIN.has(inf) ? "ist" : "hat"),
        url: basics.url ?? conjUrl(inf),
        tags: "scraped",
        english,
        isReflexive,
      };
    }
  } catch {
    // ignore and fall through to weak rules
  }

  // 3) Fall back to weak-verb rules
  return buildWeakRow(inf);
}

async function main() {
  console.log("Fetching top-500 verbs…");
  const verbs = await scrapeTop500();

  // Concurrency limiter to be polite
  const limit = pLimit(8);
  const rows = await Promise.all(
    verbs.map((inf) =>
      limit(async () => {
        try {
          const row = await buildRow(inf);
          return row;
        } catch (e) {
          console.warn(`Failed for ${inf}:`, (e as Error).message);
          return buildWeakRow(inf);
        } finally {
          // Gentle throttle
          await sleep(60);
        }
      })
    )
  );

  // De-dupe, sort by infinitive
  const byInf = new Map<string, Row>();
  for (const r of rows) byInf.set(r.inf, r);
  const out = [...byInf.values()].sort((a, b) => a.inf.localeCompare(b.inf));

  // Convert to Anki cards
  const ankiCards: AnkiCard[] = out.map((r) => {
    const front = r.inf;
    const reflexiveNote = r.isReflexive ? " (reflexive: sich)" : "";
    const back = `${r.english}${reflexiveNote}\n\nPräteritum: ${r.praet}\nPartizip II: ${r.part2}\nAuxiliary: ${r.aux}`;
    const tags = r.tags;

    return { front, back, tags };
  });

  // Write CSV for Anki
  const header = "Front,Back,Tags";
  const lines = ankiCards.map((card) => {
    // Escape CSV fields (handle commas, quotes, newlines)
    const escapeCsv = (str: string) => {
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };

    return [
      escapeCsv(card.front),
      escapeCsv(card.back),
      escapeCsv(card.tags),
    ].join(",");
  });

  const csv = [header, ...lines].join("\n");
  const outfile = path.resolve(process.cwd(), "german-500-verbs-anki.csv");
  await fs.writeFile(outfile, csv, "utf8");
  console.log(`Wrote ${outfile} (${ankiCards.length} cards)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
