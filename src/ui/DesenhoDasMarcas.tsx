import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { primitivas, type Primitiva } from '../dominio/geometriaDaMarca.ts';
import type { Marca } from '../dominio/marcas.ts';

const CONTORNO = 2.4; // o contorno preto é 2,4× o traço colorido

/** Cotas e desenhos por cima da foto, no tamanho da imagem (o SVG acompanha o "Ampliar"). */
export function DesenhoDasMarcas({
  marcas,
  largura,
  altura,
  pendente,
  rascunho,
  url,
}: {
  marcas: readonly Marca[];
  largura: number;
  altura: number;
  pendente: { x: number; y: number } | null;
  /** Traço livre ainda sob o dedo: x, y, x, y… em frações. */
  rascunho?: readonly number[] | null;
  /** A foto, para os detalhes ampliados dos círculos. */
  url?: string | undefined;
}) {
  const base = Math.max(largura, altura);
  const svgRef = useRef<SVGSVGElement>(null);
  // Escala da foto na tela (inteira ou ampliada): a letra nunca fica abaixo de 12 px de tela.
  const [escala, setEscala] = useState(0);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const medir = () =>
      setEscala(Math.min(svg.clientWidth / largura, svg.clientHeight / altura) || 0);
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [largura, altura]);
  const minima = escala > 0 ? 12 / escala : 12;
  const lista = primitivas(marcas, largura, altura, minima, escala > 0 ? 2.5 / escala : 2);
  const traco = Math.max(2, Math.round(base / 180));
  return (
    <svg
      ref={svgRef}
      class="foto-marcas"
      viewBox={`0 0 ${largura} ${altura}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {lista.map((p, i) => (
        <Forma key={i} p={p} i={i} url={url} largura={largura} altura={altura} />
      ))}
      {rascunho && rascunho.length >= 4 && (
        <Forma
          p={{
            k: 'polilinha',
            pontos: pares(rascunho, largura, altura),
            cor: '#ff6d00',
            largura: traco,
          }}
          i={-1}
          url={url}
          largura={largura}
          altura={altura}
        />
      )}
      {pendente && (
        <circle
          cx={pendente.x * largura}
          cy={pendente.y * altura}
          r={Math.max(4, base / 90)}
          class="marca-ponta marca-ponta--pendente"
          stroke-width={Math.max(2, base / 250)}
        />
      )}
    </svg>
  );
}

function pares(v: readonly number[], largura: number, altura: number) {
  const pts = [];
  for (let i = 0; i + 1 < v.length; i += 2) pts.push({ x: v[i]! * largura, y: v[i + 1]! * altura });
  return pts;
}

const emTexto = (pts: readonly { x: number; y: number }[]) =>
  pts.map((p) => `${p.x},${p.y}`).join(' ');

function Forma({
  p,
  i,
  url,
  largura,
  altura,
}: {
  p: Primitiva;
  i: number;
  url: string | undefined;
  largura: number;
  altura: number;
}) {
  switch (p.k) {
    case 'linha':
      return (
        <g>
          {(['#000', p.cor] as const).map((cor, k) => (
            <line
              key={k}
              x1={p.a.x}
              y1={p.a.y}
              x2={p.b.x}
              y2={p.b.y}
              class={k ? 'marca-linha' : 'marca-contorno'}
              stroke={cor}
              stroke-width={k ? p.largura : p.largura * CONTORNO}
            />
          ))}
        </g>
      );
    case 'polilinha':
      return (
        <g>
          {(['#000', p.cor] as const).map((cor, k) => (
            <polyline
              key={k}
              points={emTexto(p.pontos)}
              class={k ? 'marca-linha marca-traco' : 'marca-contorno marca-traco'}
              stroke={cor}
              stroke-width={k ? p.largura : p.largura * CONTORNO}
            />
          ))}
        </g>
      );
    case 'aro':
      return (
        <g>
          {(['#000', p.cor] as const).map((cor, k) => (
            <circle
              key={k}
              cx={p.c.x}
              cy={p.c.y}
              r={p.r}
              class={k ? 'marca-linha marca-aro' : 'marca-contorno marca-aro'}
              stroke={cor}
              stroke-width={k ? p.largura : p.largura * CONTORNO}
            />
          ))}
        </g>
      );
    case 'bolinha':
      return (
        <circle
          cx={p.c.x}
          cy={p.c.y}
          r={p.r}
          class="marca-ponta"
          fill={p.cor}
          stroke-width={p.largura}
        />
      );
    case 'triangulo':
      return (
        <polygon
          points={emTexto(p.pontos)}
          class="marca-ponta marca-cabeca"
          fill={p.cor}
          stroke-width={p.largura}
        />
      );
    case 'detalhe': {
      const s = p.destino.r / p.origem.r;
      const id = `detalhe-${i}`;
      return (
        <g class="marca-detalhe">
          <clipPath id={id}>
            <circle cx={p.destino.c.x} cy={p.destino.c.y} r={p.destino.r} />
          </clipPath>
          <circle cx={p.destino.c.x} cy={p.destino.c.y} r={p.destino.r} fill="#000" />
          {url && (
            <g clip-path={`url(#${id})`}>
              <image
                href={url}
                width={largura}
                height={altura}
                preserveAspectRatio="none"
                transform={`translate(${p.destino.c.x - p.origem.c.x * s} ${p.destino.c.y - p.origem.c.y * s}) scale(${s})`}
              />
            </g>
          )}
          {(['#000', p.cor] as const).map((cor, k) => (
            <circle
              key={k}
              cx={p.destino.c.x}
              cy={p.destino.c.y}
              r={p.destino.r}
              class="marca-aro"
              stroke={cor}
              stroke-width={k ? p.largura : p.largura * CONTORNO}
            />
          ))}
        </g>
      );
    }
    case 'texto':
      return (
        <text
          x={p.p.x}
          y={p.p.y}
          class="marca-texto"
          fill={p.cor}
          font-size={p.fonte}
          stroke-width={p.fonte / 5}
          text-anchor="middle"
          dominant-baseline="middle"
        >
          {p.texto}
        </text>
      );
  }
}
