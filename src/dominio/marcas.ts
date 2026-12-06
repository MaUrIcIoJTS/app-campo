/**
 * Cotas marcadas na foto: uma seta de dois pontos com a letra (A, B, C…) e, se o técnico
 * quiser, a medida ("1510"). Ficam na própria foto como DADO (`Foto.marcas`), nunca desenhadas
 * por cima do JPEG: a foto original não muda. Na exportação, o .zip leva também uma cópia
 * com as cotas desenhadas (`_COTAS.jpg`).
 *
 * Coordenadas em fração da imagem (0–1), para valer em qualquer tamanho de tela.
 *
 * Desenhos (seta, círculo, traço livre) moram na MESMA lista, com `tipo`: usam a mesma fila
 * de gravação, o mesmo Desfazer/Refazer e o mesmo backup. Sem `tipo` = cota (o que já existia).
 * - seta: (x1, y1) = onde aponta; (x2, y2) = de onde sai (o texto fica ali);
 * - círculo: (x1, y1) = centro; (x2, y2) = um ponto da borda; `detalhe` = cópia ampliada;
 * - traço livre: `pontos` = x, y, x, y… (frações); (x1, y1) e (x2, y2) = primeiro e último.
 * Desenhos usam a "letra" #1, #2… (nunca colide com as cotas A, B… A2…).
 */

export interface Marca {
  /** A, B, C… (na ordem em que foram marcadas). */
  letra: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Medida ou nota curta, opcional ("1510", "≈ 300", "folga"). */
  texto?: string;
  /** Tamanho do texto na foto (P, M, G). Sem o campo: M. */
  tamanho?: TamanhoDaMarca;
  /** Sem o campo: cota. */
  tipo?: TipoDeDesenho;
  /** Traço livre: x, y, x, y… em frações. */
  pontos?: number[];
  /** Círculo: cópia ampliada da região, num canto da foto. */
  detalhe?: Detalhe;
}

export type TipoDeDesenho = 'seta' | 'circulo' | 'livre';
export type Ferramenta = 'cota' | TipoDeDesenho;
export const FERRAMENTAS: readonly Ferramenta[] = ['cota', 'seta', 'circulo', 'livre'];

export type Canto = 'sup-esq' | 'sup-dir' | 'inf-esq' | 'inf-dir';
export const CANTOS: readonly Canto[] = ['sup-esq', 'sup-dir', 'inf-dir', 'inf-esq'];
export interface Detalhe {
  zoom: 2 | 3;
  canto: Canto;
}

export const ehCota = (m: Marca): boolean => m.tipo === undefined;

/** Ferramenta de uma marca (tipo desconhecido, de outra versão: null — guarda, não desenha). */
export function ferramentaDe(m: Marca): Ferramenta | null {
  if (m.tipo === undefined) return 'cota';
  return (FERRAMENTAS as readonly string[]).includes(m.tipo) ? m.tipo : null;
}

/** Próximo desenho: #1, #2… (o maior + 1). */
export function proximoDesenho(marcas: readonly Marca[]): string {
  let maior = 0;
  for (const m of marcas) {
    const n = /^#(\d+)$/.exec(m.letra)?.[1];
    if (n) maior = Math.max(maior, Number(n));
  }
  return `#${maior + 1}`;
}

const NOME_DO_TIPO: Record<Ferramenta, string> = {
  cota: 'Cota',
  seta: 'Seta',
  circulo: 'Círculo',
  livre: 'Traço',
};

/** "Cota A", "Seta 1", "Círculo 2", "Traço 3". */
export function nomeDaMarca(m: Marca): string {
  const f = ferramentaDe(m);
  return `${f ? NOME_DO_TIPO[f] : 'Desenho'} ${m.letra.replace(/^#/, '')}`;
}

/** Canto da foto mais longe de um ponto (onde o detalhe não cobre o que foi circulado). */
export function cantoMaisLonge(x: number, y: number): Canto {
  return `${y < 0.5 ? 'inf' : 'sup'}-${x < 0.5 ? 'dir' : 'esq'}` as Canto;
}

/** Comprimento de um traço (pontos em frações) em fração do maior lado da foto. */
export function comprimentoDoTraco(pontos: readonly number[], largura: number, altura: number) {
  const base = Math.max(largura, altura) || 1;
  let total = 0;
  for (let i = 2; i + 1 < pontos.length; i += 2)
    total += Math.hypot(
      (pontos[i]! - pontos[i - 2]!) * largura,
      (pontos[i + 1]! - pontos[i - 1]!) * altura,
    );
  return total / base;
}

/** Simplifica um traço livre: descarta pontos a menos de `passo` do anterior; no máx. 400. */
export function simplificarTraco(pontos: readonly number[], passo = 0.006): number[] {
  const saida: number[] = [];
  for (let i = 0; i + 1 < pontos.length; i += 2) {
    const x = pontos[i]!;
    const y = pontos[i + 1]!;
    const n = saida.length;
    if (n === 0 || Math.hypot(x - saida[n - 2]!, y - saida[n - 1]!) >= passo) saida.push(x, y);
  }
  // Mantém o último ponto (onde o dedo saiu).
  const n = pontos.length;
  if (n >= 4 && (saida.at(-2) !== pontos[n - 2] || saida.at(-1) !== pontos[n - 1]))
    saida.push(pontos[n - 2]!, pontos[n - 1]!);
  if (saida.length <= 800) return saida;
  const pulo = Math.ceil(saida.length / 800);
  const menor: number[] = [];
  for (let i = 0; i < saida.length; i += 2 * pulo) menor.push(saida[i]!, saida[i + 1]!);
  menor.push(saida.at(-2)!, saida.at(-1)!);
  return menor;
}

export type TamanhoDaMarca = 'p' | 'm' | 'g';
export const TAMANHOS: readonly TamanhoDaMarca[] = ['p', 'm', 'g'];

/**
 * Uma cor por letra (A amarelo, B ciano…), sempre com contorno preto: lê sobre aço, concreto e
 * céu, ao sol. A cor vem da letra, não da posição: apagar a B não muda a cor da C.
 */
export const CORES_DAS_MARCAS = [
  '#ffd600', // amarelo
  '#00e5ff', // ciano
  '#ff4081', // rosa
  '#76ff03', // verde
  '#ff9100', // laranja
  '#e040fb', // roxo
  '#ffffff', // branco
  '#448aff', // azul
] as const;

/** Tamanho da cota; valor desconhecido (backup de outra versão) vale M, sem recusar a foto. */
/** Detalhe do círculo, normalizado (valor estranho de outra versão: sem detalhe). */
export function detalheDe(m: Marca): Detalhe | null {
  const d = m.detalhe;
  if (!d || (d.zoom !== 2 && d.zoom !== 3)) return null;
  return { zoom: d.zoom, canto: CANTOS.includes(d.canto) ? d.canto : cantoMaisLonge(m.x1, m.y1) };
}

export function tamanhoDaMarca(m: Marca | undefined): TamanhoDaMarca {
  const t = m?.tamanho;
  return t && TAMANHOS.includes(t) ? t : 'm';
}

export function corDaMarca(letra: string): string {
  // Desenhos #1, #2…: começam no ciano (o amarelo fica para a cota A).
  const n = /^#(\d+)$/.exec(letra)?.[1];
  if (n) return CORES_DAS_MARCAS[Number(n) % CORES_DAS_MARCAS.length]!;
  const i = LETRAS.indexOf(letra.charAt(0));
  const volta = Number(letra.slice(1)) || 1;
  return CORES_DAS_MARCAS[(Math.max(0, i) + (volta - 1) * 26) % CORES_DAS_MARCAS.length]!;
}

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Próxima letra livre de cota (depois de Z: A2, B2…). */
export function proximaLetra(marcas: readonly Marca[]): string {
  const usadas = new Set(marcas.map((m) => m.letra));
  for (let volta = 1; ; volta++)
    for (const l of LETRAS) {
      const letra = volta === 1 ? l : `${l}${volta}`;
      if (!usadas.has(letra)) return letra;
    }
}

const fracao = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** Para o backup: lista de marcas válida (letras e coordenadas de 0 a 1). */
export function marcasValidas(v: unknown): v is Marca[] {
  return (
    Array.isArray(v) &&
    v.every(
      (m: unknown) =>
        typeof m === 'object' &&
        m !== null &&
        typeof (m as Marca).letra === 'string' &&
        fracao((m as Marca).x1) &&
        fracao((m as Marca).y1) &&
        fracao((m as Marca).x2) &&
        fracao((m as Marca).y2) &&
        ((m as Marca).texto === undefined || typeof (m as Marca).texto === 'string') &&
        ((m as Marca).pontos === undefined ||
          (Array.isArray((m as Marca).pontos) &&
            (m as Marca).pontos!.length % 2 === 0 &&
            (m as Marca).pontos!.every(fracao))),
    )
  );
}

/** "A = 1510; B; Seta 1: trinca" — legenda (selo da miniatura, nome curto). */
export function legendaDasMarcas(marcas: readonly Marca[]): string {
  return marcas
    .map((m) => {
      const t = m.texto?.trim();
      if (ehCota(m)) return t ? `${m.letra} = ${t}` : m.letra;
      return t ? `${nomeDaMarca(m)}: ${t}` : nomeDaMarca(m);
    })
    .join('; ');
}

/** "2 cotas", "1 cota · 2 desenhos", "1 desenho" — selo da miniatura. */
export function resumoDasMarcas(marcas: readonly Marca[]): string {
  const cotas = marcas.filter(ehCota).length;
  const desenhos = marcas.length - cotas;
  const partes = [];
  if (cotas) partes.push(cotas === 1 ? '1 cota' : `${cotas} cotas`);
  if (desenhos) partes.push(desenhos === 1 ? '1 desenho' : `${desenhos} desenhos`);
  return partes.join(' · ');
}
