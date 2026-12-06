/**
 * Item criado em campo: o que o PCM não lista (uma viga, um bocal, uma interferência). Fica no
 * equipamento com `origem: 'manual'`, sem linha na planilha; na exportação vai para a aba
 * "Fora do PCM". O tipo sai do nome, pelas mesmas regras do PCM ("MOTOR DO EXAUSTOR" ganha os
 * campos de motor; o resto, o genérico).
 */
import type { ItemDb, Medicao } from '../db/esquema.ts';
import { detectarTipo } from './templates/detectar.ts';
import { limpar } from './texto.ts';

export const PREFIXO_MANUAL = 'manual-';

export const ehManual = (item: { origem: string }) => item.origem === 'manual';

/** Nome como no PCM: maiúsculas, espaços simples. */
export const nomeDoItemManual = (nome: string) => limpar(nome).toLocaleUpperCase('pt-BR');

export function novoItemManual(
  equipamentoId: string,
  nome: string,
  especificacao: string,
  ordem: number,
  sufixo: string,
): ItemDb {
  const n = nomeDoItemManual(nome);
  if (!n) throw new Error('Item sem nome.');
  const espec = limpar(especificacao);
  return {
    id: `${equipamentoId}:${PREFIXO_MANUAL}${sufixo}`,
    origem: 'manual',
    linha: null,
    nome: n,
    especificacao: espec,
    quantidade: '',
    tipo: detectarTipo(n, espec),
    equipamentoId,
    ordem,
  };
}

/**
 * Sufixo único do id: um id repetido sobrescreveria outro item no `put`. UUID onde existe
 * (Chrome em contexto seguro, Node); senão hora + 12 caracteres de acaso.
 */
export function sufixoNovo(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const acaso = Array.from({ length: 12 }, () => Math.floor(Math.random() * 36).toString(36));
  return `${Date.now().toString(36)}${acaso.join('')}`;
}

/** Ordem logo depois do último item do equipamento (a ficha mostra na ordem). */
export const ordemDoNovo = (itens: readonly { ordem: number; orfao?: boolean }[]) =>
  itens.filter((i) => !i.orfao).reduce((m, i) => Math.max(m, i.ordem), 0) + 0.001;

/** Sem nada digitado, marcado nem observado (o registro pode existir de um campo apagado). */
export function medicaoVazia(m: Medicao | undefined): boolean {
  if (!m) return true;
  return (
    Object.values(m.valores).every((v) => !v.trim()) &&
    Object.keys(m.conferencia).length === 0 &&
    !m.observacao.trim()
  );
}
