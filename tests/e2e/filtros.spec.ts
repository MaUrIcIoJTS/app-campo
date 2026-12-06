import { expect, test, type Page } from '@playwright/test';
import { abrirFicha, esperarServiceWorker, importarFixture, linhas, noItem } from './apoio.ts';

const filtro = (page: Page, nome: string) =>
  page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', {
    name: new RegExp(`^${nome}`),
  });

test('filtro por estado: pendentes, divergem e "Próximo equipamento" só nos filtrados', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await esperarServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await importarFixture(page);

  // Nada medido ainda: nenhum diverge; todos sem foto.
  await expect(filtro(page, 'Todos')).toHaveText(/15$/);
  await expect(filtro(page, 'Divergem')).toHaveText(/0$/);
  await expect(filtro(page, 'Sem foto')).toHaveText(/15$/);
  await filtro(page, 'Divergem').click();
  await expect(filtro(page, 'Divergem')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Nenhum equipamento com divergência aqui.')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(linhas(page)).toHaveCount(15);

  // Um ✗ no XA-TC-01 → aparece em "Divergem".
  await abrirFicha(page, 'XA-TC-01');
  const tapete = await noItem(page, 'TAPETE');
  await tapete.getByRole('textbox', { name: 'Largura' }).fill('640');
  await tapete.getByRole('button', { name: 'Largura: diverge' }).click();
  await page.getByRole('link', { name: 'Lista', exact: true }).click();
  await expect(filtro(page, 'Divergem')).toHaveText(/1$/);
  await filtro(page, 'Divergem').click();
  await expect(linhas(page)).toHaveCount(1);
  await expect(linhas(page).first()).toContainText('XA-TC-01');
  await expect(page.getByText('1 de 15 equipamentos')).toBeVisible();

  // Filtro "Pendentes" segue ligado na ficha: o próximo é o próximo pendente.
  await filtro(page, 'Pendentes').click();
  const n = await linhas(page).count();
  expect(n).toBeGreaterThan(1);
  const segundo = (await linhas(page).nth(1).locator('.eq-tag').textContent())!.trim();
  await linhas(page).first().click();
  await page.getByRole('tab', { name: /^Notas/ }).evaluate((el: HTMLElement) => el.click());
  await expect(page.getByRole('link', { name: /Próximo equipamento/ })).toContainText(`${segundo}`);
  await expect(page.getByRole('link', { name: /Próximo equipamento/ })).toContainText(
    'só pendentes',
  );

  // 360 px: os 5 botões cabem sem rolagem lateral.
  await page.getByRole('link', { name: 'Lista', exact: true }).click();
  const larguras = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(larguras[0]).toBeLessThanOrEqual(larguras[1]!);
  for (const nome of ['Todos', 'Pendentes', 'Divergem', 'Sem foto', 'Feitos']) {
    const caixa = await filtro(page, nome).boundingBox();
    expect(caixa!.height).toBeGreaterThanOrEqual(48);
    const cabe = await filtro(page, nome).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(cabe, `${nome} cabe no botão`).toBe(true);
  }
  await page.screenshot({ path: 'test-results/filtros-360.png' });
});
