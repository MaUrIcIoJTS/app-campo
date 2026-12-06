import { readFileSync, writeFileSync } from 'node:fs';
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

  await dialogo.getByRole('button', { name: 'Marcar' }).click();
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
  await dialogo.getByRole('button', { name: 'Refazer Cota B' }).click();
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

test('lista de cotas: cor por letra, corrigir qualquer uma, apagar e tamanho do texto', async ({
  page,
  context,
}) => {
  await fichaOffline(page, context);
  const jpeg = await jpegDeCamera(page, 1600, 1200);
  await cartao(page, 'TAPETE')
    .getByLabel(/Tirar foto/)
    .setInputFiles({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await cartao(page, 'TAPETE').getByRole('button', { name: 'Ampliar foto 1 de 1' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Foto: TAPETE' });
  await dialogo.getByRole('button', { name: 'Marcar' }).click();
  for (const [x1, y1, x2, y2] of [
    [0.1, 0.3, 0.9, 0.3],
    [0.1, 0.6, 0.9, 0.6],
    [0.5, 0.1, 0.5, 0.9],
  ] as const) {
    await tocarNaFoto(page, x1, y1);
    await tocarNaFoto(page, x2, y2);
  }
  const lista = dialogo.getByRole('list', { name: 'Cotas da foto' });
  await expect(lista.getByRole('button')).toHaveCount(3);
  // Cada cota com a sua cor no desenho.
  const cores = await dialogo
    .locator('.marca-linha')
    .evaluateAll((ls) => ls.map((l) => l.getAttribute('stroke')));
  expect(new Set(cores).size).toBe(3);

  // Volta na A pela lista e digita a medida (não só na última).
  await lista.getByRole('button', { name: /^A/ }).click();
  await dialogo.getByRole('textbox', { name: /Medida da cota A/ }).fill('2800');
  await dialogo.getByRole('textbox', { name: /Medida da cota A/ }).press('Enter');
  await expect(lista.getByRole('button', { name: /A 2800/ })).toBeVisible();
  // Apaga a B do meio; a C mantém a cor.
  const corC = cores[2];
  await lista.getByRole('button', { name: /^B/ }).click();
  // Segundo toque logo depois de escolher (achou que não pegou): não apaga.
  await dialogo.getByRole('button', { name: 'Apagar B' }).click();
  await expect(lista.getByRole('button')).toHaveCount(3);
  await page.waitForTimeout(800);
  await dialogo.getByRole('button', { name: 'Apagar B' }).click();
  await expect(lista.getByRole('button')).toHaveCount(2);
  // "Refazer B" devolve no mesmo lugar (A, B, C), mesmo depois do "Concluir".
  await dialogo.getByRole('button', { name: 'Concluir' }).click();
  await dialogo.getByRole('button', { name: 'Cotas', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Refazer Cota B' }).click();
  await expect(lista.getByRole('button')).toHaveText([/^A/, /^B/, /^C/]);
  await page.waitForTimeout(800);
  await dialogo.getByRole('button', { name: 'Apagar B' }).click();
  await expect(lista.getByRole('button')).toHaveCount(2);
  await expect(dialogo.locator('.marca-linha').nth(1)).toHaveAttribute('stroke', corC!);

  // Tamanho do texto: cada cota tem o seu. Escolhe a A e muda; a C fica como estava.
  const fonteDe = (i: number) =>
    dialogo
      .locator('.marca-texto')
      .nth(i)
      .evaluate((t) => Number(t.getAttribute('font-size')));
  const fonte = () => fonteDe(0);
  const antes = await fonte();
  const corC2 = await fonteDe(1);
  await lista.getByRole('button', { name: /^A/ }).click();
  const tamanho = dialogo.getByRole('group', { name: 'Tamanho do texto' });
  await expect(tamanho.getByRole('button', { name: 'M' })).toHaveAttribute('aria-pressed', 'true');
  await tamanho.getByRole('button', { name: 'G' }).click();
  expect(await fonte()).toBeGreaterThan(antes);
  await tamanho.getByRole('button', { name: 'P' }).click();
  expect(await fonte()).toBeLessThan(antes);
  expect(await fonteDe(1)).toBe(corC2);
  // Voltar na C mostra o tamanho dela (M), não o da A.
  await lista.getByRole('button', { name: /^C/ }).click();
  await expect(tamanho.getByRole('button', { name: 'M' })).toHaveAttribute('aria-pressed', 'true');
  // Na tela, mesmo o P fica com pelo menos 12 px.
  const naTela = await dialogo
    .locator('.marca-texto')
    .first()
    .evaluate((t) => (t as SVGTextElement).getBoundingClientRect().height);
  expect(naTela).toBeGreaterThanOrEqual(12);
  await page.screenshot({ path: 'test-results/cotas-lista-360.png' });
  await dialogo.getByRole('button', { name: 'Concluir' }).click();
  // Fora do modo de marcar, a lista continua visível.
  await expect(lista.getByRole('button', { name: /A 2800/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/cotas-lista-ver-360.png' });
  await dialogo.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByText('Salvo no aparelho', { exact: true })).toBeVisible();

  // Reabre: o tamanho P da A e a lista ficaram gravados.
  await page.close();
  const p2 = await reabrir(context);
  await cartao(p2, 'TAPETE').getByRole('button', { name: 'Ampliar foto 1 de 1' }).click();
  const d2 = p2.getByRole('dialog');
  await expect(d2.getByRole('list', { name: 'Cotas da foto' }).getByRole('button')).toHaveCount(2);
  expect(
    await d2
      .locator('.marca-texto')
      .first()
      .evaluate((t) => Number(t.getAttribute('font-size'))),
  ).toBeLessThan(antes);
});

/** Arrasta o dedo na foto passando pelos pontos (frações da imagem). */
async function arrastarNaFoto(page: Page, pontos: readonly (readonly [number, number])[]) {
  const img = page.locator('dialog .foto-grande');
  const caixa = (await img.boundingBox())!;
  const [nw, nh] = await img.evaluate((el: HTMLImageElement) => [
    el.naturalWidth,
    el.naturalHeight,
  ]);
  const escala = Math.min(caixa.width / nw!, caixa.height / nh!);
  const w = nw! * escala;
  const h = nh! * escala;
  const em = ([x, y]: readonly [number, number]) =>
    [caixa.x + (caixa.width - w) / 2 + x * w, caixa.y + (caixa.height - h) / 2 + y * h] as const;
  await page.mouse.move(...em(pontos[0]!));
  await page.mouse.down();
  for (const p of pontos.slice(1)) await page.mouse.move(...em(p), { steps: 6 });
  await page.mouse.up();
}

test('desenhos: seta com texto, círculo com detalhe ampliado e traço livre; vão no .zip', async ({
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
  await dialogo.getByRole('button', { name: 'Marcar' }).click();
  const ferramenta = dialogo.getByRole('group', { name: 'Ferramenta' });
  const lista = dialogo.getByRole('list', { name: 'Cotas da foto' });

  // Uma cota, para ver que convivem.
  await tocarNaFoto(page, 0.1, 0.9);
  await tocarNaFoto(page, 0.6, 0.9);

  // Seta: primeiro onde aponta, depois de onde sai; texto curto.
  await ferramenta.getByRole('button', { name: 'Seta' }).click();
  await expect(dialogo.getByText('Toque onde a seta aponta.')).toBeVisible();
  await tocarNaFoto(page, 0.4, 0.4);
  await expect(dialogo.getByText('Toque de onde a seta sai.')).toBeVisible();
  await tocarNaFoto(page, 0.15, 0.15);
  await dialogo.getByRole('textbox', { name: /Texto: seta 1/ }).fill('trinca');
  await dialogo.getByRole('textbox', { name: /Texto: seta 1/ }).press('Enter');
  await expect(dialogo.locator('.marca-cabeca')).toHaveCount(1);
  await expect(dialogo.locator('.marca-texto', { hasText: 'trinca' })).toBeVisible();

  // Círculo: centro e borda; detalhe 2× no canto mais longe, depois troca de canto.
  await ferramenta.getByRole('button', { name: 'Círculo' }).click();
  await tocarNaFoto(page, 0.75, 0.3);
  await tocarNaFoto(page, 0.8, 0.3);
  await expect(dialogo.locator('.marca-detalhe')).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Detalhe ampliado 2 vezes' }).click();
  const detalhe = dialogo.locator('.marca-detalhe');
  await expect(detalhe).toHaveCount(1);
  await expect(detalhe.locator('image')).toHaveCount(1);
  // Círculo em cima à direita: o detalhe vai para embaixo à esquerda.
  await expect(dialogo.getByRole('button', { name: /Detalhe embaixo à esquerda/ })).toBeVisible();
  const raio = async () => Number(await detalhe.locator('circle').last().getAttribute('r'));
  const raio2 = await raio();
  await dialogo.getByRole('button', { name: /Detalhe embaixo à esquerda/ }).click();
  await expect(dialogo.getByRole('button', { name: /Detalhe em cima à esquerda/ })).toBeVisible();
  await dialogo.getByRole('button', { name: 'Detalhe ampliado 3 vezes' }).click();
  expect(await raio()).toBeGreaterThan(raio2);

  // Traço livre: arrasta o dedo.
  await ferramenta.getByRole('button', { name: 'Traço' }).click();
  await expect(dialogo.getByText('Arraste o dedo na foto para desenhar.')).toBeVisible();
  await arrastarNaFoto(page, [
    [0.3, 0.6],
    [0.4, 0.7],
    [0.5, 0.6],
    [0.6, 0.7],
  ]);
  await expect(dialogo.locator('polyline.marca-linha')).toHaveCount(1);
  // Um toque só não vira traço.
  await tocarNaFoto(page, 0.9, 0.9);
  await expect(dialogo.locator('polyline.marca-linha')).toHaveCount(1);
  // Roçada curta (luva) também não.
  await arrastarNaFoto(page, [
    [0.9, 0.9],
    [0.905, 0.9],
  ]);
  await expect(dialogo.locator('polyline.marca-linha')).toHaveCount(1);
  // P/M/G muda a espessura do traço escolhido.
  const espessura = () =>
    dialogo.locator('polyline.marca-linha').evaluate((l) => Number(l.getAttribute('stroke-width')));
  const fino = await espessura();
  await dialogo
    .getByRole('group', { name: 'Tamanho do texto' })
    .getByRole('button', { name: 'G' })
    .click();
  expect(await espessura()).toBeGreaterThan(fino);
  // Ampliada, no Traço: "Mover" deixa rolar a foto em vez de desenhar.
  await dialogo.getByRole('button', { name: 'Ampliar' }).click();
  await dialogo.getByRole('button', { name: 'Mover' }).click();
  await expect(dialogo.getByText('Arraste para mover a foto.')).toBeVisible();
  await expect(dialogo.locator('.foto-grande--tracando')).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Inteira' }).click();

  await expect(lista.getByRole('button')).toHaveText([
    /^A/,
    /^Seta 1.*trinca/,
    /^Círculo 2/,
    /^Traço 3/,
  ]);
  await page.screenshot({ path: 'test-results/desenhos-360.png' });
  // Desfazer tira o traço; Refazer devolve.
  await dialogo.getByRole('button', { name: /^Desfazer/ }).click();
  await expect(dialogo.locator('polyline.marca-linha')).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Refazer Traço 3' }).click();
  await expect(dialogo.locator('polyline.marca-linha')).toHaveCount(1);

  await dialogo.getByRole('button', { name: 'Concluir' }).click();
  await dialogo.getByRole('button', { name: 'Fechar' }).click();
  await expect(tapete.getByText('1 cota · 3 desenhos')).toBeVisible();
  await expect(page.getByText('Salvo no aparelho', { exact: true })).toBeVisible();

  // Fecha à força e reabre offline: tudo lá.
  await page.close();
  const p2 = await reabrir(context);
  await expect(cartao(p2, 'TAPETE').getByText('1 cota · 3 desenhos')).toBeVisible();
  await cartao(p2, 'TAPETE').getByRole('button', { name: 'Ampliar foto 1 de 1' }).click();
  const d2 = p2.getByRole('dialog');
  await expect(d2.locator('.marca-detalhe')).toHaveCount(1);
  await expect(d2.locator('polyline.marca-linha')).toHaveCount(1);
  await expect(d2.locator('.marca-texto', { hasText: 'trinca' })).toBeVisible();
  await p2.screenshot({ path: 'test-results/desenhos-ver-360.png' });
  await d2.getByRole('button', { name: 'Fechar' }).click();

  // .zip: a cópia desenhada sai (com o detalhe, sem erro de canvas).
  await p2.getByRole('link', { name: 'Lista', exact: true }).click();
  await p2.getByRole('link', { name: /Último backup|Nenhum backup/ }).click();
  await p2.getByRole('button', { name: 'Preparar fotos' }).click();
  const download = p2.waitForEvent('download');
  await p2
    .locator('section', { hasText: 'Fotos (.zip)' })
    .getByRole('link', { name: 'Baixar', exact: true })
    .click();
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  const cotas = await zip.file('XA-TC-01_TAPETE_1_COTAS.jpg')!.async('uint8array');
  expect(cotas[0]).toBe(0xff);
  writeFileSync('test-results/desenhos-COTAS.jpg', cotas);
});
