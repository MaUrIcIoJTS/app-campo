import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { expect, test, type Page } from '@playwright/test';
import { cartao, fichaOffline, jpegDeCamera, linhas, reabrir } from './apoio.ts';

/** Toca na foto ampliada na fração (x, y) da imagem (a foto inteira, sem ampliar). */
async function tocarNaFoto(page: Page, x: number, y: number) {
  const img = page.locator('dialog .foto-grande');
  const caixa = (await img.boundingBox())!;
  const [nw, nh] = await img.evaluate((el: HTMLImageElement) => [
    el.naturalWidth,
    el.naturalHeight,
  ]);
  const escala = Math.min(caixa.width / nw!, caixa.height / nh!);
  const w = nw! * escala;
  const h = nh! * escala;
  await page.mouse.click(
    caixa.x + (caixa.width - w) / 2 + x * w,
    caixa.y + (caixa.height - h) / 2 + y * h,
  );
}

test('cotas na foto: dois toques, medida, grava sozinho e vai desenhada no .zip', async ({
  page,
  context,
}) => {
  await fichaOffline(page, context);
  const jpeg = await jpegDeCamera(page, 1600, 1200);
  await cartao(page, 'TAPETE')
    .getByLabel(/Tirar foto/)
    .setInputFiles({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  const tapete = cartao(page, 'TAPETE');
  await tapete.getByRole('button', { name: 'Ampliar foto 1 de 1' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Foto: TAPETE' });

  await dialogo.getByRole('button', { name: 'Marcar cotas' }).click();
  await expect(dialogo.getByText('Toque no começo da cota A.')).toBeVisible();
  await tocarNaFoto(page, 0.1, 0.5);
  await expect(dialogo.getByText('Toque no fim da cota A.')).toBeVisible();
  await tocarNaFoto(page, 0.9, 0.5);
  await dialogo.getByRole('textbox', { name: /Medida da cota A/ }).fill('1510');
  await expect(dialogo.locator('.marca-texto')).toHaveText('A = 1510');
  // Segunda cota e "Desfazer" (tira a última).
  await tocarNaFoto(page, 0.5, 0.1);
  await tocarNaFoto(page, 0.5, 0.9);
  await expect(dialogo.locator('.marca-texto')).toHaveCount(2);
  await dialogo.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialogo.locator('.marca-texto')).toHaveCount(1);
  // Desfez sem querer: "Refazer B" devolve; desfaz de novo de propósito.
  await dialogo.getByRole('button', { name: 'Refazer B' }).click();
  await expect(dialogo.locator('.marca-texto')).toHaveCount(2);
  await dialogo.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialogo.locator('.marca-texto')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/cotas-360.png' });
  await dialogo.getByRole('button', { name: 'Concluir' }).click();
  await dialogo.getByRole('button', { name: 'Fechar' }).click();
  await expect(tapete.getByText('1 cota')).toBeVisible();
  await expect(page.getByText('Salvo no aparelho', { exact: true })).toBeVisible();

  // Fecha à força e reabre offline: a cota está lá, com a medida.
  await page.close();
  const p2 = await reabrir(context);
  const t2 = cartao(p2, 'TAPETE');
  await expect(t2.getByText('1 cota')).toBeVisible();
  await t2.getByRole('button', { name: 'Ampliar foto 1 de 1' }).click();
  await expect(p2.locator('dialog .marca-texto')).toHaveText('A = 1510');
  await p2.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

  // .zip: a original e a cópia com as cotas desenhadas.
  await p2.getByRole('link', { name: 'Lista', exact: true }).click();
  await expect(linhas(p2)).toHaveCount(15);
  await p2.getByRole('link', { name: /Último backup|Nenhum backup/ }).click();
  await p2.getByRole('button', { name: 'Preparar fotos' }).click();
  const download = p2.waitForEvent('download');
  await p2
    .locator('section', { hasText: 'Fotos (.zip)' })
    .getByRole('link', { name: 'Baixar', exact: true })
    .click();
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  expect(Object.keys(zip.files)).toEqual(['XA-TC-01_TAPETE_1.jpg', 'XA-TC-01_TAPETE_1_COTAS.jpg']);
  const original = await zip.file('XA-TC-01_TAPETE_1.jpg')!.async('uint8array');
  const cotas = await zip.file('XA-TC-01_TAPETE_1_COTAS.jpg')!.async('uint8array');
  expect(cotas[0]).toBe(0xff);
  expect(cotas[1]).toBe(0xd8);
  expect(Buffer.compare(Buffer.from(original), Buffer.from(cotas))).not.toBe(0);
});
