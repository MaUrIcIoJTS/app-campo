import { describe, expect, it } from 'vitest';
import { GLOSSARIO, termosDoTexto } from '../../src/dominio/glossario.ts';
import { DEFINICOES } from '../../src/dominio/glossarioDefinicoes.ts';
import { TEMPLATES } from '../../src/dominio/templates/registro.ts';

const nomes = (...t: string[]) => termosDoTexto(...t).map((x) => x.termo);

describe('glossário', () => {
  it('acha o termo no rótulo, sem acento e em qualquer caixa', () => {
    expect(nomes('Centro a centro LD')).toEqual(['LD / LE', 'Centro a centro']);
    expect(nomes('D — fresado')).toEqual(['Fresado']);
    expect(nomes('ROLETE DE CARGA')).toEqual(['Rolete de carga / de retorno']);
    expect(nomes('Redução')).toEqual(['Redução']);
  });

  it('não acha nada em rótulo comum', () => {
    expect(nomes('Largura')).toEqual([]);
    expect(nomes('Quantidade')).toEqual([]);
    expect(nomes('Modelo / medida principal')).toEqual([]);
    expect(nomes('Leitura do ponteiro')).toEqual([]); // "LE" só como palavra
  });

  it('todo termo tem definição, e curta (lida ao sol)', () => {
    for (const t of GLOSSARIO) {
      const d = DEFINICOES[t.termo];
      expect(d, t.termo).toBeTruthy();
      expect(d!.length, t.termo).toBeLessThanOrEqual(140);
    }
    expect(Object.keys(DEFINICOES)).toHaveLength(GLOSSARIO.length);
  });

  it('nenhum rótulo de campo ganha mais de 2 explicações', () => {
    for (const tpl of Object.values(TEMPLATES))
      for (const c of tpl.campos)
        expect(termosDoTexto(c.rotulo).length, c.rotulo).toBeLessThanOrEqual(2);
  });
});
