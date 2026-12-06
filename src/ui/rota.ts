import { useEffect, useState } from 'preact/hooks';

/** Rotas por hash: funcionam offline e no subcaminho do GitHub Pages sem config de servidor. */
export type Rota =
  | { tela: 'lista' }
  | { tela: 'importar'; exemplo?: boolean }
  | { tela: 'exportar' }
  | { tela: 'restaurar' }
  | { tela: 'ajuda' }
  | { tela: 'equipamento'; id: string; guia?: string };

export function lerRota(hash: string): Rota {
  const [, tela, param] = hash.replace(/^#\/?/, '').match(/^([^/]*)\/?(.*)$/) ?? [];
  if (tela === 'importar')
    return param === 'exemplo' ? { tela: 'importar', exemplo: true } : { tela: 'importar' };
  if (tela === 'ajuda') return { tela: 'ajuda' };
  if (tela === 'exportar') return { tela: 'exportar' };
  if (tela === 'restaurar') return { tela: 'restaurar' };
  if (tela === 'equipamento' && param) {
    // O id vem codificado (sem "/"); depois dele, a guia aberta (Correia, Tambores…).
    const [id = '', guia] = param.split('/');
    return guia
      ? { tela: 'equipamento', id: decodeURIComponent(id), guia }
      : { tela: 'equipamento', id: decodeURIComponent(id) };
  }
  return { tela: 'lista' };
}

export const rotas = {
  lista: '#/',
  importar: '#/importar',
  /** Importa o PCM de exemplo (inventado) para conhecer o app. */
  importarExemplo: '#/importar/exemplo',
  ajuda: '#/ajuda',
  exportar: '#/exportar',
  restaurar: '#/restaurar',
  equipamento: (id: string, guia?: string) =>
    `#/equipamento/${encodeURIComponent(id)}${guia ? `/${guia}` : ''}`,
};

export function irPara(hash: string): void {
  if (location.hash !== hash) location.hash = hash;
}

// Histórico: lembra de onde viemos para "voltar" sem empilhar entradas novas.
let hashAnterior: string | null = null;
let hashAtual = typeof location === 'undefined' ? '' : location.hash;
let substituindo = false;
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (!substituindo) hashAnterior = hashAtual;
    substituindo = false;
    hashAtual = location.hash;
  });
}

/**
 * Troca a tela atual por outra no mesmo nível (ficha → próxima ficha) sem empilhar histórico:
 * "voltar" continua indo para onde iria antes (a lista).
 */
export function substituirPor(hash: string): void {
  if (location.hash === hash) return;
  substituindo = true;
  location.replace(hash);
}
const mesmaRota = (a: string, b: string) =>
  JSON.stringify(lerRota(a)) === JSON.stringify(lerRota(b));

/**
 * Volta para `destino`. Se viemos de lá, usa history.back() (o "voltar" do Android continua
 * coerente); senão substitui a entrada atual em vez de empilhar outra.
 */
export function voltarPara(destino: string): void {
  if (hashAnterior !== null && mesmaRota(hashAnterior, destino)) history.back();
  else location.replace(destino);
}

export function useRota(): Rota {
  const [rota, setRota] = useState(() => lerRota(location.hash));
  useEffect(() => {
    const mudou = () => setRota(lerRota(location.hash));
    window.addEventListener('hashchange', mudou);
    return () => window.removeEventListener('hashchange', mudou);
  }, []);
  return rota;
}
