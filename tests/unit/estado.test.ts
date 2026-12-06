import { describe, expect, it } from 'vitest';
import {
  contarPorFiltro,
  passaNoFiltro,
  resumoDoEquipamento,
  type ResumoEquipamento,
} from '../../src/dominio/estado.ts';
import type { Medicao } from '../../src/db/esquema.ts';
import type { ItemPcm } from '../../src/dominio/tipos.ts';

const item = (id: string): ItemPcm => ({
  id,
  origem: 'pcm',
  linha: 1,
  nome: 'MOTOR',
  especificacao: '',
  quantidade: '',
  tipo: 'generico',
});
const medicao = (itemId: string, valores: Record<string, string>, diverge = false): Medicao => ({
  itemId,
  valores,
  conferencia: diverge ? { anotado: 'diverge' } : {},
  observacao: '',
  atualizadaEm: '2026-12-05T10:00:00.000Z',
});
const r = (preenchidos: number, total: number, divergencias = 0, fotos = 0): ResumoEquipamento => ({
  progresso: { preenchidos, total, divergencias },
  fotos,
  avisos: 0,
});

describe('resumoDoEquipamento', () => {
  it('soma progresso, divergências e fotos do equipamento e dos itens', () => {
    const itens = [item('e:1'), item('e:2')];
    const medicoes = new Map([['e:1', medicao('e:1', { anotado: '10' }, true)]]);
    const fotos = new Map([
      ['e', 2],
      ['e:2', 1],
    ]);
    expect(resumoDoEquipamento('e', itens, medicoes, fotos)).toEqual({
      progresso: { preenchidos: 1, total: 2, divergencias: 1 },
      fotos: 3,
      avisos: 0,
    });
  });
});

describe('passaNoFiltro', () => {
  it('pendentes: falta algum campo', () => {
    expect(passaNoFiltro(r(1, 2), 'pendentes')).toBe(true);
    expect(passaNoFiltro(r(2, 2), 'pendentes')).toBe(false);
    expect(passaNoFiltro(r(0, 0), 'pendentes')).toBe(false);
  });
  it('feitos: tudo medido (equipamento sem item não é "feito")', () => {
    expect(passaNoFiltro(r(2, 2), 'feitos')).toBe(true);
    expect(passaNoFiltro(r(0, 0), 'feitos')).toBe(false);
  });
  it('divergem e sem foto', () => {
    expect(passaNoFiltro(r(2, 2, 1), 'divergem')).toBe(true);
    expect(passaNoFiltro(r(2, 2, 0), 'divergem')).toBe(false);
    expect(passaNoFiltro(r(2, 2, 0, 0), 'semFoto')).toBe(true);
    expect(passaNoFiltro(r(2, 2, 0, 3), 'semFoto')).toBe(false);
  });
  it('sem filtro passa tudo; sem resumo só passa sem filtro', () => {
    expect(passaNoFiltro(undefined, '')).toBe(true);
    expect(passaNoFiltro(undefined, 'pendentes')).toBe(false);
  });
});

describe('contarPorFiltro', () => {
  it('conta cada estado no recorte', () => {
    const resumos = new Map([
      ['a', r(1, 2)],
      ['b', r(2, 2, 1, 1)],
      ['c', r(2, 2)],
    ]);
    expect(contarPorFiltro(['a', 'b', 'c'], resumos)).toEqual({
      '': 3,
      pendentes: 1,
      divergem: 1,
      semFoto: 2,
      feitos: 2,
    });
  });
});
