import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { geometria } from '../dominio/geometriaDaMarca.ts';
import type { Marca } from '../dominio/marcas.ts';

/** As cotas por cima da foto, no tamanho da imagem (o SVG acompanha o "Ampliar"). */
export function DesenhoDasMarcas({
  marcas,
  largura,
  altura,
  pendente,
}: {
  marcas: readonly Marca[];
  largura: number;
  altura: number;
  pendente: { x: number; y: number } | null;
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
  return (
    <svg
      ref={svgRef}
      class="foto-marcas"
      viewBox={`0 0 ${largura} ${altura}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {/* Linhas antes, textos depois: a etiqueta nunca fica sob a linha de outra cota. */}
      {marcas.map((m) => {
        const g = geometria(m, largura, altura);
        return (
          <g key={m.letra}>
            <line
              x1={g.a.x}
              y1={g.a.y}
              x2={g.b.x}
              y2={g.b.y}
              class="marca-contorno"
              stroke-width={g.traco * 2.4}
            />
            <line
              x1={g.a.x}
              y1={g.a.y}
              x2={g.b.x}
              y2={g.b.y}
              class="marca-linha"
              stroke={g.cor}
              stroke-width={g.traco}
            />
            {[g.a, g.b].map((p, k) => (
              <circle
                key={k}
                cx={p.x}
                cy={p.y}
                r={g.ponta}
                class="marca-ponta"
                fill={g.cor}
                stroke-width={g.traco}
              />
            ))}
          </g>
        );
      })}
      {marcas.map((m) => {
        const g = geometria(m, largura, altura, minima);
        return (
          <text
            key={m.letra}
            x={g.etiqueta.x}
            y={g.etiqueta.y}
            class="marca-texto"
            fill={g.cor}
            font-size={g.fonte}
            stroke-width={g.fonte / 5}
            text-anchor="middle"
            dominant-baseline="middle"
          >
            {g.rotulo}
          </text>
        );
      })}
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
