import { useEffect, useState } from 'preact/hooks';
import { termosDoTexto, type Termo } from '../dominio/glossario.ts';
import { IconeAjuda } from './Icones.tsx';

/**
 * "?" ao lado de um rótulo com termo do glossário: o botão fica na linha do rótulo e a
 * explicação abre embaixo, no próprio cartão (sem janela por cima). Sem termo conhecido, não
 * aparece nada. A explicação só entra na página quando abre (a ficha tem dezenas de campos).
 */
export function useAjudaDoTermo(textos: readonly string[], nome: string) {
  const [aberta, setAberta] = useState(false);
  const termos = termosDoTexto(...textos);
  if (termos.length === 0) return { botao: null, conteudo: null };
  return {
    botao: (
      <button
        type="button"
        class="ajuda-termo"
        aria-expanded={aberta}
        aria-label={`O que é: ${nome}`}
        title="O que é"
        onClick={() => setAberta(!aberta)}
      >
        <IconeAjuda />
      </button>
    ),
    conteudo: aberta ? <Definicoes termos={termos} /> : null,
  };
}

// As definições vêm num chunk à parte (fica no precache: abre offline).
let definicoes: Readonly<Record<string, string>> | null = null;

function useDefinicoes() {
  const [d, setD] = useState(definicoes);
  useEffect(() => {
    if (definicoes) return;
    let vivo = true;
    import('../dominio/glossarioDefinicoes.ts')
      .then((m) => {
        definicoes = m.DEFINICOES;
        if (vivo) setD(m.DEFINICOES);
      })
      .catch((e: unknown) => console.error('Glossário não carregou', e));
    return () => {
      vivo = false;
    };
  }, []);
  return d;
}

export function Definicoes({ termos }: { termos: readonly Termo[] }) {
  const d = useDefinicoes();
  return (
    <dl class="glossario" aria-busy={!d}>
      {termos.map((t) => (
        <div key={t.termo}>
          <dt>{t.termo}</dt>
          <dd>{d?.[t.termo] ?? '…'}</dd>
        </div>
      ))}
    </dl>
  );
}
