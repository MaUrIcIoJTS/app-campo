/**
 * Cópia da foto com as cotas e os desenhos, só para o .zip (quem recebe as fotos vê as cotas sem
 * o app). A foto original no aparelho nunca muda. Roda no navegador (canvas); sem canvas
 * (testes em Node), devolve null.
 */
import type { Foto } from '../db/esquema.ts';
import { primitivas, type Primitiva } from '../dominio/geometriaDaMarca.ts';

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

const CONTORNO = 2.4;

function desenhar(ctx: Contexto, p: Primitiva, imagem: ImageBitmap) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const tracar = (caminho: () => void, largura: number, cor: string) => {
    for (const [c, l] of [
      ['#000', largura * CONTORNO],
      [cor, largura],
    ] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = l;
      ctx.beginPath();
      caminho();
      ctx.stroke();
    }
  };
  switch (p.k) {
    case 'linha':
      return tracar(
        () => {
          ctx.moveTo(p.a.x, p.a.y);
          ctx.lineTo(p.b.x, p.b.y);
        },
        p.largura,
        p.cor,
      );
    case 'polilinha':
      return tracar(
        () => p.pontos.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))),
        p.largura,
        p.cor,
      );
    case 'aro':
      return tracar(() => ctx.arc(p.c.x, p.c.y, p.r, 0, 2 * Math.PI), p.largura, p.cor);
    case 'bolinha':
    case 'triangulo':
      ctx.beginPath();
      if (p.k === 'bolinha') ctx.arc(p.c.x, p.c.y, p.r, 0, 2 * Math.PI);
      else {
        p.pontos.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.closePath();
      }
      ctx.fillStyle = p.cor;
      ctx.fill();
      ctx.lineWidth = p.largura;
      ctx.strokeStyle = '#000';
      ctx.stroke();
      return;
    case 'detalhe': {
      const s = p.destino.r / p.origem.r;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.destino.c.x, p.destino.c.y, p.destino.r, 0, 2 * Math.PI);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.clip();
      ctx.drawImage(
        imagem,
        p.destino.c.x - p.origem.c.x * s,
        p.destino.c.y - p.origem.c.y * s,
        imagem.width * s,
        imagem.height * s,
      );
      ctx.restore();
      return tracar(
        () => ctx.arc(p.destino.c.x, p.destino.c.y, p.destino.r, 0, 2 * Math.PI),
        p.largura,
        p.cor,
      );
    }
    case 'texto':
      ctx.font = `700 ${p.fonte}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = p.fonte / 5;
      ctx.strokeStyle = '#000';
      ctx.strokeText(p.texto, p.p.x, p.p.y);
      ctx.fillStyle = p.cor;
      ctx.fillText(p.texto, p.p.x, p.p.y);
  }
}

export async function fotoComCotas(foto: Foto): Promise<Blob | null> {
  if (!foto.marcas?.length || typeof createImageBitmap === 'undefined') return null;
  const imagem = await createImageBitmap(foto.blob);
  try {
    const t = tela(imagem.width, imagem.height);
    if (!t) return null;
    t.ctx.drawImage(imagem, 0, 0);
    for (const p of primitivas(foto.marcas, imagem.width, imagem.height))
      desenhar(t.ctx, p, imagem);
    return await t.paraBlob();
  } finally {
    imagem.close();
  }
}
