/**
 * Cotas marcadas na foto: uma seta de dois pontos com a letra (A, B, C…) e, se o técnico
 * quiser, a medida ("1510"). Ficam na própria foto como DADO (`Foto.marcas`), nunca desenhadas
 * por cima do JPEG: a foto original não muda. Na exportação, o .zip leva também uma cópia
 * com as cotas desenhadas (`_COTAS.jpg`).
 *
 * Coordenadas em fração da imagem (0–1), para valer em qualquer tamanho de tela.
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
}

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Próxima letra livre (depois de Z: A2, B2…). */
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
        ((m as Marca).texto === undefined || typeof (m as Marca).texto === 'string'),
    )
  );
}

/** "A = 1510; B" — legenda das cotas (selo da miniatura, nome curto). */
export function legendaDasMarcas(marcas: readonly Marca[]): string {
  return marcas
    .map((m) => (m.texto?.trim() ? `${m.letra} = ${m.texto.trim()}` : m.letra))
    .join('; ');
}
