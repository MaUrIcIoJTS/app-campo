/**
 * Aba "PLANO DE CAMPOS": campos tipados por item, para planos de levantamento gerados fora do
 * PCM do cliente (ex.: "coifa da peneira", montado a partir da descrição do serviço). Sem ela,
 * um item que o app não reconhece tem um campo de texto só ("Medido / anotado").
 *
 * Layout (qualquer nome de aba):
 * - "PLANO DE CAMPOS" numa das 5 primeiras linhas (em geral A1), ou o cabeçalho já basta;
 * - a linha com "EQUIPAMENTO" na coluna A é o cabeçalho: EQUIPAMENTO | ITEM | CAMPO | TIPO |
 *   UNIDADE | MÍN | MÁX | OPÇÕES | DICA (a ordem das colunas vem do cabeçalho);
 * - uma linha por campo. EQUIPAMENTO = coluna A da aba do PCM (com a TAG, se tiver), ITEM =
 *   coluna B. TIPO: número, texto ou opções (OPÇÕES separadas por ";").
 *
 * O id do campo sai do nome (estável enquanto o nome não mudar): é a chave da medida no banco.
 */
import type { CampoPlano, Pcm } from '../tipos.ts';
import { limpar, normalizar } from '../texto.ts';
import { parseNumero } from '../numeros.ts';
import type { Linha } from './parser.ts';

export const MARCA_PLANO = 'PLANO DE CAMPOS';

const COLUNAS = {
  equipamento: /^EQUIPAMENTO/,
  item: /^ITEM/,
  campo: /^CAMPO/,
  tipo: /^TIPO/,
  unidade: /^UNIDADE/,
  min: /^(MIN|MINIMO)\b/,
  max: /^(MAX|MAXIMO)\b/,
  opcoes: /^OPC/,
  dica: /^(DICA|AJUDA)/,
} as const;

/**
 * A aba é o plano de campos? Pela marca "PLANO DE CAMPOS" em qualquer célula das primeiras
 * linhas (título mesclado, linha em branco antes, outra coluna) ou pelo cabeçalho com
 * EQUIPAMENTO, CAMPO e TIPO. Nunca uma aba do PCM (que tem "EQUIPAMENTOS PARA INSPEÇÃO").
 */
export function ehAbaDoPlano(linhas: readonly Linha[]): boolean {
  if (linhas.some((l) => normalizar(l?.[0]).startsWith('EQUIPAMENTOS PARA INSPECAO'))) return false;
  const topo = linhas.slice(0, 10).map((l) => (l ?? []).map((c) => normalizar(c)));
  if (topo.slice(0, 5).some((l) => l.some((c) => c.includes(MARCA_PLANO)))) return true;
  return topo.some(
    (l) =>
      COLUNAS.equipamento.test(l[0] ?? '') &&
      l.some((c) => COLUNAS.campo.test(c)) &&
      l.some((c) => COLUNAS.tipo.test(c)),
  );
}

type Coluna = keyof typeof COLUNAS;

/** Id do campo: camelCase sem acento ("Ø do bocal" → "doBocal"; "Comprimento" → "comprimento"). */
export function idDoCampo(nome: string): string {
  const palavras = normalizar(nome)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return (
    palavras.map((p, k) => (k === 0 ? p : p[0]!.toUpperCase() + p.slice(1))).join('') || 'campo'
  );
}

function tipoDo(texto: string): CampoPlano['tipo'] | null {
  const t = normalizar(texto);
  if (!t || /^(NUM|MEDIDA)/.test(t)) return 'numero';
  if (/^TEXT/.test(t)) return 'texto';
  if (/^OPC/.test(t)) return 'opcoes';
  return null;
}

export interface CamposDoPlano {
  /** chave `EQUIPAMENTO|ITEM` normalizada → campos, na ordem da aba. */
  porItem: Map<string, CampoPlano[]>;
  avisos: string[];
}

export const chaveDoPlano = (equipamento: string, item: string) =>
  `${normalizar(equipamento)}|${normalizar(item)}`;

/** Lê a aba do plano (já em linhas de texto, como o parser lê as abas do PCM). */
export function lerPlano(nomeAba: string, linhas: readonly Linha[]): CamposDoPlano {
  const avisos: string[] = [];
  const porItem = new Map<string, CampoPlano[]>();
  const cab = linhas.findIndex((l) => COLUNAS.equipamento.test(normalizar(l?.[0])));
  if (cab < 0) {
    avisos.push(`${nomeAba}: cabeçalho "EQUIPAMENTO | ITEM | CAMPO…" não encontrado.`);
    return { porItem, avisos };
  }
  const col = {} as Record<Coluna, number>;
  (linhas[cab] ?? []).forEach((titulo, k) => {
    const t = normalizar(titulo);
    for (const [nome, re] of Object.entries(COLUNAS) as [Coluna, RegExp][])
      if (col[nome] === undefined && re.test(t)) col[nome] = k;
  });
  for (const obrigatoria of ['equipamento', 'item', 'campo'] as const)
    if (col[obrigatoria] === undefined) {
      avisos.push(`${nomeAba}: falta a coluna ${obrigatoria.toUpperCase()}.`);
      return { porItem, avisos };
    }

  let equipamento = '';
  let item = '';
  for (let i = cab + 1; i < linhas.length; i++) {
    const l = linhas[i] ?? [];
    const v = (c: Coluna) => (col[c] === undefined ? '' : limpar(l[col[c]]));
    // Como no PCM: equipamento e item podem vir só na 1ª linha do bloco.
    if (v('equipamento')) {
      equipamento = v('equipamento');
      item = v('item');
    } else item = v('item') || item;
    const rotulo = v('campo');
    if (!rotulo) continue;
    const onde = `${nomeAba}, linha ${i + 1}`;
    if (!equipamento || !item) {
      avisos.push(`${onde}: campo "${rotulo}" sem equipamento ou item.`);
      continue;
    }
    const tipo = tipoDo(v('tipo'));
    if (!tipo) {
      avisos.push(`${onde}: tipo "${v('tipo')}" desconhecido (use número, texto ou opções).`);
      continue;
    }
    const opcoes = v('opcoes')
      .split(/\s*;\s*/)
      .map(limpar)
      .filter(Boolean);
    if (tipo === 'opcoes' && opcoes.length < 2) {
      avisos.push(`${onde}: "${rotulo}" é de opções, mas tem menos de 2 opções.`);
      continue;
    }
    const min = parseNumero(v('min'));
    const max = parseNumero(v('max'));
    const campo: CampoPlano = {
      id: idDoCampo(rotulo),
      rotulo,
      tipo,
      ...(v('unidade') && { unidade: v('unidade') }),
      ...(tipo === 'numero' && min !== null && { min }),
      ...(tipo === 'numero' && max !== null && { max }),
      ...(tipo === 'opcoes' && { opcoes }),
      ...(v('dica') && { dica: v('dica') }),
    };
    const chave = chaveDoPlano(equipamento, item);
    const lista = porItem.get(chave) ?? [];
    if (lista.some((c) => c.id === campo.id)) {
      avisos.push(`${onde}: "${rotulo}" repetido em ${item}.`);
      continue;
    }
    lista.push(campo);
    porItem.set(chave, lista);
  }
  return { porItem, avisos };
}

/**
 * Mais de uma aba de plano: junta. O mesmo item em duas abas fica com os campos da última
 * (como antes), mas com aviso na prévia — nada some em silêncio.
 */
export function juntarPlanos(
  primeiro: CamposDoPlano,
  segundo: CamposDoPlano,
  nomeDoSegundo: string,
): CamposDoPlano {
  const avisos = [...primeiro.avisos, ...segundo.avisos];
  for (const chave of segundo.porItem.keys())
    if (primeiro.porItem.has(chave)) {
      const [equipamento, item] = chave.split('|');
      avisos.push(
        `${nomeDoSegundo}: item "${item}" de "${equipamento}" já estava em outra aba de plano — valem os campos desta.`,
      );
    }
  return { porItem: new Map([...primeiro.porItem, ...segundo.porItem]), avisos };
}

/**
 * Põe os campos do plano nos itens do PCM (casando EQUIPAMENTO com a coluna A e ITEM com a
 * coluna B). Linhas do plano que não acham item viram aviso na importação.
 */
export function aplicarPlano(pcm: Pcm, plano: CamposDoPlano): Pcm {
  const usadas = new Set<string>();
  const abas = pcm.abas.map((aba) => ({
    ...aba,
    equipamentos: aba.equipamentos.map((eq) => ({
      ...eq,
      itens: eq.itens.map((item) => {
        if (item.origem !== 'pcm') return item;
        const chave = chaveDoPlano(eq.nomeOriginal, item.nome);
        const campos = plano.porItem.get(chave);
        if (!campos) return item;
        usadas.add(chave);
        return { ...item, campos };
      }),
    })),
  }));
  const avisos = [...plano.avisos];
  for (const chave of plano.porItem.keys()) {
    if (usadas.has(chave)) continue;
    const [equipamento, item] = chave.split('|');
    avisos.push(`Plano: item "${item}" de "${equipamento}" não está no PCM — campos ignorados.`);
  }
  return { ...pcm, abas, ...(avisos.length > 0 && { avisos }) };
}
