import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBanco, banco, fecharBanco } from '../../src/db/banco.ts';
import { MIGRACOES, VERSAO_BANCO, type Importacao, type Medicao } from '../../src/db/esquema.ts';
import {
  apagarItemManual,
  carregarDados,
  completarCroquis,
  gravarItemManual,
  lerCopias,
  ItemComDados,
  DadosMudaramDuranteImportacao,
  gravarImportacao,
  previaImportacao,
  salvarFoto,
  salvarMedicao,
  salvarNota,
} from '../../src/db/repositorio.ts';
import { lerPcm, parseAba, type Linha } from '../../src/dominio/pcm/parser.ts';
import { novoItemManual, ordemDoNovo, sufixoNovo } from '../../src/dominio/itemManual.ts';
import { bytesDoExemplo } from '../../src/exportar/exemplo.ts';
import { lerBackup } from '../../src/exportar/lerBackup.ts';
import { trocarPcmDoZero } from '../../src/exportar/trocarDoZero.ts';
import type { Pcm } from '../../src/dominio/tipos.ts';

const FIXTURE = 'tests/fixtures/pcm-ficticio.xls';

beforeEach(async () => {
  await fecharBanco();
  globalThis.indexedDB = new IDBFactory();
});

function linhasDaFixture(): Map<string, Linha[]> {
  const wb = XLSX.read(readFileSync(FIXTURE));
  return new Map(
    wb.SheetNames.map((n) => [
      n,
      XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, {
        header: 1,
        defval: '',
        raw: false,
        blankrows: true,
      }),
    ]),
  );
}

function pcmDe(abas: Map<string, Linha[]>): Pcm {
  return { abas: [...abas].map(([nome, linhas]) => parseAba(nome, linhas)) };
}

/**
 * Aba fictícia que cruza a linha 100 (ids "…:96" e "…:100" ordenam ao contrário como texto),
 * com nomes repetidos no mesmo equipamento e dois equipamentos sem TAG de mesmo nome.
 */
function abaQueCruzaALinha100(): Linha[] {
  const l: Linha[] = [[], [], [], [], ['EQUIPAMENTOS PARA INSPEÇÃO'], []];
  l.push(['SALA DE PAINÉIS', 'CCM', 'PAINEL A', '1 UNIDADE']); // 6
  while (l.length < 95) l.push([]);
  l.push(['BRITADOR XC-BT-01', 'MOTOR', '10CV 1750RPM', '1 UNIDADE']); // 95
  l.push(['', 'MANCAL', 'SNA 515 EIXO 63', '2 UNIDADES']); // 96
  l.push(['', 'ROLAMENTO', '22215 K', '2 UNIDADES']); // 97
  l.push(['', 'BUCHA', 'HE 315', '2 UNIDADES']); // 98
  l.push(['', 'POLIA', '100 2 GORNES B', '1 UNIDADE']); // 99
  l.push(['', 'MANCAL', 'SNA 517 EIXO 75', '2 UNIDADES']); // 100
  l.push(['SALA DE PAINÉIS', 'CCM', 'PAINEL B', '1 UNIDADE']); // 101
  l.push(['OBSERVAÇÕES']);
  return l;
}

/** O PCM como uma versão do app sem croqui o importava: sem os itens "MEDIDAS EXTERNAS". */
const semCroqui = (pcm: Pcm): Pcm => ({
  abas: pcm.abas.map((a) => ({
    ...a,
    equipamentos: a.equipamentos.map((e) => ({
      ...e,
      itens: e.itens.filter((i) => !i.tipo.startsWith('corpo-')),
    })),
  })),
});

async function importar(pcm: Pcm, id: string) {
  const previa = await previaImportacao(pcm, id);
  const { plano, existentes } = previa;
  const importacao: Importacao = {
    id,
    nomeArquivo: 'pcm-ficticio.xls',
    importadaEm: '2026-10-24T10:00:00-03:00',
    tamanho: 123,
    abas: pcm.abas.map((a) => a.nome),
    arquivo: new Blob([readFileSync(FIXTURE)]),
  };
  await gravarImportacao(importacao, previa);
  return { plano, existentes };
}

const medicao = (itemId: string, valor: string): Medicao => ({
  itemId,
  valores: { largura: valor },
  conferencia: { largura: 'diverge' },
  observacao: 'emenda solta',
  atualizadaEm: '2026-10-26T09:00:00-03:00',
});

async function itemPorNome(tag: string, nome: string) {
  const dados = await carregarDados();
  const eq = dados.equipamentos.find((e) => e.tag === tag && !e.orfao);
  const item = eq && dados.itensPorEquipamento.get(eq.id)?.find((i) => i.nome === nome);
  if (!eq || !item) throw new Error(`${tag}/${nome} não encontrado`);
  return { dados, eq, item };
}

describe('esquema e migrações', () => {
  it('versão 1 cria todas as stores', async () => {
    const db = await abrirBanco('t-esquema');
    expect(db.version).toBe(VERSAO_BANCO);
    expect([...db.objectStoreNames].sort()).toEqual(
      ['equipamentos', 'fotos', 'importacoes', 'itens', 'medicoes', 'meta', 'notas'].sort(),
    );
    db.close();
  });

  it('dados sobrevivem a fechar e reabrir', async () => {
    let db = await abrirBanco('t-reabrir');
    await db.put('medicoes', medicao('x:1', '660'));
    db.close();
    db = await abrirBanco('t-reabrir');
    expect(await db.get('medicoes', 'x:1')).toMatchObject({ valores: { largura: '660' } });
    db.close();
  });

  it('uma migração futura (v1 → v2) preserva os dados da v1', async () => {
    const v1 = await abrirBanco('t-migra');
    await v1.put('medicoes', medicao('x:1', '660'));
    await v1.put('fotos', {
      id: 'f1',
      alvoId: 'x:1',
      blob: new Blob(['jpeg']),
      criadaEm: '',
      largura: 1,
      altura: 1,
    });
    v1.close();

    const v2 = await abrirBanco('t-migra', [
      ...MIGRACOES,
      (_db, tx) => tx.objectStore('medicoes').createIndex('porData', 'atualizadaEm'),
    ]);
    expect(v2.version).toBe(VERSAO_BANCO + 1);
    expect(await v2.get('medicoes', 'x:1')).toMatchObject({ observacao: 'emenda solta' });
    const foto = await v2.get('fotos', 'f1');
    expect(await foto?.blob.text()).toBe('jpeg');
    expect([...v2.transaction('medicoes').store.indexNames]).toContain('porData');
    v2.close();
  });
});

describe('reimportação com ids que cruzam a linha 100 (bug achado na revisão)', () => {
  it('cada medição continua no seu item, mesmo com nomes repetidos', async () => {
    const pcm = pcmDe(new Map([['BRITAGEM', abaQueCruzaALinha100()]]));
    await importar(pcm, 'imp-1');
    const dados = await carregarDados();
    const britador = dados.equipamentos.find((e) => e.tag === 'XC-BT-01')!;
    const mancais = dados.itensPorEquipamento.get(britador.id)!.filter((i) => i.nome === 'MANCAL');
    const salas = dados.equipamentos.filter((e) => e.nome === 'SALA DE PAINÉIS');
    expect(mancais.map((m) => m.especificacao)).toEqual(['SNA 515 EIXO 63', 'SNA 517 EIXO 75']);
    expect(salas).toHaveLength(2);

    const esperado = new Map<string, string>([
      [mancais[0]!.id, 'mancal 515'],
      [mancais[1]!.id, 'mancal 517'],
      [dados.itensPorEquipamento.get(salas[0]!.id)![0]!.id, 'painel A'],
      [dados.itensPorEquipamento.get(salas[1]!.id)![0]!.id, 'painel B'],
    ]);
    for (const [id, v] of esperado) await salvarMedicao(medicao(id, v));
    await salvarNota({ equipamentoId: salas[1]!.id, observacao: 'sala B', atualizadaEm: '' });

    for (const imp of ['imp-2', 'imp-3']) {
      const { plano } = await importar(pcm, imp);
      expect(plano.remapear).toEqual([]);
      const depois = await carregarDados();
      for (const [id, v] of esperado) expect(depois.medicoes.get(id)?.valores.largura).toBe(v);
      expect(depois.notas.get(salas[1]!.id)?.observacao).toBe('sala B');
    }
  });
});

describe('importação', () => {
  it('se os dados mudarem entre a prévia e a confirmação, aborta sem mexer em nada', async () => {
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(pcm, 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'TAPETE');
    const previa = await previaImportacao(pcm, 'imp-2');
    await salvarMedicao(medicao(item.id, '658')); // a fila gravou depois da prévia

    const imp = {
      id: 'imp-2',
      nomeArquivo: 'x',
      importadaEm: '',
      tamanho: 1,
      abas: [],
      arquivo: new Blob(['x']),
    };
    await expect(gravarImportacao(imp, previa)).rejects.toBeInstanceOf(
      DadosMudaramDuranteImportacao,
    );
    const dados = await carregarDados();
    expect(dados.importacao?.id).toBe('imp-1');
    expect(dados.medicoes.get(item.id)?.valores).toEqual({ largura: '658' });
  });

  it('registro recusado na hora pelo IndexedDB no meio da gravação: nada muda', async () => {
    // put() com chave inválida lança na hora e o IndexedDB NÃO aborta sozinho: sem o abort
    // explícito, os clear() de equipamentos/itens feitos antes seriam gravados.
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(pcm, 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'TAPETE');
    await salvarMedicao(medicao(item.id, '658'));
    const antes = await carregarDados();

    const previa = await previaImportacao(pcm, 'imp-2');
    const estragado = {
      ...previa,
      plano: {
        ...previa.plano,
        itens: [...previa.plano.itens, { ...previa.plano.itens[0]!, id: undefined as never }],
      },
    };
    const imp = { ...antes.importacao!, id: 'imp-2', arquivo: new Blob(['x']) };
    await expect(gravarImportacao(imp, estragado)).rejects.toThrow();
    expect(await carregarDados()).toEqual(antes);
  });

  it('guarda um retrato das medições antes de cada importação (mantém os 5 últimos)', async () => {
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(pcm, 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'TAPETE');
    await salvarMedicao(medicao(item.id, '658'));
    for (let n = 2; n <= 8; n++) await importar(pcm, `imp-${n}`);
    const db = await banco();
    const retratos = (await db.getAllKeys('meta')).filter((k) => k.startsWith('retrato:'));
    expect(retratos).toHaveLength(5);
    const ultimo = await db.get('meta', 'retrato:imp-8');
    expect(ultimo?.valor).toMatchObject({
      medicoes: [{ itemId: item.id, valores: { largura: '658' } }],
    });
  });

  it('grava e carrega o PCM fictício, guardando o arquivo original', async () => {
    const { existentes } = await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    expect(existentes).toEqual({ medicoes: 0, fotos: 0, notas: 0 });

    const dados = await carregarDados();
    expect(dados.importacao).toMatchObject({ id: 'imp-1', nomeArquivo: 'pcm-ficticio.xls' });
    expect(dados.importacao).not.toHaveProperty('arquivo');
    expect(dados.equipamentos).toHaveLength(15);
    expect(dados.equipamentos.map((e) => e.tag).slice(2, 5)).toEqual([
      'XA-TC-01',
      'XA-TC-02',
      'XA-EC-01',
    ]);
    const tc01 = dados.equipamentos.find((e) => e.tag === 'XA-TC-01')!;
    expect(dados.itensPorEquipamento.get(tc01.id)?.map((i) => i.nome)).toContain('TAMBOR 2');

    const arquivo = await (await banco()).get('importacoes', 'imp-1');
    expect(arquivo?.arquivo.size).toBe(readFileSync(FIXTURE).length);
  });

  it('reimportar o mesmo arquivo não mexe nas medições', async () => {
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(pcm, 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'TAPETE');
    await salvarMedicao(medicao(item.id, '658'));

    const { plano, existentes } = await importar(pcm, 'imp-2');
    expect(existentes.medicoes).toBe(1);
    expect(plano.resumo).toMatchObject({ remapeados: 0, orfaosItens: 0, orfaosEquipamentos: 0 });
    const depois = await carregarDados();
    expect(depois.medicoes.get(item.id)?.valores).toEqual({ largura: '658' });
  });

  it('linhas inseridas no PCM: medição, nota e foto acompanham o item certo', async () => {
    await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    const antes = await itemPorNome('XA-TC-01', 'TAPETE');
    const motor = await itemPorNome('XA-TC-01', 'MOTOR');
    await salvarMedicao(medicao(antes.item.id, '658'));
    await salvarMedicao(medicao(motor.item.id, '5'));
    await salvarNota({
      equipamentoId: antes.eq.id,
      observacao: 'proteção solta',
      atualizadaEm: '',
    });
    await salvarFoto({
      id: 'f1',
      alvoId: antes.item.id,
      blob: new Blob(['jpeg']),
      criadaEm: '',
      largura: 1,
      altura: 1,
    });

    // PCM novo: 3 linhas inseridas no começo da aba (todos os ids da aba mudam).
    const abas = linhasDaFixture();
    const area1 = abas.get('AREA 1')!;
    area1.splice(6, 0, ['EQUIPAMENTO NOVO XA-ZZ-99', 'MOTOR', '1CV', '1 UNIDADE'], [], []);
    const { plano } = await importar(pcmDe(abas), 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 0, orfaosEquipamentos: 0 });
    expect(plano.resumo.remapeados).toBeGreaterThanOrEqual(3);

    const depois = await itemPorNome('XA-TC-01', 'TAPETE');
    const motorDepois = await itemPorNome('XA-TC-01', 'MOTOR');
    expect(depois.item.id).not.toBe(antes.item.id);
    expect(depois.dados.medicoes.get(depois.item.id)?.valores).toEqual({ largura: '658' });
    expect(depois.dados.medicoes.get(motorDepois.item.id)?.valores).toEqual({ largura: '5' });
    expect(depois.dados.notas.get(depois.eq.id)?.observacao).toBe('proteção solta');
    expect(depois.dados.fotosPorAlvo.get(depois.item.id)).toBe(1);
    expect(depois.dados.medicoes.size).toBe(2);
  });

  it('croqui: celular com PCM de antes do croqui ganha "MEDIDAS EXTERNAS" ao reimportar', async () => {
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(semCroqui(pcm), 'imp-1');
    const motor = await itemPorNome('XB-AS-01', 'MOTOR');
    await salvarMedicao(medicao(motor.item.id, '20'));
    expect(motor.dados.itensPorEquipamento.get(motor.eq.id)?.map((i) => i.tipo)).not.toContain(
      'corpo-aeroseparador',
    );

    const { plano } = await importar(pcm, 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 0, orfaosEquipamentos: 0 });
    const croqui = await itemPorNome('XB-AS-01', 'MEDIDAS EXTERNAS');
    expect(croqui.item).toMatchObject({ tipo: 'corpo-aeroseparador', origem: 'deduzido' });
    expect(croqui.dados.medicoes.get(motor.item.id)?.valores).toEqual({ largura: '20' });
  });

  it('croqui: banco de antes do croqui ganha os croquis ao abrir, sem trocar o PCM', async () => {
    // Campo, 27/10: restaurar um backup feito antes de trocar o PCM tirava os croquis.
    const pcm = lerPcm(readFileSync(FIXTURE));
    await importar(semCroqui(pcm), 'imp-1');
    const motor = await itemPorNome('XB-AS-01', 'MOTOR');
    await salvarMedicao(medicao(motor.item.id, '20'));

    expect(await completarCroquis()).toBe(9);
    expect(await completarCroquis()).toBe(0);
    const croqui = await itemPorNome('XB-AS-01', 'MEDIDAS EXTERNAS');
    expect(croqui.item).toMatchObject({
      id: `${croqui.eq.id}:exterior`,
      tipo: 'corpo-aeroseparador',
      origem: 'deduzido',
    });
    expect(croqui.dados.itensPorEquipamento.get(croqui.eq.id)?.at(-1)?.id).toBe(croqui.item.id);
    expect([...croqui.dados.medicoes.keys()]).toEqual([motor.item.id]);

    // A cota anotada no croqui completado vai junto numa troca de PCM.
    await salvarMedicao({ ...medicao(croqui.item.id, ''), valores: { diametro: '1900' } });
    const { plano } = await importar(pcm, 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 0, orfaosEquipamentos: 0 });
    const depois = await itemPorNome('XB-AS-01', 'MEDIDAS EXTERNAS');
    expect(depois.dados.medicoes.get(depois.item.id)?.valores).toEqual({ diametro: '1900' });
    expect(depois.dados.medicoes.get(motor.item.id)?.valores).toEqual({ largura: '20' });
    expect(await completarCroquis()).toBe(0);
  });

  it('croqui: as cotas acompanham o item quando linhas são inseridas na aba', async () => {
    await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    const antes = await itemPorNome('XB-AS-01', 'MEDIDAS EXTERNAS');
    await salvarMedicao({
      ...medicao(antes.item.id, ''),
      valores: { diametroPerimetro: '6000', alturaCilindro: '≈ 2400', bocaCarga: 'sem acesso' },
    });

    const abas = linhasDaFixture();
    const area2 = abas.get('SECAGEM E CLASSIFICAÇÃO')!;
    area2.splice(6, 0, ['EQUIPAMENTO NOVO XB-ZZ-99', 'MOTOR', '1CV', '1 UNIDADE'], [], []);
    const { plano } = await importar(pcmDe(abas), 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 0, orfaosEquipamentos: 0 });

    const depois = await itemPorNome('XB-AS-01', 'MEDIDAS EXTERNAS');
    expect(depois.item.id).not.toBe(antes.item.id);
    expect(depois.dados.medicoes.get(depois.item.id)?.valores).toEqual({
      diametroPerimetro: '6000',
      alturaCilindro: '≈ 2400',
      bocaCarga: 'sem acesso',
    });
  });

  it('item que sumiu do PCM novo vira órfão com a medição — nada é apagado', async () => {
    await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'CHAVE DE SEGURANÇA');
    await salvarMedicao(medicao(item.id, 'modelo X'));

    const abas = linhasDaFixture();
    const area1 = abas.get('AREA 1')!;
    const k = area1.findIndex((l) => l[1] === 'CHAVE DE SEGURANÇA');
    area1.splice(k, 1);
    const { plano } = await importar(pcmDe(abas), 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 1, orfaosEquipamentos: 0 });

    const dados = await carregarDados();
    const tc01 = dados.equipamentos.find((e) => e.tag === 'XA-TC-01')!;
    const orfao = dados.itensPorEquipamento.get(tc01.id)?.find((i) => i.orfao);
    expect(orfao).toMatchObject({ nome: 'CHAVE DE SEGURANÇA', orfao: true });
    expect(dados.medicoes.get(orfao!.id)?.valores).toEqual({ largura: 'modelo X' });
    expect(dados.medicoes.size).toBe(1);

    // Reimportar de novo não duplica nem perde o órfão.
    await importar(pcmDe(abas), 'imp-3');
    const de3 = await carregarDados();
    expect([...de3.itensPorEquipamento.values()].flat().filter((i) => i.orfao)).toHaveLength(1);
    expect(de3.medicoes.size).toBe(1);
  });
});

describe('item criado em campo', () => {
  async function comItemManual(nome: string) {
    await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    const { dados, eq } = await itemPorNome('XA-TC-01', 'TAPETE');
    const itens = dados.itensPorEquipamento.get(eq.id)!;
    const novo = novoItemManual(eq.id, nome, 'perfil e cota de topo', ordemDoNovo(itens), 'x1');
    await gravarItemManual(novo);
    return { eq, novo };
  }

  it('grava, aparece no fim da ficha e tem o tipo pelo nome', async () => {
    const { eq, novo } = await comItemManual('motor do exaustor');
    const dados = await carregarDados();
    const itens = dados.itensPorEquipamento.get(eq.id)!;
    expect(itens.at(-1)).toMatchObject({
      id: novo.id,
      nome: 'MOTOR DO EXAUSTOR',
      origem: 'manual',
      linha: null,
      tipo: 'motor',
    });
  });

  it('reimportar com linhas inseridas: o item fica no equipamento, com a medida', async () => {
    const { novo } = await comItemManual('viga de apoio');
    await salvarMedicao(medicao(novo.id, 'W150'));
    // Sem medida também fica (é do técnico).
    const { eq } = await itemPorNome('XA-TC-01', 'TAPETE');
    const vazio = novoItemManual(eq.id, 'bocal', '', 1e5, 'x2');
    await gravarItemManual({ ...vazio, ordem: novo.ordem + 0.001 });

    const abas = linhasDaFixture();
    abas.get('AREA 1')!.splice(6, 0, ['EQUIPAMENTO NOVO XA-ZZ-99', 'VIGA DE APOIO', '', ''], []);
    const { plano } = await importar(pcmDe(abas), 'imp-2');
    expect(plano.resumo).toMatchObject({ orfaosItens: 0, orfaosEquipamentos: 0 });

    const depois = await itemPorNome('XA-TC-01', 'TAPETE');
    const itens = depois.dados.itensPorEquipamento.get(depois.eq.id)!;
    expect(itens.slice(-2).map((i) => [i.id, i.origem, i.orfao])).toEqual([
      [novo.id, 'manual', undefined],
      [vazio.id, 'manual', undefined],
    ]);
    expect(depois.dados.medicoes.get(novo.id)?.valores).toEqual({ largura: 'W150' });
    // O "VIGA DE APOIO" do PCM novo é outro item: não roubou a medida do criado em campo.
    const doPcm = await itemPorNome('XA-ZZ-99', 'VIGA DE APOIO');
    expect(depois.dados.medicoes.has(doPcm.item.id)).toBe(false);
  });

  it('apagar: só sem medida e sem foto', async () => {
    const { novo } = await comItemManual('bocal');
    await salvarMedicao(medicao(novo.id, '300'));
    await expect(apagarItemManual(novo.id)).rejects.toBeInstanceOf(ItemComDados);
    await salvarMedicao({ ...medicao(novo.id, ''), conferencia: {}, observacao: '' });
    await apagarItemManual(novo.id);
    const dados = await carregarDados();
    expect([...dados.itensPorEquipamento.values()].flat().some((i) => i.id === novo.id)).toBe(
      false,
    );
  });

  it('item do PCM não pode ser apagado', async () => {
    await importar(lerPcm(readFileSync(FIXTURE)), 'imp-1');
    const { item } = await itemPorNome('XA-TC-01', 'TAPETE');
    await expect(apagarItemManual(item.id)).rejects.toThrow();
    expect((await itemPorNome('XA-TC-01', 'TAPETE')).item.id).toBe(item.id);
  });
});

describe('trocar o PCM do zero', () => {
  it('apaga medidas, notas e fotos; antes guarda uma cópia completa, com as fotos', async () => {
    await importar(lerPcm(bytesDoExemplo()), 'imp-ex');
    const dados = await carregarDados();
    const item = [...dados.itensPorEquipamento.values()].flat().find((i) => i.nome === 'TAPETE')!;
    await salvarMedicao(medicao(item.id, '600'));
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 9, 9])], { type: 'image/jpeg' });
    await salvarFoto({
      id: 'f1',
      alvoId: item.id,
      blob: jpeg,
      criadaEm: '',
      largura: 1,
      altura: 1,
    });

    const pcm = lerPcm(readFileSync(FIXTURE));
    const previa = await previaImportacao(pcm, 'imp-real', { descartarDados: true });
    // O caminho normal recusa: "do zero" só com a cópia.
    const importacao = {
      id: 'imp-real',
      nomeArquivo: 'pcm-ficticio.xls',
      importadaEm: '2026-12-06T10:00:00-03:00',
      tamanho: 1,
      abas: [],
      arquivo: new Blob([readFileSync(FIXTURE)]),
    };
    await expect(gravarImportacao(importacao, previa)).rejects.toThrow();
    expect((await carregarDados()).medicoes.size).toBe(1);

    const { copia } = await trocarPcmDoZero(importacao, previa);
    const depois = await carregarDados();
    expect(depois.medicoes.size).toBe(0);
    expect(depois.fotosPorAlvo.size).toBe(0);
    expect(depois.importacao?.nomeArquivo).toBe('pcm-ficticio.xls');
    expect(depois.equipamentos.some((e) => e.orfao)).toBe(false);
    expect(depois.equipamentos).toHaveLength(15);

    // A cópia restaura o exemplo como estava, com a foto (bytes iguais).
    const [guardada] = await lerCopias();
    expect(guardada?.criadaEm).toBe(copia?.criadaEm);
    expect(guardada?.motivo).toBe('Antes de trocar o PCM do zero — pcm-ficticio.xls');
    expect(guardada?.nome).toMatch(/^levantamento-backup-antes-de-trocar-o-pcm-/);
    const lido = await lerBackup(guardada!.arquivo);
    expect(lido.tudo.medicoes).toHaveLength(1);
    expect(lido.tudo.fotos).toHaveLength(1);
    expect(new Uint8Array(await lido.tudo.fotos[0]!.blob.arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8, 9, 9]),
    );
  });
});

describe('sufixo do item criado em campo', () => {
  it('não repete em 10 mil itens e cabe num id', () => {
    const ids = new Set(Array.from({ length: 10_000 }, () => sufixoNovo()));
    expect(ids.size).toBe(10_000);
    for (const s of [...ids].slice(0, 5)) expect(s).toMatch(/^[0-9a-z-]{16,40}$/);
  });
});
