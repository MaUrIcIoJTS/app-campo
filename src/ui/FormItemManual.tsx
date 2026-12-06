import { useState } from 'preact/hooks';
import type { ItemDb } from '../db/esquema.ts';
import {
  nomeDoItemManual,
  novoItemManual,
  ordemDoNovo,
  sufixoNovo,
} from '../dominio/itemManual.ts';
import { detectarTipo } from '../dominio/templates/detectar.ts';
import { TEMPLATES } from '../dominio/templates/registro.ts';
import { IconeErro } from './Icones.tsx';
import { useDados } from './dados.tsx';

export interface Props {
  equipamentoId: string;
  itens: readonly ItemDb[];
  /** Depois de gravado: a ficha leva até o cartão do item novo. */
  onCriado: (item: ItemDb) => void;
}

/**
 * Formulário do "Adicionar item" (chunk à parte, ver `AdicionarItem.tsx`): o que o PCM não lista (viga, bocal, interferência). O nome decide os campos
 * pelas mesmas regras do PCM ("MOTOR …" ganha os campos de motor). Só aparece na ficha depois
 * de gravado no disco; se não gravar, o que foi digitado fica no formulário.
 */
export function FormItemManual({
  equipamentoId,
  itens,
  onCriado,
  onFechar,
}: Props & { onFechar: () => void }) {
  const { adicionarItem } = useDados();
  const [nome, setNome] = useState('');
  const [espec, setEspec] = useState('');
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const idNome = `novo-item-${equipamentoId}`;
  const idEspec = `${idNome}-espec`;

  const n = nomeDoItemManual(nome);
  const tipo = n ? detectarTipo(n, espec) : null;

  async function adicionar() {
    if (!n || gravando) return;
    setGravando(true);
    setErro(null);
    try {
      const item = novoItemManual(equipamentoId, n, espec, ordemDoNovo(itens), sufixoNovo());
      await adicionarItem(item);
      onFechar();
      onCriado(item);
    } catch (e) {
      console.error(e);
      setErro('Não consegui salvar o item. Veja se o celular tem espaço e tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <section class="cartao adicionar-item-form" aria-label="Adicionar item">
      <h2 class="guia-subtitulo">Item que não está no PCM</h2>
      <label class="campo-med-rotulo" for={idNome}>
        Nome do item
      </label>
      <input
        id={idNome}
        class="campo"
        type="text"
        autoComplete="off"
        autoCapitalize="characters"
        spellcheck={false}
        enterKeyHint="next"
        placeholder="Ex.: VIGA DE APOIO"
        value={nome}
        onInput={(e) => setNome(e.currentTarget.value)}
      />
      <label class="campo-med-rotulo" for={idEspec}>
        O que medir <span class="unidade">(opcional)</span>
      </label>
      <input
        id={idEspec}
        class="campo"
        type="text"
        autoComplete="off"
        enterKeyHint="done"
        placeholder="Ex.: perfil e cota de topo"
        value={espec}
        onInput={(e) => setEspec(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void adicionar();
        }}
      />
      <p class="dica adicionar-item-tipo" aria-live="polite">
        {tipo ? `Campos: ${TEMPLATES[tipo].nome}` : 'Os campos saem do nome (MOTOR, POLIA…).'}
      </p>
      {erro && (
        <p class="erro" role="alert">
          <IconeErro />
          {erro}
        </p>
      )}
      <div class="adicionar-item-acoes">
        <button
          type="button"
          class="botao botao--secundario"
          disabled={gravando}
          onClick={onFechar}
        >
          Cancelar
        </button>
        <button
          type="button"
          class="botao"
          disabled={!n || gravando}
          onClick={() => void adicionar()}
        >
          {gravando ? 'Salvando…' : 'Adicionar'}
        </button>
      </div>
    </section>
  );
}
