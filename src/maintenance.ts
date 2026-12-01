/**
 * Modalità manutenzione.
 * - MAINTENANCE = true: l'app è chiusa al pubblico.
 * - TEAM_OPEN = true ("solo team"): entrano anche admin, manager e staff approvati e gli
 *   account di PROVA (email con "+prova") per i test pratici. Con TEAM_OPEN = false entra solo MAINTENANCE_BYPASS;
 *   i clienti veri vedono la schermata "in aggiornamento".
 * Per riaprire a tutti: MAINTENANCE = false + push.
 */
export const MAINTENANCE = true;
export const TEAM_OPEN = false;
export const MAINTENANCE_BYPASS = ['giorgio.pascali990@gmail.com', 'marketing@oniricodesign.com'];  // + Rosa (solo Marketing, permessi in Team e permessi)

export const isTestEmail = (email?: string | null) => /\+prova[^@]*@/i.test(email || '');

/** Prima di sapere il ruolo: passa chi è nella lista e, solo in "solo team", gli account di prova. */
export const maintenanceAllowsEmail = (email?: string | null) =>
  !MAINTENANCE || MAINTENANCE_BYPASS.includes((email || '').toLowerCase()) || (TEAM_OPEN && isTestEmail(email));

/** Con il profilo caricato: in "solo team" passa anche il team approvato. */
export const isMaintenanceBlocked = (email?: string | null, profile?: { role?: string | null; status?: string | null } | null) => {
  if (maintenanceAllowsEmail(email)) return false;
  if (TEAM_OPEN && profile && profile.status === 'approved' && ['admin', 'manager', 'staff'].includes(profile.role || '')) return false;
  return true;
};
