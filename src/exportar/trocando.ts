/**
 * Troca do PCM "do zero" em andamento: o app fica preso na tela de importar (como fica na de
 * restaurar durante a restauração), para o técnico não medir nada que a troca apagaria e
 * para ver o resultado. Pequeno de propósito: vai no pacote principal.
 */
import { useEffect, useState } from 'preact/hooks';

let trocando = false;
const ouvintes = new Set<(t: boolean) => void>();

export function marcarTrocando(t: boolean): void {
  trocando = t;
  for (const fn of ouvintes) fn(t);
}

export const estaTrocando = () => trocando;

export function useTrocandoDoZero(): boolean {
  const [t, setT] = useState(trocando);
  useEffect(() => {
    ouvintes.add(setT);
    setT(trocando);
    return () => void ouvintes.delete(setT);
  }, []);
  return t;
}
