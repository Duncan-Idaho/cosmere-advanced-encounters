// Types de movement-audit-core.mjs, pour les essais unitaires.
import type { MovementEntries } from '../src/module/movement/engine';

export interface AuditAction {
    id: string;
    name: string;
    type: string;
    pack: string;
    owner: string | null;
    description: string;
}
export interface Finding {
    status: 'new' | 'modified' | 'disappeared' | 'regex';
    key: string;
    id?: string;
    text?: string;
    source?: 'liste' | 'relues';
    actions: AuditAction[];
}
export interface AuditResult {
    findings: Finding[];
    stats: { actions: number; candidates: number; listed: number; reviewed: number };
}

export const CANDIDATE_PATTERNS: Record<string, RegExp>;
export function keyFor(id: string): string;
export function fingerprint(html: string | undefined | null): string;
export function readableText(html: string | undefined | null): string;
export function isCandidate(html: string | undefined | null): boolean;
export function extractActions(documents: { pack: string; owner?: string | null; value: unknown }[]): AuditAction[];
export function audit(
    actions: AuditAction[],
    builtin: Record<string, MovementEntries>,
    reviewed: Record<string, string[]>,
): AuditResult;
export function proposeVerdict(html: string | undefined | null): string;
export function renderSummary(result: AuditResult): string;
export function renderReport(result: AuditResult, packages: { id: string; version: string }[]): string;
