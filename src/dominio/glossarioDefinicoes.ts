/**
 * Definições do glossário (`glossario.ts`), uma ideia por definição, curta (lida ao sol, de
 * luva). Fica num chunk à parte: carrega ao abrir um "?" ou a Ajuda (está no precache).
 */
export const DEFINICOES: Readonly<Record<string, string>> = {
  PCM: 'Programa de Controle e Manutenção: a planilha do cliente com os equipamentos e o que inspecionar.',
  TAG: 'Código do equipamento na fábrica, como XA-TC-04 (área, tipo, número).',
  'Δ (delta)': 'Diferença medido − PCM. Positivo: medida maior que a do PCM.',
  'Confere / Diverge':
    '✓ quando a medida bate com o PCM; ✗ quando não bate. Você decide, campo por campo.',
  'LD / LE': 'Lado direito / lado esquerdo, olhando no sentido em que o material anda.',
  'Centro a centro':
    'Distância entre os centros dos eixos dos tambores. LD diferente de LE indica desalinhamento ou esticador desigual.',
  Tapete: 'A correia transportadora (a "lona"). No PCM vem a largura em polegadas.',
  Lonas: 'Camadas de tecido dentro do tapete: "2 LONAS", "EP1000/4" = 4 lonas.',
  Coberturas: 'Borracha de cima × de baixo do tapete, em polegadas (ex.: 3/16 × 1/16).',
  'Tambor de tração / de retorno':
    'Tração (cabeça) é o tambor movido pelo redutor. Retorno (cauda) fica na outra ponta, em geral com o esticador.',
  'Rolete de carga / de retorno':
    'De carga: os de cima, que seguram a correia cheia (em geral 3, em calha). De retorno: o rolo único de baixo.',
  Fresado:
    'Faces planas na ponta do eixo do rolete, que encaixam no suporte. Mede-se de face a face.',
  Mancal: 'Caixa que segura o rolamento e apoia o eixo. SNA = bipartido de pedestal.',
  'Bucha H / HE':
    'Bucha cônica que prende o rolamento no eixo. H = eixo em mm; HE = eixo em polegadas.',
  Gornes: 'Canais da polia para correia em V: "2 GORNES B" = 2 canais de perfil B.',
  'Correia em V': 'Perfil + comprimento: A50, B 50, C165 (estreitas: SPA, SPB…).',
  Redução: '1:30 = 30 voltas do motor para 1 volta na saída do redutor.',
  'Eixo vazado / maciço':
    'Vazado: o eixo do tambor entra dentro do redutor. Maciço: o redutor tem ponta de eixo e acoplamento.',
  Chaveta: 'Peça que trava polia ou acoplamento no eixo. Anote largura × altura (ex.: 14 × 9).',
  Perímetro: 'Trena em volta do corpo. O app calcula o Ø = perímetro ÷ π.',
  Croqui: 'Desenho do corpo do equipamento com as cotas por letra (A, B, C…).',
};
