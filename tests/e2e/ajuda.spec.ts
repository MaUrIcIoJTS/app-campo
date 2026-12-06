import { expect, test } from '@playwright/test';
import { fichaOffline, linhas, noItem } from './apoio.ts';

test('"?" no campo explica o termo; tela de Ajuda com legenda e glossário, offline e em 360 px', async ({
  page,
  context,
}) => {
  await fichaOffline(page, context);
  const tapete = await noItem(page, 'TAPETE');
  const ajuda = tapete.getByRole('button', { name: 'O que é: Centro a centro LD' });
  await ajuda.click();
  await expect(
    tapete.locator('.glossario').getByText(/olhando no sentido em que o material anda/),
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/ajuda-campo-360.png' });

  await page.getByRole('link', { name: 'Lista', exact: true }).click();
  await expect(linhas(page)).toHaveCount(15);
  await page.getByRole('link', { name: 'Ajuda e legenda' }).click();
  await expect(page.getByRole('heading', { name: 'O que cada sinal quer dizer' })).toBeVisible();
  await expect(
    page.getByText('A peça não existe neste equipamento. Conta como feito.'),
  ).toBeVisible();
  await expect(page.getByText('Fresado', { exact: true })).toBeVisible();
  const [rolagem, largura] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(rolagem).toBeLessThanOrEqual(largura!);
  await page.screenshot({ path: 'test-results/ajuda-360.png', fullPage: true });
});
