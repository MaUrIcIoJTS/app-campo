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

describe('desenhos na foto (seta, círculo, traço livre)', () => {
  const seta: Marca = {
    letra: '#1',
    tipo: 'seta',
    x1: 0.5,
    y1: 0.5,
    x2: 0.2,
    y2: 0.2,
    texto: 'trinca',
  };
  const circulo: Marca = { letra: '#2', tipo: 'circulo', x1: 0.8, y1: 0.2, x2: 0.85, y2: 0.2 };
  const livre: Marca = {
    letra: '#3',
    tipo: 'livre',
    x1: 0.1,
    y1: 0.1,
    x2: 0.3,
    y2: 0.3,
    pontos: [0.1, 0.1, 0.2, 0.2, 0.3, 0.3],
  };

  it('nomes, numeração e resumo; não mexem nas letras das cotas', async () => {
    const { proximoDesenho, nomeDaMarca, resumoDasMarcas, corDaMarca } =
      await import('../../src/dominio/marcas.ts');
    expect(proximoDesenho([])).toBe('#1');
    expect(proximoDesenho([m('A'), seta, livre])).toBe('#4');
    expect(proximaLetra([m('A'), seta])).toBe('B');
    expect([seta, circulo, livre].map(nomeDaMarca)).toEqual(['Seta 1', 'Círculo 2', 'Traço 3']);
    expect(resumoDasMarcas([m('A'), seta, circulo])).toBe('1 cota · 2 desenhos');
    expect(resumoDasMarcas([livre])).toBe('1 desenho');
    expect(legendaDasMarcas([m('A', '10'), seta])).toBe('A = 10; Seta 1: trinca');
    expect(corDaMarca('#1')).not.toBe(corDaMarca('A'));
    expect(corDaMarca('#1')).not.toBe(corDaMarca('#2'));
  });

  it('detalhe: canto mais longe, dentro da foto, valor estranho vira "sem detalhe"', async () => {
    const { cantoMaisLonge, detalheDe } = await import('../../src/dominio/marcas.ts');
    const { posicaoDoDetalhe } = await import('../../src/dominio/geometriaDaMarca.ts');
    expect(cantoMaisLonge(0.8, 0.2)).toBe('inf-esq');
    expect(cantoMaisLonge(0.1, 0.9)).toBe('sup-dir');
    expect(posicaoDoDetalhe(circulo, 1600, 1200)).toBeNull();
    const com = { ...circulo, detalhe: { zoom: 3 as const, canto: 'inf-esq' as const } };
    const pos = posicaoDoDetalhe(com, 1600, 1200)!;
    expect(pos.destino.r / pos.origem.r).toBeCloseTo(3);
    expect(pos.destino.c.x - pos.destino.r).toBeGreaterThan(0);
    expect(pos.destino.c.y + pos.destino.r).toBeLessThan(1200);
    // Círculo enorme: o detalhe não passa de 22% do menor lado.
    const grande = { ...com, x2: 0.8, y2: 0.9 };
    expect(posicaoDoDetalhe(grande, 1600, 1200)!.destino.r).toBeLessThanOrEqual(1200 * 0.22);
    expect(
      detalheDe({ ...circulo, detalhe: { zoom: 5, canto: 'x' } } as unknown as Marca),
    ).toBeNull();
    expect(
      detalheDe({ ...circulo, detalhe: { zoom: 2, canto: 'x' } } as unknown as Marca)?.canto,
    ).toBe('inf-esq');
  });

  it('primitivas: formas, depois detalhes, textos por último; tipo desconhecido não desenha', async () => {
    const { primitivas } = await import('../../src/dominio/geometriaDaMarca.ts');
    const com = { ...circulo, detalhe: { zoom: 2 as const, canto: 'inf-esq' as const } };
    const estranho = { ...m('#9'), tipo: 'nuvem' } as unknown as Marca;
    const lista = primitivas([m('A', '5'), seta, com, livre, estranho], 1600, 1200);
    const tipos = lista.map((p) => p.k);
    expect(tipos).toContain('triangulo');
    expect(tipos).toContain('aro');
    expect(tipos).toContain('polilinha');
    expect(tipos.indexOf('detalhe')).toBeGreaterThan(tipos.lastIndexOf('polilinha'));
    expect(tipos.slice(-2)).toEqual(['texto', 'texto']);
    expect(lista.filter((p) => p.k === 'texto').map((p) => p.k === 'texto' && p.texto)).toEqual([
      'A = 5',
      'trinca',
    ]);
  });

  it('traço livre: simplifica pontos próximos, guarda o último, no máx. 400 pontos', async () => {
    const { simplificarTraco } = await import('../../src/dominio/marcas.ts');
    expect(simplificarTraco([0.1, 0.1, 0.1001, 0.1001, 0.2, 0.2, 0.2001, 0.2002])).toEqual([
      0.1, 0.1, 0.2, 0.2, 0.2001, 0.2002,
    ]);
    const muitos: number[] = [];
    for (let i = 0; i < 2000; i++) muitos.push(i / 2000, (i % 7) / 7);
    const r = simplificarTraco(muitos);
    expect(r.length / 2).toBeLessThanOrEqual(401);
    expect(r.slice(-2)).toEqual(muitos.slice(-2));
  });

  it('comprimento do traço (roçada de luva < 3% não vira desenho)', async () => {
    const { comprimentoDoTraco } = await import('../../src/dominio/marcas.ts');
    expect(comprimentoDoTraco([0, 0, 0.5, 0], 1600, 1200)).toBeCloseTo(0.5);
    expect(comprimentoDoTraco([0.9, 0.9, 0.905, 0.9], 1600, 1200)).toBeLessThan(0.03);
  });

  it('P/M/G muda a espessura dos desenhos', async () => {
    const { primitivas } = await import('../../src/dominio/geometriaDaMarca.ts');
    const larg = (tamanho: 'p' | 'm' | 'g') => {
      const p = primitivas([{ ...livre, tamanho }], 1600, 1200)[0]!;
      return p.k === 'polilinha' ? p.largura : 0;
    };
    expect(larg('p')).toBeLessThan(larg('m'));
    expect(larg('g')).toBeGreaterThan(larg('m'));
  });

  it('backup: aceita desenhos, recusa pontos fora da foto', () => {
    expect(marcasValidas([seta, circulo, livre])).toBe(true);
    expect(marcasValidas([{ ...livre, pontos: [0.1, 1.5] }])).toBe(false);
    expect(marcasValidas([{ ...livre, pontos: [0.1] }])).toBe(false);
  });
});
