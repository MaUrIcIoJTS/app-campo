/**
 * Glossário do domínio, em palavras de campo: aparece no "?" ao lado do rótulo que usa o termo
 * e inteiro na tela de Ajuda. Aqui ficam só os termos e como achá-los no texto (vai no pacote
 * principal); as definições ficam em `glossarioDefinicoes.ts`, carregadas quando abre.
 */
import { normalizar } from './texto.ts';

export interface Termo {
  termo: string;
  /** Testado no texto normalizado (maiúsculas, sem acento). */
  padrao: RegExp;
}

export const GLOSSARIO: readonly Termo[] = [
  { termo: 'PCM', padrao: /\bPCM\b/ },
  { termo: 'TAG', padrao: /\bTAG\b/ },
  { termo: 'Δ (delta)', padrao: /Δ|\bDELTA\b/ },
  { termo: 'Confere / Diverge', padrao: /\b(CONFERE|DIVERGE)\b/ },
  { termo: 'LD / LE', padrao: /\b(LD|LE)\b/ },
  { termo: 'Centro a centro', padrao: /CENTRO A CENTRO/ },
  { termo: 'Tapete', padrao: /\bTAPETE\b/ },
  { termo: 'Lonas', padrao: /\bLONAS?\b/ },
  { termo: 'Coberturas', padrao: /\bCOBERTURAS?\b/ },
  { termo: 'Tambor de tração / de retorno', padrao: /\bTAMBOR/ },
  { termo: 'Rolete de carga / de retorno', padrao: /\bROLETE/ },
  { termo: 'Fresado', padrao: /\bFRESAD/ },
  { termo: 'Mancal', padrao: /\bMANCA(L|IS)\b/ },
  { termo: 'Bucha H / HE', padrao: /\bBUCHA\b/ },
  { termo: 'Gornes', padrao: /\bGORNES?\b|\bCANAIS\b/ },
  { termo: 'Correia em V', padrao: /CORREIA EM V|\bPERFIL\b/ },
  { termo: 'Redução', padrao: /\bREDU(CAO|TOR)/ },
  { termo: 'Eixo vazado / maciço', padrao: /\bEIXO (VAZADO|MACICO)|\bVAZADO\b/ },
  { termo: 'Chaveta', padrao: /\bCHAVETA\b/ },
  { termo: 'Perímetro', padrao: /\bPERIMETRO\b/ },
  { termo: 'Croqui', padrao: /\bCROQUI\b|MEDIDAS EXTERNAS/ },
];

/** Termos do glossário que aparecem no texto (rótulo de campo, nome de item). */
export function termosDoTexto(...textos: readonly string[]): Termo[] {
  const t = textos.map((x) => normalizar(x)).join(' ');
  // Δ some na normalização? Testa também o texto original.
  const original = textos.join(' ');
  return GLOSSARIO.filter((g) => g.padrao.test(t) || g.padrao.test(original));
}
