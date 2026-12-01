/**
 * Listino Marketing (Strategico) — dal file "listino prezzi strategico.xlsx" (01/12/2026).
 *
 * Prezzo in preventivo = PREZZO DI RIFERIMENTO × INCIDENZA, dove
 *   incidenza = coefficiente fascia cliente × coefficiente dimensione struttura
 * (es. Fascia 1 + struttura Grande = 1,2 × 1,2 = 1,44). La scontistica è lo sconto % del preventivo.
 * La fascia arriva dalla rubrica (`ClientRecord.tier`); la dimensione si sceglie nel preventivo.
 */
import type { PriceItem } from './types';

export type MktFascia = 1 | 2 | 3;
export type MktDimensione = 'grande' | 'media' | 'piccola';

export const MKT_FASCIA: { id: MktFascia; label: string; k: number }[] = [
  { id: 1, label: 'Fascia 1 · cliente prestigioso', k: 1.2 },
  { id: 2, label: 'Fascia 2 · cliente medio', k: 1 },
  { id: 3, label: 'Fascia 3 · cliente base', k: 0.8 },
];
export const MKT_DIMENSIONE: { id: MktDimensione; label: string; k: number }[] = [
  { id: 'grande', label: 'Struttura grande', k: 1.2 },
  { id: 'media', label: 'Struttura media', k: 1 },
  { id: 'piccola', label: 'Struttura piccola', k: 0.8 },
];

export const mktIncidenza = (fascia?: MktFascia | null, dim?: MktDimensione | null) =>
  (MKT_FASCIA.find((f) => f.id === (fascia || 2))?.k ?? 1) * (MKT_DIMENSIONE.find((d) => d.id === (dim || 'media'))?.k ?? 1);

/** Prezzo arrotondato all'euro. */
export const mktPrice = (base: number, fascia?: MktFascia | null, dim?: MktDimensione | null) =>
  Math.round(base * mktIncidenza(fascia, dim));

/** Voci del file (foglio "Foglio1", prezzo di riferimento + ore stimate). */
const BASE: [string, number, number][] = [
  ['Contenuti - Fotografia professionale in situ (+post produzione)', 500, 6],
  ['Contenuti - Video professionale (+ montaggio)', 400, 4],
  ['Contenuti - Fotografia con drone (+post produzione)', 350, 2],
  ['Contenuti - Video con drone (+ montaggio)', 400, 4],
  ['Reel creazione', 180, 2],
  ['Grafica - Menu cartaceo', 150, 2],
  ['Grafica - Menu digitale', 220, 3],
  ['Grafica - Brochure semplice', 160, 2],
  ['Grafica - Brochure complessa', 500, 8],
  ['Grafica base', 100, 1],
  ['Grafica - Naming', 400, 4],
  ['Grafica - Logo', 500, 8],
  ['Grafica - Pay Off', 200, 2],
  ['Grafica - Insegna', 250, 2],
  ['Pratica - Insegna', 500, 8],
  ['Gadget', 150, 2],
  ['Contenuti - Fotografia base', 100, 2],
  ['Contenuti - Video base', 140, 2.5],
  ['Social - Creazione pagine social (FB IG - TT)', 150, 1],
  ['Social - Calendario editoriale', 250, 3],
  ['Social - Post statico pubblicazione (caption)', 50, 1],
  ['Social - Post sponsorizzato', 150, 0.5],
  ['Social - Storie', 50, 0.5],
  ['Social - Carosello semplice (caption + pubblicazione)', 120, 0.5],
  ['Social - Carosello complesso (caption + pubblicazione)', 220, 1],
  ['Google business - Creazione pagina', 120, 2],
  ['Google business - Gestione pagina', 100, 0],
  ['Google - Richiesta recensioni', 100, 0.5],
  ['Google - Sondaggi', 100, 2],
  ['Analisi competitor', 300, 2],
  // Nel file senza prezzo: caricate a 0 €, il prezzo si mette dal Listino.
  ['Preventivi marketing', 0, 0],
  ['Listino prezzi', 0, 6],
  ['Chiamate clienti per acquisizione', 0, 0.5],
];

/** Listino base pronto da caricare (area 'marketing', società Strategico). */
export const mktDefaultPriceList = (): PriceItem[] =>
  BASE.map(([label, price], i) => ({
    id: `pi-mkt-${Date.now().toString(36)}-${i}`,
    label,
    macro: 'consulenza',
    unit: 'cad',
    unitPrice: price,
    division: 'strategico',
    area: 'marketing',
    valuePct: null,
    createdAt: Date.now(),
  }));
