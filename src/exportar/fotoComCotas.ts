/**
 * Cópia da foto com as cotas desenhadas, só para o .zip (quem recebe as fotos vê as cotas sem
 * o app). A foto original no aparelho nunca muda. Roda no navegador (canvas); sem canvas
 * (testes em Node), devolve null.
 */
import type { Foto } from '../db/esquema.ts';
import { geometria } from '../dominio/geometriaDaMarca.ts';

type Contexto = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function tela(
  largura: number,
  altura: number,
): {
  ctx: Contexto;
  paraBlob: () => Promise<Blob>;
} | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(largura, altura);
    const ctx = c.getContext('2d');
    return ctx && { ctx, paraBlob: () => c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }) };
  }
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = largura;
  c.height = altura;
  const ctx = c.getContext('2d');
  return (
    ctx && {
      ctx,
      paraBlob: () =>
        new Promise<Blob>((ok, falha) =>
          c.toBlob((b) => (b ? ok(b) : falha(new Error('toBlob'))), 'image/jpeg', 0.85),
        ),
    }
  );
}

export async function fotoComCotas(foto: Foto): Promise<Blob | null> {
  if (!foto.marcas?.length || typeof createImageBitmap === 'undefined') return null;
  const imagem = await createImageBitmap(foto.blob);
  try {
    const t = tela(imagem.width, imagem.height);
    if (!t) return null;
    const { ctx } = t;
    ctx.drawImage(imagem, 0, 0);
    for (const m of foto.marcas) {
      const g = geometria(m, imagem.width, imagem.height);
      ctx.lineCap = 'round';
      for (const [cor, largura] of [
        ['#000', g.traco * 2.4],
        [g.cor, g.traco],
      ] as const) {
        ctx.strokeStyle = cor;
        ctx.lineWidth = largura;
        ctx.beginPath();
        ctx.moveTo(g.a.x, g.a.y);
        ctx.lineTo(g.b.x, g.b.y);
        ctx.stroke();
      }
      for (const p of [g.a, g.b]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, g.ponta, 0, 2 * Math.PI);
        ctx.fillStyle = g.cor;
        ctx.fill();
        ctx.lineWidth = g.traco;
        ctx.strokeStyle = '#000';
        ctx.stroke();
      }
    }
    // Textos por último: a etiqueta nunca fica sob a linha de outra cota.
    for (const m of foto.marcas) {
      const g = geometria(m, imagem.width, imagem.height);
      ctx.font = `700 ${g.fonte}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = g.fonte / 5;
      ctx.strokeStyle = '#000';
      ctx.strokeText(g.rotulo, g.etiqueta.x, g.etiqueta.y);
      ctx.fillStyle = g.cor;
      ctx.fillText(g.rotulo, g.etiqueta.x, g.etiqueta.y);
    }
    return await t.paraBlob();
  } finally {
    imagem.close();
  }
}
