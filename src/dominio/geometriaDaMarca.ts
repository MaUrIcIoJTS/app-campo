/**
 * Desenho de uma cota (`marcas.ts`) em pixels: o mesmo para o SVG da tela e para a cópia
 * `_COTAS.jpg` do .zip. Separado de `marcas.ts` para ir só nos chunks que desenham.
 */
import type { Marca } from './marcas.ts';

export interface Geometria {
  /** Pontas em pixels da imagem. */
  a: { x: number; y: number };
  b: { x: number; y: number };
  /** Onde fica a etiqueta (letra e medida): no meio, um pouco ao lado da linha. */
  etiqueta: { x: number; y: number };
  /** Traço, raio das pontas e tamanho da letra, proporcionais à foto. */
  traco: number;
  ponta: number;
  fonte: number;
  rotulo: string;
}

/** Desenho de uma cota numa imagem de `largura` × `altura` px (o SVG da tela e o JPEG). */
export function geometria(m: Marca, largura: number, altura: number): Geometria {
  const base = Math.max(largura, altura);
  const a = { x: m.x1 * largura, y: m.y1 * altura };
  const b = { x: m.x2 * largura, y: m.y2 * altura };
  const fonte = Math.round(base / 16);
  // Desloca a etiqueta na perpendicular da linha, para não cobrir o que foi medido.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const desvio = fonte * 0.9;
  const texto = m.texto?.trim();
  const rotulo = texto ? `${m.letra} = ${texto}` : m.letra;
  // Meia largura aproximada do texto (negrito ~0,62 da fonte por letra): não sai da foto.
  const meia = Math.min(largura / 2, (rotulo.length * fonte * 0.62) / 2 + fonte * 0.2);
  const etiqueta = {
    x: Math.min(largura - meia, Math.max(meia, (a.x + b.x) / 2 - (dy / len) * desvio)),
    y: Math.min(altura - fonte / 2, Math.max(fonte, (a.y + b.y) / 2 + (dx / len) * desvio)),
  };
  return {
    a,
    b,
    etiqueta,
    traco: Math.max(2, Math.round(base / 180)),
    ponta: Math.max(3, Math.round(base / 90)),
    fonte,
    rotulo,
  };
}
