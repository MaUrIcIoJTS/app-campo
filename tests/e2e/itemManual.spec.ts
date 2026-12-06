import { expect, test } from '@playwright/test';
import { abrirGuia, cartao, fichaOffline, noItem, reabrir } from './apoio.ts';

test('item criado em campo: adiciona, mede "sem acesso", sobrevive a reabrir offline e apaga vazio', async ({
  page,
  context,
}) => {
  await fichaOffline(page, context);
  await abrirGuia(page, 'PCM');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByRole('textbox', { name: 'Nome do item' }).fill('viga de apoio');
  await expect(page.getByText('Campos: Genérico')).toBeVisible();
  await page.getByRole('textbox', { name: /O que medir/ }).fill('perfil e cota de topo');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();

  // Vai para a guia do item ("Outros"), no cartão novo.
  await expect(page.getByRole('tab', { name: /^Outros/ })).toHaveAttribute('aria-selected', 'true');
  const viga = cartao(page, 'VIGA DE APOIO');
  await expect(viga).toBeVisible();
  await expect(viga.getByText('Criado em campo — não está no PCM')).toBeVisible();
  // "Sem acesso" fica atrás do "⋯" (não ocupa uma linha a mais em todo campo).
  await expect(viga.getByRole('button', { name: 'Medido / anotado: sem acesso' })).toHaveCount(0);
  await viga.getByRole('button', { name: 'Medido / anotado: mais opções' }).click();
  await viga.getByRole('button', { name: 'Medido / anotado: sem acesso' }).click();
  await expect(viga.getByRole('textbox', { name: 'Medido / anotado' })).toBeDisabled();
  await expect(viga.getByText('Para apagar este item')).toBeVisible();

  // O nome decide os campos: "MOTOR …" ganha os campos de motor, na guia Acionamento.
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByRole('textbox', { name: 'Nome do item' }).fill('motor do exaustor');
  await expect(page.getByText(/^Campos: Motor/)).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByRole('tab', { name: /^Acionamento/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(cartao(page, 'MOTOR DO EXAUSTOR')).toBeVisible();

  // Fecha e reabre offline: os dois itens e o "sem acesso" estão lá.
  await page.close();
  const p2 = await reabrir(context);
  await abrirGuia(p2, 'Outros');
  const viga2 = cartao(p2, 'VIGA DE APOIO');
  await expect(viga2.getByRole('button', { name: 'Medido / anotado: sem acesso' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Tira o "sem acesso": volta a poder apagar.
  await viga2.getByRole('button', { name: 'Medido / anotado: sem acesso' }).click();
  await viga2.getByRole('button', { name: 'Apagar este item' }).click();
  await viga2.getByRole('button', { name: 'Sim, apagar' }).click();
  await expect(cartao(p2, 'VIGA DE APOIO')).toHaveCount(0);
  await abrirGuia(p2, 'Acionamento');
  await expect(cartao(p2, 'MOTOR DO EXAUSTOR')).toBeVisible();
});

test('campo comum: "Sem acesso" com o campo vazio e "≈ Estimado" com valor', async ({
  page,
  context,
}) => {
  await fichaOffline(page, context);
  const tapete = await noItem(page, 'TAPETE');
  const largura = tapete.getByRole('textbox', { name: 'Largura' });
  await expect(tapete.getByRole('button', { name: 'Largura: sem acesso' })).toHaveCount(0);
  await tapete.getByRole('button', { name: 'Largura: mais opções' }).click();
  await tapete.getByRole('button', { name: 'Largura: sem acesso' }).click();
  await expect(largura).toBeDisabled();
  await expect(tapete.getByRole('button', { name: 'Largura: estimado' })).toHaveCount(0);
  // Enter no campo de cima não para no campo travado.
  await tapete.getByRole('button', { name: 'Largura: sem acesso' }).click();
  await largura.fill('658');
  await tapete.getByRole('button', { name: 'Largura: estimado' }).click();
  await expect(largura).toHaveValue('≈ 658');
  await expect(tapete.getByText('Δ ≈ −2,4 mm')).toBeVisible(); // o estimado dá Δ, com ≈
  // Fechado o "⋯", o "≈ Estimado" marcado continua à vista; os outros campos, sem chip.
  await tapete.getByRole('button', { name: 'Largura: mais opções' }).click();
  await expect(tapete.getByRole('button', { name: 'Largura: estimado' })).toBeVisible();
  await expect(tapete.getByRole('button', { name: 'Lonas: sem acesso' })).toHaveCount(0);
  // Campo de texto com valor não tem "≈ Estimado" (nem o "⋯").
  await tapete.getByRole('textbox', { name: 'Coberturas sup. × inf.' }).fill('3/16 X 1/16');
  await expect(
    tapete.getByRole('button', { name: 'Coberturas sup. × inf.: mais opções' }),
  ).toHaveCount(0);
  // Campo travado é pulado pelo "próximo" do teclado.
  await tapete.getByRole('button', { name: 'Lonas: mais opções' }).click();
  await tapete.getByRole('button', { name: 'Lonas: sem acesso' }).click();
  await largura.focus();
  await largura.press('Enter');
  await expect(tapete.getByRole('textbox', { name: 'Coberturas sup. × inf.' })).toBeFocused();
  await page.screenshot({ path: 'test-results/sem-acesso-360.png', fullPage: false });
});
