import { useEffect, useState } from 'preact/hooks';
import { IconeMais } from './Icones.tsx';
import type { Props } from './FormItemManual.tsx';

// O formulário vem num chunk à parte (fica no precache: abre offline).
type ModuloForm = typeof import('./FormItemManual.tsx');
let carregado: ModuloForm | null = null;

/**
 * "Adicionar item": o que o PCM não lista (viga, bocal, interferência). O botão abre o
 * formulário; o item só aparece na ficha depois de gravado no disco.
 */
export function AdicionarItem(props: Props) {
  const [aberto, setAberto] = useState(false);
  const [modulo, setModulo] = useState(carregado);
  useEffect(() => {
    if (!aberto || carregado) return;
    let vivo = true;
    import('./FormItemManual.tsx')
      .then((m) => {
        carregado = m;
        if (vivo) setModulo(m);
      })
      .catch((e: unknown) => console.error('Formulário não carregou', e));
    return () => {
      vivo = false;
    };
  }, [aberto]);

  if (aberto && modulo)
    return <modulo.FormItemManual {...props} onFechar={() => setAberto(false)} />;
  return (
    <button
      type="button"
      class="botao botao--secundario botao--largo adicionar-item"
      disabled={aberto}
      onClick={() => setAberto(true)}
    >
      <IconeMais />
      Adicionar item
    </button>
  );
}
