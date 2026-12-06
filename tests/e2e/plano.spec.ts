import { expect, test } from '@playwright/test';
import { abrirFicha, abrirGuia, cartao, esperarServiceWorker, linhas } from './apoio.ts';

test('exemplo offline com plano de levantamento: campos tipados, opções e aviso de faixa', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await esperarServiceWorker(page);
  await context.setOffline(true);
  await page.reload();

  // Aparelho vazio: os 3 passos e "Conhecer com um exemplo".
  await expect(page.getByText('Importe o PCM')).toBeVisible();
  await page.getByRole('link', { name: 'Conhecer com um exemplo' }).click();
  await expect(page.getByRole('heading', { name: 'exemplo-levantamento.xlsx' })).toBeVisible();
  await expect(page.getByText('Plano de levantamento: 4 itens com campos próprios.')).toBeVisible();
  await page.getByRole('button', { name: 'Importar (4 equipamentos)' }).click();
  await expect(linhas(page)).toHaveCount(4);

  await abrirFicha(page, 'XB-DT-01');
  await abrirGuia(page, 'Outros');
  const trecho = cartao(page, 'TRECHO 1');
  await expect(trecho.getByText('Plano de levantamento')).toBeVisible();
  const comprimento = trecho.getByRole('textbox', { name: 'Comprimento (mm)' });
  await comprimento.fill('42000');
  await expect(trecho.getByText(/Comprimento: 42000 mm fora do esperado/)).toBeVisible();
  await comprimento.fill('4200');
  await expect(trecho.getByText(/fora do esperado/)).toHaveCount(0);
  await trecho.getByRole('button', { name: 'Desce', exact: true }).click();
  await trecho.getByRole('textbox', { name: 'Ângulo (°)' }).fill('45');
  await expect(trecho.locator('.item-estado')).toHaveText(/3\/3 feito/);
  await page.screenshot({ path: 'test-results/plano-360.png' });
});
