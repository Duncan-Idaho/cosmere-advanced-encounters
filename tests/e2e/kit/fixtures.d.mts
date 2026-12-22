// Types du kit de banc (version : fichier VERSION) pour un module en TypeScript : fixtures.mjs sans retypage.
//   import { creerFixtures } from './kit/fixtures.mjs';
//   export const test = creerFixtures({ moduleEssai: 'mon-module-essais' });   // typé par ce fichier
import type { BrowserContext, Page, TestType } from '@playwright/test';

export interface SessionBanc {
  context: BrowserContext;
  page: Page;
  utilisateur: string;
  /** Erreurs de la console et de la page, avec leur source. */
  erreurs: string[];
}

export interface FixturesEssai {
  /** Marque propre à l'essai, à poser sur chaque document créé (voir `marquer`). */
  marque: string;
  reglages: { poser(cle: string, valeur: unknown): Promise<void> };
  remiseAZero: void;
}

export interface FixturesWorker {
  mj: SessionBanc;
  joueur: SessionBanc;
}

export interface OptionsFixtures {
  mj?: string;
  joueur?: string;
  canvas?: boolean;
  moduleEssai?: string | null;
  toutSupprimer?: string[];
}

export function creerFixtures(options?: OptionsFixtures): TestType<FixturesEssai, FixturesWorker>;
