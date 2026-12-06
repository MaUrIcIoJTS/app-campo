/**
 * Modelo do PCM importado (somente leitura depois da importação).
 * As medições, fotos e observações do usuário ficam em stores separados no
 * IndexedDB e apontam para estes ids — reimportar o PCM nunca apaga medição.
 */

export type TipoItem =
  | 'tapete'
  | 'tambor'
  | 'rolete'
  | 'mancal'
  | 'redutor'
  | 'motor'
  | 'polia'
  | 'correia-v'
  | 'acoplamento'
  | 'rotor'
  | 'tela'
  | 'cabo-aco'
  | 'canecas'
  | 'hidraulico'
  | 'sensor'
  | 'painel'
  | 'iluminacao'
  | 'generico'
  // Croqui das medidas externas (item deduzido pela categoria do equipamento, ver `croqui.ts`).
  | 'corpo-aeroseparador'
  | 'corpo-silo'
  | 'corpo-peneira'
  | 'corpo-filtro'
  | 'corpo-caixa'
  | 'corpo-voluta'
  | 'corpo-rosca'
  | 'corpo-elevador'
  | 'corpo-valvula';

/** De onde veio o item: linha do PCM, deduzido pelo app (ex.: tambores) ou criado em campo. */
export type OrigemItem = 'pcm' | 'deduzido' | 'manual';

export interface ItemPcm {
  /** `<id do equipamento>:<linha>` ou `<id do equipamento>:tambor-<n>` */
  id: string;
  origem: OrigemItem;
  /** Índice (0-based) da linha na aba original; null para itens que não estão no PCM. */
  linha: number | null;
  /** Coluna B — item a inspecionar. */
  nome: string;
  /** Coluna C — especificação (texto livre). */
  especificacao: string;
  /** Coluna D — quantidade, como está escrita ("4 UNIDADES", "27 METROS"). */
  quantidade: string;
  tipo: TipoItem;
  /**
   * Campos vindos da aba "PLANO DE CAMPOS" (plano de levantamento): substituem os campos do
   * tipo. Só dados (sem função), para ir ao IndexedDB e ao backup como estão.
   */
  campos?: CampoPlano[];
}

/** Campo definido pelo plano de levantamento (ver `pcm/plano.ts`). */
export interface CampoPlano {
  id: string;
  rotulo: string;
  tipo: 'numero' | 'texto' | 'opcoes';
  unidade?: string;
  /** Faixa plausível (só número): fora dela, o item mostra um aviso. */
  min?: number;
  max?: number;
  opcoes?: string[];
  dica?: string;
}

export interface EquipamentoPcm {
  /** `<slug da aba>:<linha inicial>` — estável enquanto o PCM não mudar de layout. */
  id: string;
  aba: string;
  /** Linha (0-based) onde o bloco começa na aba. */
  linha: number;
  /** Coluna A completa, como está na planilha. */
  nomeOriginal: string;
  /** Nome sem a TAG. */
  nome: string;
  tag: string | null;
  itens: ItemPcm[];
}

export interface AbaPcm {
  nome: string;
  equipamentos: EquipamentoPcm[];
  /** Problemas de leitura que o usuário deve saber (cabeçalho não achado etc.). */
  avisos: string[];
}

export interface Pcm {
  abas: AbaPcm[];
  /** Avisos da aba "PLANO DE CAMPOS" (linha que não achou item, tipo desconhecido…). */
  avisos?: string[];
}
