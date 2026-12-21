// Kit de banc (version : fichier VERSION) : reporter Playwright, envoie l'avancement du banc au service (début avec
// le total, chaque essai fini, fin), lisible pendant que le banc tourne.
//
// Adresse et jeton viennent de l'environnement : FOUNDRY_BANCS_URL (ou FOUNDRY_BANCS_PORT, sur 127.0.0.1),
// FOUNDRY_BANCS_JETON, et FOUNDRY_BANCS_BAIL (posé par la mise en place du kit une fois le banc réservé). Ils sont
// lus à chaque envoi : la mise en place peut réserver après la création du reporter ; les événements attendent le
// bail. Il en manque un jusqu'à la fin : le reporter ne fait rien. Un service injoignable ou qui refuse ne fait jamais
// échouer le banc : l'erreur est avalée, et après trois échecs de suite le reporter cesse d'essayer.
//
// Playwright : reporter: [['list'], ['./<dossier du kit>/reporter.mjs']]

import { adresseService } from './client.mjs';

const DELAI_MS = 2000;
const ECHECS_MAX = 3;
const ATTENTE_MAX = 5000;
/** Clé globale où la mise en place du kit trouve la file du reporter, pour l'attendre avant de libérer le banc. */
export const CLE_FILE = Symbol.for('kit-de-banc.reporter');

export default class ReporterAvancement {
  #env;
  #fetch;
  #file = Promise.resolve();
  #attente = [];
  #echecs = 0;
  #total = 0;
  #faits = 0;
  #rate = false;
  #finEnvoyee = false;

  /** @param {object} [options] { env, fetch } : pour les essais. */
  constructor(options = {}) {
    this.#env = options.env ?? process.env;
    this.#fetch = options.fetch ?? globalThis.fetch;
    // Playwright appelle onEnd après le teardown global : la mise en place attend cette file avant de libérer.
    globalThis[CLE_FILE] = () => this.#file;
  }

  #cible() {
    const adresse = adresseService(this.#env);
    const bail = this.#env.FOUNDRY_BANCS_BAIL;
    return adresse.erreur || !bail ? null : { ...adresse, bail };
  }

  get actif() {
    return Boolean(this.#cible()) && this.#echecs < ECHECS_MAX;
  }

  printsToStdio() {
    return false;
  }

  onBegin(_config, suite) {
    this.#total = suite.allTests().length;
    this.#envoyer({ evenement: 'debut', total: this.#total });
  }

  onTestEnd(test, result) {
    // Un essai relancé (retries) n'est compté qu'à sa dernière tentative, ou dès qu'il réussit.
    const definitif = result.status === 'passed' || result.status === 'skipped' || result.retry >= test.retries;
    if (!definitif) return;
    this.#envoyer({
      evenement: 'essai', titre: test.titlePath().filter(Boolean).slice(-3).join(' › ') || test.title,
      statut: result.status, dureeMs: Math.round(result.duration),
    });
    // Un échec attendu (test.fail) n'en est pas un : outcome() le dit quand il existe.
    const inattendu = typeof test.outcome === 'function' ? test.outcome() === 'unexpected'
      : !['passed', 'skipped'].includes(result.status);
    if (inattendu) this.#rate = true;
    // Dernier essai : la fin part tout de suite, avant le teardown qui libère le banc.
    if (++this.#faits >= this.#total && this.#total > 0) this.#finir(this.#rate ? 'failed' : 'passed');
  }

  async onEnd(result) {
    this.#finir(result.status);
    await this.#file;
  }

  #finir(resultat) {
    if (this.#finEnvoyee) return;
    this.#finEnvoyee = true;
    this.#envoyer({ evenement: 'fin', resultat });
  }

  #envoyer(evenement) {
    if (this.#attente.length < ATTENTE_MAX) this.#attente.push(evenement);
    // Une file : l'ordre est gardé et l'essai n'attend jamais le service.
    this.#file = this.#file.then(async () => {
      const cible = this.#cible();
      if (!cible) return; // pas encore de bail : les événements attendent le suivant
      while (this.#attente.length && this.#echecs < ECHECS_MAX) {
        const suivant = this.#attente.shift();
        try {
          const r = await this.#fetch(`${cible.base}/bancs/${encodeURIComponent(cible.bail)}/avancement`, {
            method: 'POST',
            headers: { authorization: `Bearer ${cible.jeton}`, 'content-type': 'application/json' },
            body: JSON.stringify(suivant),
            signal: AbortSignal.timeout(DELAI_MS),
          });
          this.#echecs = r.ok ? 0 : this.#echecs + 1;
        } catch {
          this.#echecs++;
        }
      }
    });
  }
}
