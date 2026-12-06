/**
 * Estado de cada equipamento na lista (pendente, diverge, sem foto, feito) e o filtro por
 * estado. Puro: recebe os mapas do banco, não lê nada.
 */
import type { Medicao } from '../db/esquema.ts';
import { avisosDoItem } from './medicao.ts';
import { progressoItem, somarProgresso, type Progresso } from './progresso.ts';
import type { ItemPcm } from './tipos.ts';

export interface ResumoEquipamento {
  progresso: Progresso;
  fotos: number;
  /** Avisos de conferência (ex.: tapete com LD ≠ LE). */
  avisos: number;
}

export function resumoDoEquipamento(
  equipamentoId: string,
  itens: readonly ItemPcm[],
  medicoes: ReadonlyMap<string, Medicao>,
  fotosPorAlvo: ReadonlyMap<string, number>,
): ResumoEquipamento {
  return {
    progresso: somarProgresso(itens.map((i) => progressoItem(i, medicoes.get(i.id)))),
    fotos:
      (fotosPorAlvo.get(equipamentoId) ?? 0) +
      itens.reduce((s, i) => s + (fotosPorAlvo.get(i.id) ?? 0), 0),
    avisos: itens.reduce((s, i) => s + avisosDoItem(i, medicoes.get(i.id)).length, 0),
  };
}

/** '' = todos. */
export type FiltroEstado = '' | 'pendentes' | 'divergem' | 'semFoto' | 'feitos';

export const FILTROS_ESTADO: readonly { id: FiltroEstado; rotulo: string }[] = [
  { id: '', rotulo: 'Todos' },
  { id: 'pendentes', rotulo: 'Pendentes' },
  { id: 'divergem', rotulo: 'Divergem' },
  { id: 'semFoto', rotulo: 'Sem foto' },
  { id: 'feitos', rotulo: 'Feitos' },
];

/** Falta medir algum campo (equipamento sem item nenhum não conta como pendente). */
const pendente = (r: ResumoEquipamento) => r.progresso.preenchidos < r.progresso.total;

export function passaNoFiltro(r: ResumoEquipamento | undefined, filtro: FiltroEstado): boolean {
  if (!filtro) return true;
  if (!r) return false;
  switch (filtro) {
    case 'pendentes':
      return pendente(r);
    case 'divergem':
      return r.progresso.divergencias > 0;
    case 'semFoto':
      return r.fotos === 0;
    case 'feitos':
      return r.progresso.total > 0 && !pendente(r);
  }
}

/** Quantos equipamentos de `ids` entram em cada filtro (contagem nos botões). */
export function contarPorFiltro(
  ids: readonly string[],
  resumos: ReadonlyMap<string, ResumoEquipamento>,
): Record<FiltroEstado, number> {
  const conta = { '': 0, pendentes: 0, divergem: 0, semFoto: 0, feitos: 0 };
  for (const id of ids) {
    const r = resumos.get(id);
    for (const { id: f } of FILTROS_ESTADO) if (passaNoFiltro(r, f)) conta[f]++;
  }
  return conta;
}

/** Texto do "nada encontrado" com o filtro de estado ligado. */
export function semResultado(filtro: FiltroEstado): string {
  switch (filtro) {
    case 'pendentes':
      return 'Nenhum equipamento pendente aqui. Tudo medido.';
    case 'divergem':
      return 'Nenhum equipamento com divergência aqui.';
    case 'semFoto':
      return 'Todos os equipamentos daqui têm foto.';
    case 'feitos':
      return 'Nenhum equipamento completo aqui ainda.';
    default:
      return '';
  }
}
