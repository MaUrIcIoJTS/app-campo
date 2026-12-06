import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { bytesDoExemplo } from '../../src/exportar/exemplo.ts';
import { lerPcm, type Linha } from '../../src/dominio/pcm/parser.ts';
import { ehAbaDoPlano, idDoCampo, lerPlano } from '../../src/dominio/pcm/plano.ts';
import { avisosDoItem } from '../../src/dominio/medicao.ts';
import { progressoItem } from '../../src/dominio/progresso.ts';
import { NOME_DO_PLANO, templateDoItem } from '../../src/dominio/templates/registro.ts';
import { textoMedido } from '../../src/exportar/textos.ts';
import { gerarPlanilha } from '../../src/exportar/planilha.ts';
import { registrosDoPcm } from '../../src/dominio/reimportacao.ts';
import type { Medicao } from '../../src/db/esquema.ts';
import type { ItemPcm, Pcm } from '../../src/dominio/tipos.ts';

const itemDe = (pcm: Pcm, nome: string): ItemPcm => {
  const i = pcm.abas
    .flatMap((a) => a.equipamentos.flatMap((e) => e.itens))
    .find((x) => x.nome === nome);
  if (!i) throw new Error(nome);
  return i;
};
const medicao = (itemId: string, valores: Record<string, string>): Medicao => ({
  itemId,
  valores,
  conferencia: {},
  observacao: '',
  atualizadaEm: '2026-12-05T10:00:00.000Z',
});

describe('PCM de exemplo com aba "PLANO DE CAMPOS"', () => {
  const pcm = lerPcm(bytesDoExemplo());

  it('a aba do plano não vira aba de equipamentos', () => {
    expect(pcm.abas.map((a) => a.nome)).toEqual(['AREA 1', 'COIFA E DUTO']);
    expect(pcm.avisos).toBeUndefined();
  });

  it('itens do plano ganham campos tipados; os outros ficam com os do tipo', () => {
    const trecho = itemDe(pcm, 'TRECHO 1');
    expect(trecho.campos).toEqual([
      {
        id: 'comprimento',
        rotulo: 'Comprimento',
        tipo: 'numero',
        unidade: 'mm',
        min: 100,
        max: 30000,
      },
      { id: 'direcao', rotulo: 'Direção', tipo: 'opcoes', opcoes: ['Sobe', 'Desce', 'Horizontal'] },
      { id: 'angulo', rotulo: 'Ângulo', tipo: 'numero', unidade: '°', min: 0, max: 90 },
    ]);
    expect(templateDoItem(trecho).nome).toBe(NOME_DO_PLANO);
    expect(itemDe(pcm, 'APOIO NA ESTRUTURA').campos?.map((c) => c.id)).toEqual([
      'perfilDaViga',
      'cotaDeTopoDaViga',
    ]);
    const tapete = itemDe(pcm, 'TAPETE');
    expect(tapete.campos).toBeUndefined();
    expect(templateDoItem(tapete).campos.map((c) => c.id)).toContain('largura');
  });

  it('progresso, aviso de faixa e coluna "Medido" usam os campos do plano', () => {
    const trecho = itemDe(pcm, 'TRECHO 1');
    const m = medicao(trecho.id, { comprimento: '42000', direcao: 'Desce' });
    expect(progressoItem(trecho, m)).toEqual({ preenchidos: 2, total: 3, divergencias: 0 });
    expect(avisosDoItem(trecho, m)).toEqual([
      'Comprimento: 42000 mm fora do esperado (100 a 30000 mm). Confira.',
    ]);
    expect(avisosDoItem(trecho, medicao(trecho.id, { comprimento: '4200' }))).toEqual([]);
    expect(textoMedido(trecho, m)).toBe('Comprimento: 42000 mm; Direção: Desce');
  });

  it('exportado e importado de novo: mesmo PCM, mesmos campos, a aba do plano intacta', () => {
    const original = bytesDoExemplo();
    const { equipamentos, itens } = registrosDoPcm(pcm, 'imp-1');
    const trecho = itens.find((i) => i.nome === 'TRECHO 1')!;
    const r = gerarPlanilha({
      arquivoOriginal: original,
      equipamentos,
      itens,
      medicoes: new Map([[trecho.id, medicao(trecho.id, { comprimento: '4200' })]]),
      notas: new Map(),
      fotos: [],
      geradoEm: new Date('2026-12-05T15:00:00Z'),
    });
    const relido = lerPcm(r.bytes);
    expect(relido.abas).toEqual(pcm.abas);
    const plano = (b: Uint8Array) =>
      XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(b).Sheets.PLANO!, { header: 1, defval: '' });
    expect(plano(r.bytes)).toEqual(plano(original));
  });
});

describe('lerPlano', () => {
  const ler = (linhas: Linha[]) => lerPlano('PLANO', linhas);
  const cab = ['EQUIPAMENTO', 'ITEM', 'CAMPO', 'TIPO', 'UNIDADE', 'MÍN', 'MÁX', 'OPÇÕES', 'DICA'];

  it('id do campo: camelCase sem acento nem símbolo', () => {
    expect(idDoCampo('Ø do bocal')).toBe('doBocal');
    expect(idDoCampo('Cota de topo (piso)')).toBe('cotaDeTopoPiso');
    expect(idDoCampo('ÂNGULO')).toBe('angulo');
  });

  it('avisa o que não entende e segue com o resto', () => {
    const r = ler([
      ['PLANO DE CAMPOS'],
      cab,
      ['EQ X', 'ITEM A', 'Largura', 'número', 'mm'],
      ['', '', 'Cor', 'cor'],
      ['', '', 'Lado', 'opções', '', '', '', 'Só um'],
      ['', '', 'Largura', 'texto'],
      ['', '', '', ''],
    ]);
    expect([...r.porItem.values()].flat().map((c) => c.rotulo)).toEqual(['Largura']);
    expect(r.avisos).toEqual([
      'PLANO, linha 4: tipo "cor" desconhecido (use número, texto ou opções).',
      'PLANO, linha 5: "Lado" é de opções, mas tem menos de 2 opções.',
      'PLANO, linha 6: "Largura" repetido em ITEM A.',
    ]);
  });

  it('tipo vazio = número; equipamento novo zera o item', () => {
    const r = ler([['PLANO DE CAMPOS'], cab, ['EQ X', 'ITEM A', 'Altura'], ['EQ Y', '', 'Altura']]);
    expect(r.porItem.get('EQ X|ITEM A')?.[0]?.tipo).toBe('numero');
    expect(r.avisos).toEqual(['PLANO, linha 4: campo "Altura" sem equipamento ou item.']);
  });

  it('item do plano que não está no PCM vira aviso na importação', () => {
    const wb = XLSX.read(bytesDoExemplo());
    XLSX.utils.sheet_add_aoa(
      wb.Sheets.PLANO!,
      [['EQ QUE NAO EXISTE', 'ITEM', 'Altura', 'número']],
      {
        origin: -1,
      },
    );
    const pcm = lerPcm(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array);
    expect(pcm.avisos).toEqual([
      'Plano: item "ITEM" de "EQ QUE NAO EXISTE" não está no PCM — campos ignorados.',
    ]);
  });
});

describe('ehAbaDoPlano', () => {
  const cab = ['EQUIPAMENTO', 'ITEM', 'CAMPO', 'TIPO', 'UNIDADE'];

  it('acha a marca fora da A1: título em outra coluna ou depois de linhas em branco', () => {
    expect(ehAbaDoPlano([['PLANO DE CAMPOS - COIFA'], cab])).toBe(true);
    expect(ehAbaDoPlano([[], [], ['', 'Plano de campos (coifa)'], cab])).toBe(true);
    expect(ehAbaDoPlano([['LEVANTAMENTO DA COIFA'], ['PLANO DE CAMPOS'], cab])).toBe(true);
  });

  it('sem a marca, o cabeçalho EQUIPAMENTO | … | CAMPO | TIPO basta', () => {
    expect(ehAbaDoPlano([['Campos para o levantamento'], [], cab])).toBe(true);
  });

  it('aba do PCM nunca é plano, nem com "PLANO DE CAMPOS" no título', () => {
    const pcm = [
      ['', 'PLANO DE CAMPOS E MANUTENÇÃO'],
      [],
      ['EQUIPAMENTOS PARA INSPEÇÃO'],
      ['EQUIPAMENTO', 'ITEM', 'ESPECIFICAÇÃO', 'QUANTIDADE'],
    ];
    expect(ehAbaDoPlano(pcm)).toBe(false);
    expect(ehAbaDoPlano([['EQUIPAMENTO', 'ITEM', 'ESPECIFICAÇÃO', 'QUANTIDADE']])).toBe(false);
  });

  it('plano com a marca em A2 é lido e aplicado na importação', () => {
    const wb = XLSX.read(bytesDoExemplo());
    const linhas = XLSX.utils.sheet_to_json<string[]>(wb.Sheets.PLANO!, { header: 1, defval: '' });
    wb.Sheets.PLANO = XLSX.utils.aoa_to_sheet([['LEVANTAMENTO DA COIFA'], ...linhas]);
    const pcm = lerPcm(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array);
    expect(pcm.abas.map((a) => a.nome)).toEqual(['AREA 1', 'COIFA E DUTO']);
    expect(itemDe(pcm, 'TRECHO 1').campos).toHaveLength(3);
  });
});

describe('duas abas de plano', () => {
  it('o mesmo item nas duas: valem os campos da última, com aviso na prévia', () => {
    const wb = XLSX.read(bytesDoExemplo());
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['PLANO DE CAMPOS (REVISÃO)'],
        ['EQUIPAMENTO', 'ITEM', 'CAMPO', 'TIPO', 'UNIDADE'],
        ['DUTO ATÉ O FILTRO (NOVO) XB-DT-01', 'TRECHO 1', 'Comprimento real', 'número', 'mm'],
      ]),
      'PLANO 2',
    );
    const pcm = lerPcm(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array);
    expect(itemDe(pcm, 'TRECHO 1').campos?.map((c) => c.rotulo)).toEqual(['Comprimento real']);
    expect(itemDe(pcm, 'TRECHO 2').campos).toHaveLength(3); // só na primeira: fica
    expect(pcm.avisos).toEqual([
      'PLANO 2: item "TRECHO 1" de "DUTO ATE O FILTRO (NOVO) XB-DT-01" já estava em outra aba de plano — valem os campos desta.',
    ]);
  });
});
