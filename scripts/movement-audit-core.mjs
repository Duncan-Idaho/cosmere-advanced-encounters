// Fonctions pures de l'audit des déplacements (voir scripts/audit-movement.mjs). Aucun accès au disque.
// Les empreintes sont celles du module en jeu (src/module/movement/engine.ts) ; un essai le vérifie.
import { createHash } from 'node:crypto';

const PREFIXE = 'cosmere-advanced-encounters/movement:';
const ACTIVABLE = new Set(['act', 'fre', 'rea', 'spe']);

const sha256 = (texte) => createHash('sha256').update(texte).digest('hex');
export const keyFor = (id) => sha256(PREFIXE + id);
const plainText = (html) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
export const fingerprint = (html) => sha256(plainText(html).toLowerCase());
const court = (html) => fingerprint(html).slice(0, 12);

/** Texte lisible : liens enrichis réduits à leur libellé. */
export const readableText = (html) =>
    plainText((html ?? '').replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, '$1').replace(/&nbsp;/g, ' '));

// Regexp volontairement larges : mieux vaut relire une action de trop qu'en laisser passer une. Seule exception,
// « charge » : le plus souvent une ressource, il ne compte que suivi d'une direction.
export const CANDIDATE_PATTERNS = {
    mouvement:
        /\b(move[sd]?|moving|movement|fly|flies|flying|flight|leap|jump|dash|climb|swim|teleport|push|pull|knock|slide|speed|step|glide|fall|lunge|retreat|advance|travel|lift|drag|throw|launch|burrow|appear|sprint|reposition|dive)\w*|\bcharges? (up to|at|toward|into)\b|\brush(es|ing)? (to|at|toward|into)\b/i,
    distance: /\b(\d+|five|ten|fifteen|twenty|thirty)[ -]?(feet|foot|ft)\b|movement rate/i,
};

export function isCandidate(html) {
    const texte = readableText(html);
    return Object.values(CANDIDATE_PATTERNS).some((re) => re.test(texte));
}

/**
 * Actions activables d'après les documents bruts des compendiums : `{ pack, owner?, value }`, `value` étant un objet
 * (Item). Parcourt les objets imbriqués (`system.__embedded.items`). Seuls les objets `action` sont activables : les
 * champs `activation` restés sur des talents ou des objets sont abandonnés par le système au chargement. Une arme donne
 * en plus le coup que le système fabrique en jeu (`strike-<id>`, même description).
 */
export function extractActions(documents) {
    const actions = [];
    const visiter = (item, pack, owner) => {
        const system = item.system ?? {};
        const lue = { name: item.name, type: item.type, pack, owner, description: system.description?.value ?? '' };
        if (system.id) {
            if (item.type === 'action' && ACTIVABLE.has(system.activation?.cost?.type)) actions.push({ id: system.id, ...lue });
            if (item.type === 'weapon') actions.push({ id: `strike-${system.id}`, ...lue });
        }
        for (const enfant of system.__embedded?.items ?? []) {
            visiter(enfant, pack, owner ? `${owner} / ${item.name}` : item.name);
        }
    };
    for (const { pack, owner = null, value } of documents) visiter(value, pack, owner);
    return actions;
}

const variantes = (entries) => (Array.isArray(entries) ? entries : [entries]);
const connue = (textes, empreinte) => (textes ?? []).some((t) => t !== '' && empreinte.startsWith(t));

/**
 * Compare les actions lues avec la liste intégrée (`builtin`) et les actions relues sans déplacement (`reviewed` :
 * `{ clé: [empreintes] }`). Une action est examinée si son texte est candidat ou si son identifiant est déjà connu.
 */
export function audit(actions, builtin, reviewed) {
    const stats = { actions: actions.length, candidates: 0, listed: 0, reviewed: 0 };
    const groupes = new Map();
    const parCle = new Map();
    for (const action of actions) {
        const key = keyFor(action.id);
        if (!parCle.has(key)) parCle.set(key, []);
        parCle.get(key).push(action);
        const candidate = isCandidate(action.description);
        if (!candidate && !(key in builtin) && !(key in reviewed)) continue;
        const text = court(action.description);
        const groupe = groupes.get(`${key} ${text}`);
        if (groupe) groupe.actions.push(action);
        else groupes.set(`${key} ${text}`, { key, id: action.id, text, candidate, actions: [action] });
    }

    const findings = [];
    for (const { key, id, text, candidate, actions: copies } of groupes.values()) {
        if (candidate) stats.candidates++;
        const complete = fingerprint(copies[0].description);
        if (key in builtin && variantes(builtin[key]).some((v) => connue(v.texts, complete))) stats.listed++;
        else if (connue(reviewed[key], complete)) stats.reviewed++;
        else findings.push({ status: key in builtin || key in reviewed ? 'modified' : 'new', key, id, text, actions: copies });
    }

    for (const [source, entrees] of [['liste', builtin], ['relues', reviewed]]) {
        for (const key of Object.keys(entrees)) {
            if (!parCle.has(key)) findings.push({ status: 'disappeared', key, source, actions: [] });
        }
    }

    for (const [key, entries] of Object.entries(builtin)) {
        const copies = parCle.get(key);
        if (!copies) continue;
        for (const { distance } of variantes(entries)) {
            if (!distance?.regex || copies.some((a) => plainText(a.description).match(distance.regex))) continue;
            findings.push({ status: 'regex', key, id: copies[0].id, text: court(copies[0].description), actions: copies });
        }
    }
    return { findings, stats };
}

// L'auteur se déplace, vole ou saute « jusqu'à » une distance.
const AUTEUR =
    /(?:^|[.:,] (?:then )?|\bthen |\bcan (?:also |immediately )?|\byou )(move|fly|leap|jump)s?(?: a distance| a horizontal distance)? (?:up to )?(?:(half |a quarter of )?(?:your |their |his )?(?:movement|gravitation) rate|(\d+) (?:feet|ft))/i;

// Sujet qui n'est pas l'auteur, juste avant le verbe.
const AUTRE = /\b(ally|allies|target|enemy|companion|creature)\b[^.]{0,20}$/i;

/** Verdict proposé d'après le texte : une aide à la relecture, jamais une décision. */
export function proposeVerdict(html) {
    const texte = readableText(html);
    const trouve = texte.match(AUTEUR);
    if (!trouve || AUTRE.test(texte.slice(0, trouve.index))) return 'sans déplacement';
    const [, verbe, fraction, pieds] = trouve;
    const parties = [
        pieds ? `distance { feet: ${pieds} }` : `distance { rate: ${/half/i.test(fraction) ? 0.5 : fraction ? 0.25 : 1} }`,
    ];
    if (verbe.toLowerCase() === 'fly') parties.push("mode 'fly'");
    if (/\b(if|while)\b|spend \d+|on a (success|failure)/i.test(texte)) parties.push('ask');
    return parties.join(', ');
}

const TITRES = {
    new: 'Nouvelles',
    modified: 'Texte modifié',
    disappeared: 'Disparues',
    regex: 'Regexp qui ne trouve plus rien',
};

const phrases = (html) => {
    const texte = readableText(html);
    const concernees = texte.split(/(?<=[.!?])\s+/).filter((p) => Object.values(CANDIDATE_PATTERNS).some((re) => re.test(p)));
    return concernees.length ? concernees.join(' ') : texte;
};

const compte = (findings) =>
    Object.keys(TITRES)
        .map((status) => `${TITRES[status]} : ${findings.filter((f) => f.status === status).length}`)
        .join(', ');

const chiffres = ({ stats, findings }) =>
    `${stats.actions} actions activables lues, ${stats.candidates} candidates distinctes ; couvertes : ${stats.listed} par la liste, ` +
    `${stats.reviewed} relues sans déplacement.\nÀ relire : ${findings.length} (${compte(findings)}).`;

/** Résumé sans nom ni texte : chiffres et empreintes seulement. */
export function renderSummary(resultat) {
    const lignes = resultat.findings.map((f) => `  ${f.status} ${f.key}${f.text ? ` ${f.text}` : ''}`);
    return [chiffres(resultat), ...lignes].join('\n');
}

/** Rapport détaillé, avec noms et phrases : contenu sous licence, à garder hors dépôt. */
export function renderReport(resultat, paquets) {
    const sortie = [
        '# Audit des déplacements (contenu sous licence : ne pas publier)',
        '',
        `Paquets lus : ${paquets.map((p) => `${p.id} ${p.version}`).join(', ')}.`,
        '',
        chiffres(resultat),
    ];
    for (const [status, titre] of Object.entries(TITRES)) {
        const liste = resultat.findings.filter((f) => f.status === status);
        if (!liste.length) continue;
        sortie.push('', `## ${titre}`);
        for (const f of liste) {
            if (status === 'disappeared') {
                sortie.push('', `- \`${f.key}\` (${f.source})`);
                continue;
            }
            const [premiere] = f.actions;
            sortie.push(
                '',
                `### ${premiere.name} (\`${f.id}\`, ${premiere.type})`,
                '',
                `- Verdict proposé (à vérifier) : ${proposeVerdict(premiere.description)}`,
                `- Clé \`${f.key}\`, texte \`${f.text}\``,
                `- Copies : ${f.actions.map((a) => `${a.pack}${a.owner ? ` [${a.owner}]` : ''}`).join(' ; ')}`,
                '',
                `> ${phrases(premiere.description)}`,
            );
        }
    }
    return sortie.join('\n') + '\n';
}
