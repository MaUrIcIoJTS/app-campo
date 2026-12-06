import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { fecharBanco } from '../../src/db/banco.ts';
import { fotosDosAlvos, salvarFoto, salvarMarcas } from '../../src/db/repositorio.ts';
import { geometria } from '../../src/dominio/geometriaDaMarca.ts';
import {
  legendaDasMarcas,
  marcasValidas,
  proximaLetra,
  type Marca,
} from '../../src/dominio/marcas.ts';

const m = (letra: string, texto?: string): Marca => ({
  letra,
  x1: 0.1,
  y1: 0.5,
  x2: 0.9,
  y2: 0.5,
  ...(texto && { texto }),
});

beforeEach(async () => {
  await fecharBanco();
  globalThis.indexedDB = new IDBFactory();
});

describe('cotas na foto', () => {
  it('próxima letra: a primeira livre, depois de Z vem A2', () => {
    expect(proximaLetra([])).toBe('A');
    expect(proximaLetra([m('A'), m('C')])).toBe('B');
    const todas = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => m(l));
    expect(proximaLetra(todas)).toBe('A2');
  });

  it('legenda e rótulo com a medida', () => {
    expect(legendaDasMarcas([m('A', '1510'), m('B')])).toBe('A = 1510; B');
    expect(geometria(m('A', ' 1510 '), 1600, 1200).rotulo).toBe('A = 1510');
  });

  it('geometria em pixels, etiqueta ao lado da linha e dentro da foto', () => {
    const g = geometria(m('A'), 1600, 1200);
    expect(g.a).toEqual({ x: 160, y: 600 });
    expect(g.b).toEqual({ x: 1440, y: 600 });
    expect(g.etiqueta.x).toBe(800);
    expect(g.etiqueta.y).toBeGreaterThan(600); // linha horizontal: etiqueta abaixo
    // Cota colada na borda: a etiqueta inteira ("B = 980") fica dentro da foto.
    const canto = geometria({ letra: 'B', x1: 0, y1: 0, x2: 0, y2: 1, texto: '980' }, 1600, 1200);
    expect(canto.etiqueta.x - (canto.rotulo.length * canto.fonte * 0.62) / 2).toBeGreaterThan(0);
  });

  it('validação para o backup', () => {
    expect(marcasValidas([m('A', '1')])).toBe(true);
    expect(marcasValidas([{ ...m('A'), x1: 1.5 }])).toBe(false);
    expect(marcasValidas([{ ...m('A'), texto: 3 }])).toBe(false);
    expect(marcasValidas('A')).toBe(false);
  });

  it('gravar cotas não mexe no JPEG; lista vazia tira o campo', async () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 3])], { type: 'image/jpeg' });
    await salvarFoto({ id: 'f1', alvoId: 'i1', blob, criadaEm: '', largura: 10, altura: 10 });
    const nova = await salvarMarcas('f1', [m('A', '300')]);
    expect(nova?.marcas).toEqual([m('A', '300')]);
    const [lida] = await fotosDosAlvos(['i1']);
    expect(lida?.marcas).toEqual([m('A', '300')]);
    expect(new Uint8Array(await lida!.blob.arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8, 1, 2, 3]),
    );
    await salvarMarcas('f1', []);
    expect((await fotosDosAlvos(['i1']))[0]).not.toHaveProperty('marcas');
    expect(await salvarMarcas('nao-existe', [m('A')])).toBeNull();
  });
});

describe('cores e tamanho das cotas', () => {
  it('uma cor por letra, que não muda quando outra cota é apagada', async () => {
    const { corDaMarca, CORES_DAS_MARCAS } = await import('../../src/dominio/marcas.ts');
    expect(corDaMarca('A')).toBe(CORES_DAS_MARCAS[0]);
    expect(corDaMarca('B')).not.toBe(corDaMarca('A'));
    expect(new Set('ABCDEFGH'.split('').map(corDaMarca)).size).toBe(8);
    expect(geometria(m('C'), 1600, 1200).cor).toBe(corDaMarca('C'));
    expect(corDaMarca('A2')).not.toBe(corDaMarca('A'));
  });

  it('texto P < M < G, e M (sem o campo) menor que antes', () => {
    const f = (tamanho?: 'p' | 'm' | 'g') =>
      geometria({ ...m('A'), ...(tamanho && { tamanho }) }, 1600, 1200).fonte;
    expect(f('p')).toBeLessThan(f());
    expect(f()).toBe(f('m'));
    expect(f('g')).toBeGreaterThan(f());
    expect(f()).toBeLessThan(1600 / 16);
    expect(geometria(m('A'), 200, 150).fonte).toBeGreaterThanOrEqual(12);
  });

  it('tamanho desconhecido (outra versão) não recusa a foto: vale M', async () => {
    const { tamanhoDaMarca } = await import('../../src/dominio/marcas.ts');
    const estranho = { ...m('A'), tamanho: 'xg' } as unknown as Marca;
    expect(marcasValidas([{ ...m('A'), tamanho: 'g' }])).toBe(true);
    expect(marcasValidas([estranho])).toBe(true);
    expect(tamanhoDaMarca(estranho)).toBe('m');
    expect(geometria(estranho, 1600, 1200).fonte).toBe(geometria(m('A'), 1600, 1200).fonte);
  });
});
