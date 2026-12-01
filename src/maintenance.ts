/**
 * Modalità manutenzione.
 * Si comanda da Strategico → Sviluppo Software → Gestionale (`MaintenancePanel`), che scrive il nodo
 * `appConfig/maintenance` ({ enabled, teamOpen, allowUids }). Le costanti qui sotto valgono SOLO
 * finché quel nodo non esiste o non è leggibile (fallback prudente: sito chiuso).
 * - enabled: chi non è ammesso vede la schermata "in aggiornamento".
 * - teamOpen ("solo team"): entrano anche admin, manager e staff approvati e gli account di PROVA (+prova).
 * - allowUids: account del team ammessi uno per uno (es. uno staff che prova e manda feedback).
 * Il proprietario (OWNER_EMAILS) entra sempre.
 */
export const MAINTENANCE = true;
export const TEAM_OPEN = false;
export const OWNER_EMAILS = ['giorgio.pascali990@gmail.com'];
export const MAINTENANCE_BYPASS = ['giorgio.pascali990@gmail.com', 'marketing@oniricodesign.com'];

export interface MaintenanceConfig {
  enabled: boolean;
  teamOpen?: boolean;
  allowUids?: Record<string, boolean>;
  updatedAt?: number;
  byName?: string;
}

export interface EffectiveMaintenance {
  enabled: boolean;
  teamOpen: boolean;
  allowUids: Record<string, boolean>;
  /** Email ammesse dal codice: usate solo finché la config non è mai stata salvata. */
  legacyEmails: string[];
  updatedAt?: number;
  byName?: string;
}

export const effectiveMaintenance = (cfg: MaintenanceConfig | null | undefined): EffectiveMaintenance =>
  cfg
    ? { enabled: !!cfg.enabled, teamOpen: !!cfg.teamOpen, allowUids: cfg.allowUids || {}, legacyEmails: [], updatedAt: cfg.updatedAt, byName: cfg.byName }
    : { enabled: MAINTENANCE, teamOpen: TEAM_OPEN, allowUids: {}, legacyEmails: MAINTENANCE_BYPASS };

export const isTestEmail = (email?: string | null) => /\+prova[^@]*@/i.test(email || '');

/** Con il login fatto: decide se l'account resta fuori. */
export const isMaintenanceBlocked = (
  m: EffectiveMaintenance,
  email?: string | null,
  uid?: string | null,
  profile?: { role?: string | null; status?: string | null } | null,
) => {
  if (!m.enabled) return false;
  const e = (email || '').toLowerCase();
  if (OWNER_EMAILS.includes(e) || m.legacyEmails.includes(e)) return false;
  if (uid && m.allowUids[uid]) return false;
  if (m.teamOpen && isTestEmail(email)) return false;
  if (m.teamOpen && profile && profile.status === 'approved' && ['admin', 'manager', 'staff'].includes(profile.role || '')) return false;
  return true;
};
