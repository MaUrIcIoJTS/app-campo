/**
 * Desenho de uma cota (`marcas.ts`) em pixels: o mesmo para o SVG da tela e para a cópia
 * `_COTAS.jpg` do .zip. Separado de `marcas.ts` para ir só nos chunks que desenham.
 */
import {
  corDaMarca,
  detalheDe,
  ferramentaDe,
  tamanhoDaMarca,
  type Marca,
  type TamanhoDaMarca,
} from './marcas.ts';

/** Altura da letra em fração do maior lado da foto: P, M e G. */
const FONTE: Record<TamanhoDaMarca, number> = { p: 1 / 30, m: 1 / 20, g: 1 / 13 };
const ESPESSURA: Record<TamanhoDaMarca, number> = { p: 0.7, m: 1, g: 1.6 };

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
  /** Cor da linha, das pontas e do texto (o contorno é sempre preto). */
  cor: string;
}

/** Desenho de uma cota numa imagem de `largura` × `altura` px (o SVG da tela e o JPEG). */
export function geometria(
  m: Marca,
  largura: number,
  altura: number,
  /** Menor letra em px da imagem (na tela: ~12 px de tela, seja qual for a escala). */
  fonteMinima = 12,
): Geometria {
  const base = Math.max(largura, altura);
  const a = { x: m.x1 * largura, y: m.y1 * altura };
  const b = { x: m.x2 * largura, y: m.y2 * altura };
  const fonte = Math.max(fonteMinima, Math.round(base * FONTE[tamanhoDaMarca(m)]));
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
    cor: corDaMarca(m.letra),
  };
}

type Ponto = { x: number; y: number };

/**
 * O que desenhar, já em pixels e na ordem certa: o SVG da tela e o canvas do `_COTAS.jpg`
 * desenham esta mesma lista (contorno preto embaixo de cada traço colorido).
 */
export type Primitiva =
  | { k: 'linha'; a: Ponto; b: Ponto; cor: string; largura: number }
  | { k: 'polilinha'; pontos: Ponto[]; cor: string; largura: number }
  | { k: 'aro'; c: Ponto; r: number; cor: string; largura: number }
  | { k: 'bolinha'; c: Ponto; r: number; cor: string; largura: number }
  | { k: 'triangulo'; pontos: [Ponto, Ponto, Ponto]; cor: string; largura: number }
  | {
      k: 'detalhe';
      /** Região da foto (círculo de origem) e onde ela aparece ampliada. */
      origem: { c: Ponto; r: number };
      destino: { c: Ponto; r: number };
      cor: string;
      largura: number;
    }
  | { k: 'texto'; p: Ponto; texto: string; cor: string; fonte: number };

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Etiqueta inteira dentro da foto (mesma conta da cota). */
function etiquetaDentro(p: Ponto, rotulo: string, fonte: number, largura: number, altura: number) {
  const meia = Math.min(largura / 2, (rotulo.length * fonte * 0.62) / 2 + fonte * 0.2);
  return {
    x: limitar(p.x, meia, largura - meia),
    y: limitar(p.y, fonte, altura - fonte / 2),
  };
}

/** Onde fica a cópia ampliada de um círculo: no canto, sem passar de 22% do menor lado. */
export function posicaoDoDetalhe(
  m: Marca,
  largura: number,
  altura: number,
): { origem: { c: Ponto; r: number }; destino: { c: Ponto; r: number } } | null {
  const d = detalheDe(m);
  if (ferramentaDe(m) !== 'circulo' || !d) return null;
  const c = { x: m.x1 * largura, y: m.y1 * altura };
  const r = Math.max(1, Math.hypot(m.x2 * largura - c.x, m.y2 * altura - c.y));
  const menor = Math.min(largura, altura);
  const R = Math.max(8, Math.min(r * d.zoom, menor * 0.22));
  const margem = menor * 0.03 + R;
  const [v, h] = d.canto.split('-');
  return {
    origem: { c, r: R / d.zoom },
    destino: {
      c: { x: h === 'esq' ? margem : largura - margem, y: v === 'sup' ? margem : altura - margem },
      r: R,
    },
  };
}

export function primitivas(
  marcas: readonly Marca[],
  largura: number,
  altura: number,
  fonteMinima = 12,
  /** Traço mínimo em px da imagem (na tela: ~2,5 px de tela). */
  tracoMinimo = 2,
): Primitiva[] {
  const base = Math.max(largura, altura);
  const tracoBase = Math.max(tracoMinimo, base / 180);
  const formas: Primitiva[] = [];
  const detalhes: Primitiva[] = [];
  const textos: Primitiva[] = [];
  for (const m of marcas) {
    const tipo = ferramentaDe(m);
    const cor = corDaMarca(m.letra);
    const tam = tamanhoDaMarca(m);
    const fonte = Math.max(fonteMinima, Math.round(base * FONTE[tam]));
    // P/M/G vale também para a espessura (traço, círculo, seta sem texto mudam de tamanho).
    const traco = tracoBase * ESPESSURA[tam];
    const ponta = traco * 2;
    const a = { x: m.x1 * largura, y: m.y1 * altura };
    const b = { x: m.x2 * largura, y: m.y2 * altura };
    const texto = m.texto?.trim();
    if (tipo === 'cota') {
      const g = geometria(m, largura, altura, fonteMinima);
      formas.push(
        { k: 'linha', a: g.a, b: g.b, cor, largura: traco },
        { k: 'bolinha', c: g.a, r: ponta, cor, largura: traco },
        { k: 'bolinha', c: g.b, r: ponta, cor, largura: traco },
      );
      textos.push({ k: 'texto', p: g.etiqueta, texto: g.rotulo, cor, fonte: g.fonte });
    } else if (tipo === 'seta') {
      // Ponta em `a`; o corpo para antes da ponta, para a ponta ficar limpa.
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const cabeca = Math.min(len * 0.6, traco * 6);
      const meio = { x: a.x + ux * cabeca, y: a.y + uy * cabeca };
      formas.push(
        { k: 'linha', a: meio, b, cor, largura: traco },
        {
          k: 'triangulo',
          pontos: [
            a,
            { x: meio.x - uy * cabeca * 0.6, y: meio.y + ux * cabeca * 0.6 },
            { x: meio.x + uy * cabeca * 0.6, y: meio.y - ux * cabeca * 0.6 },
          ],
          cor,
          largura: traco,
        },
      );
      if (texto)
        textos.push({
          k: 'texto',
          p: etiquetaDentro(
            { x: b.x + ux * fonte * 0.9, y: b.y + uy * fonte * 0.9 },
            texto,
            fonte,
            largura,
            altura,
          ),
          texto,
          cor,
          fonte,
        });
    } else if (tipo === 'circulo') {
      const r = Math.max(2, Math.hypot(b.x - a.x, b.y - a.y));
      formas.push({ k: 'aro', c: a, r, cor, largura: traco });
      const pos = posicaoDoDetalhe(m, largura, altura);
      if (pos) {
        // Ligação: da borda do círculo até a borda do detalhe.
        const dx = pos.destino.c.x - a.x;
        const dy = pos.destino.c.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        if (len > r + pos.destino.r)
          detalhes.push({
            k: 'linha',
            a: { x: a.x + (dx / len) * r, y: a.y + (dy / len) * r },
            b: {
              x: pos.destino.c.x - (dx / len) * pos.destino.r,
              y: pos.destino.c.y - (dy / len) * pos.destino.r,
            },
            cor,
            largura: traco,
          });
        detalhes.push({ k: 'detalhe', ...pos, cor, largura: traco * 1.5 });
      }
      if (texto)
        textos.push({
          k: 'texto',
          p: etiquetaDentro({ x: a.x, y: a.y - r - fonte * 0.7 }, texto, fonte, largura, altura),
          texto,
          cor,
          fonte,
        });
    } else if (tipo === 'livre' && m.pontos && m.pontos.length >= 4) {
      const pontos: Ponto[] = [];
      for (let i = 0; i + 1 < m.pontos.length; i += 2)
        pontos.push({ x: m.pontos[i]! * largura, y: m.pontos[i + 1]! * altura });
      formas.push({ k: 'polilinha', pontos, cor, largura: traco });
    }
  }
  // Formas, depois os detalhes ampliados, e os textos por cima de tudo.
  return [...formas, ...detalhes, ...textos];
}
