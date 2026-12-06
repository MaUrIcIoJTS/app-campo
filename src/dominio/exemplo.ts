/**
 * PCM de EXEMPLO, todo inventado: para conhecer o app sem a planilha de um cliente ("Abrir
 * exemplo") e nos testes. Duas abas no layout do PCM e uma aba "PLANO DE CAMPOS" (plano de
 * levantamento com campos tipados). TAGs com prefixo que não existe em fábrica (XA, XB).
 *
 * Só as linhas (texto): quem monta o .xlsx é `exportar/exemplo.ts` (SheetJS sob demanda).
 */
import { MARCA_PLANO } from './pcm/plano.ts';

export { NOME_DO_EXEMPLO } from './nomeDoExemplo.ts';

export interface AbaDeExemplo {
  nome: string;
  linhas: string[][];
}

type Bloco = [equipamento: string, itens: [item: string, espec: string, qtd: string][]];

function abaPcm(titulo: string, blocos: Bloco[]): string[][] {
  const linhas: string[][] = [
    ['', 'PROGRAMA DE CONTROLE E MANUTENÇÃO (EXEMPLO)'],
    ['', 'ÁREA:', titulo],
    [],
    ['EQUIPAMENTOS PARA INSPEÇÃO'],
    ['EQUIPAMENTO', 'ITEM', 'ESPECIFICAÇÃO', 'QUANTIDADE'],
  ];
  for (const [equipamento, itens] of blocos)
    itens.forEach(([item, espec, qtd], k) =>
      linhas.push([k === 0 ? equipamento : '', item, espec, qtd]),
    );
  linhas.push([], ['OBSERVAÇÕES'], ['Exemplo inventado para conhecer o app.']);
  return linhas;
}

const TRANSPORTADORA: Bloco = [
  'TRANSPORTADORA 01 - EXEMPLO XA-TC-01',
  [
    ['TAPETE', '24" 3/16 X 1/16 2 LONAS', '20 METROS'],
    ['ROLETE DE CARGA', 'ROLETE 200X230X101,6X14X20', '30 UNIDADES'],
    ['ROLETE DE RETORNO', 'ROLETE 650X680X101,6X14X20', '8 UNIDADES'],
    ['MANCAL', 'SNA 511', '4 UNIDADES'],
    ['ROLAMENTO', '22211 K', '4 UNIDADES'],
    ['REDUTOR', 'COROA E ROSCA SEM FIM 1:30', '1 UNIDADE'],
    ['MOTOR', '5CV 1750RPM', '1 UNIDADE'],
  ],
];

const PENEIRA: Bloco = [
  'PENEIRA VIBRATÓRIA - EXEMPLO XA-PV-01',
  [
    ['TELA', 'MALHA 6MM', '1 UNIDADE'],
    ['MOTOVIBRADOR', '2 X 1,5CV', '2 UNIDADES'],
  ],
];

/** Serviço novo (não é manutenção): coifa sobre a peneira e o duto até o filtro. */
const LEVANTAMENTO: Bloco[] = [
  [
    'COIFA DA PENEIRA (NOVA) XB-CF-01',
    [
      ['APOIO NA ESTRUTURA', 'Nunca na peneira: vigas disponíveis', '1'],
      ['BOCAL DE SAÍDA', 'Posição e espaço livre acima', '1'],
    ],
  ],
  [
    'DUTO ATÉ O FILTRO (NOVO) XB-DT-01',
    [
      ['TRECHO 1', 'Saída da coifa', '1'],
      ['TRECHO 2', 'Até o filtro', '1'],
    ],
  ],
];

/** Cabeçalho e linhas da aba "PLANO DE CAMPOS" (ver `pcm/plano.ts`). */
const PLANO: string[][] = [
  [`${MARCA_PLANO} (EXEMPLO)`],
  ['EQUIPAMENTO', 'ITEM', 'CAMPO', 'TIPO', 'UNIDADE', 'MÍN', 'MÁX', 'OPÇÕES', 'DICA'],
  [
    'COIFA DA PENEIRA (NOVA) XB-CF-01',
    'APOIO NA ESTRUTURA',
    'Perfil da viga',
    'texto',
    '',
    '',
    '',
    '',
    'Ex.: W150',
  ],
  ['', '', 'Cota de topo da viga', 'número', 'mm', '0', '20000', '', 'Do piso ao topo'],
  ['', 'BOCAL DE SAÍDA', 'Posição', 'opções', '', '', '', 'Centro; Lateral LD; Lateral LE'],
  ['', '', 'Espaço livre acima', 'número', 'mm', '100', '10000'],
  ['DUTO ATÉ O FILTRO (NOVO) XB-DT-01', 'TRECHO 1', 'Comprimento', 'número', 'mm', '100', '30000'],
  ['', '', 'Direção', 'opções', '', '', '', 'Sobe; Desce; Horizontal'],
  ['', '', 'Ângulo', 'número', '°', '0', '90'],
  ['', 'TRECHO 2', 'Comprimento', 'número', 'mm', '100', '30000'],
  ['', '', 'Direção', 'opções', '', '', '', 'Sobe; Desce; Horizontal'],
  ['', '', 'Ângulo', 'número', '°', '0', '90'],
];

export function abasDoExemplo(): AbaDeExemplo[] {
  return [
    { nome: 'AREA 1', linhas: abaPcm('AREA 1', [TRANSPORTADORA, PENEIRA]) },
    { nome: 'COIFA E DUTO', linhas: abaPcm('COIFA E DUTO', LEVANTAMENTO) },
    { nome: 'PLANO', linhas: PLANO },
  ];
}
