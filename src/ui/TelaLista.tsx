import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo } from 'preact/hooks';
import { filtrarEquipamentos } from '../dominio/busca.ts';
import {
  contarPorFiltro,
  FILTROS_ESTADO,
  passaNoFiltro,
  resumoDoEquipamento,
  semResultado,
  type FiltroEstado,
  type ResumoEquipamento,
} from '../dominio/estado.ts';
import { percentual } from '../dominio/progresso.ts';
import type { Dados } from '../db/repositorio.ts';
import { useDados } from './dados.tsx';
import { rotas } from './rota.ts';
import { EstadoDoAparelho, type StatusAparelho } from './EstadoDoAparelho.tsx';
import { Topo } from './Topo.tsx';
import {
  IconeArquivo,
  IconeAviso,
  IconeBuscar,
  IconeCamera,
  IconeDiverge,
  IconeRestaurar,
} from './Icones.tsx';

export interface Filtros {
  termo: string;
  aba: string;
  /** Pendentes, divergem, sem foto, feitos ('' = todos). */
  estado: FiltroEstado;
}

export const SEM_FILTROS: Filtros = { termo: '', aba: '', estado: '' };

const CHAVE_FILTROS = 'filtrosDaLista';

/** Filtros da sessão (sessionStorage pode faltar ou falhar: aí começa sem filtro). */
export function lerFiltros(): Filtros {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(CHAVE_FILTROS) ?? 'null');
    if (v && typeof v === 'object') {
      const f = v as Partial<Filtros>;
      const estado = FILTROS_ESTADO.some((e) => e.id === f.estado) ? f.estado! : '';
      return {
        termo: typeof f.termo === 'string' ? f.termo : '',
        aba: typeof f.aba === 'string' ? f.aba : '',
        estado,
      };
    }
  } catch {
    // sem sessionStorage: segue sem filtro
  }
  return SEM_FILTROS;
}

export function guardarFiltros(f: Filtros): void {
  try {
    sessionStorage.setItem(CHAVE_FILTROS, JSON.stringify(f));
  } catch {
    // sem sessionStorage: o filtro só não sobrevive a recarregar
  }
}

interface Props {
  filtros: Filtros;
  onFiltros: (f: Filtros) => void;
  rodape: ComponentChildren;
  status: StatusAparelho;
}

/** Posição da rolagem ao sair para a ficha — volta no mesmo lugar. */
let rolagemSalva = 0;

export function resumir(dados: Dados): Map<string, ResumoEquipamento> {
  const mapa = new Map<string, ResumoEquipamento>();
  for (const eq of dados.equipamentos) {
    const itens = dados.itensPorEquipamento.get(eq.id) ?? [];
    mapa.set(eq.id, resumoDoEquipamento(eq.id, itens, dados.medicoes, dados.fotosPorAlvo));
  }
  return mapa;
}

export function TelaLista({ filtros, onFiltros, rodape, status }: Props) {
  const { dados, erro } = useDados();
  const pronto = dados !== null;

  useLayoutEffect(() => {
    if (!pronto) return;
    window.scrollTo(0, rolagemSalva);
    return () => {
      rolagemSalva = window.scrollY;
    };
  }, [pronto]);

  const abas = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const e of dados?.equipamentos ?? []) contagem.set(e.aba, (contagem.get(e.aba) ?? 0) + 1);
    return [...contagem];
  }, [dados]);
  const resumos = useMemo(
    () => (dados ? resumir(dados) : new Map<string, ResumoEquipamento>()),
    [dados],
  );
  // Busca e aba primeiro; a contagem de cada botão de estado é sobre esse recorte.
  const recorte = useMemo(
    () => filtrarEquipamentos(dados?.equipamentos ?? [], filtros.termo, filtros.aba),
    [dados, filtros.termo, filtros.aba],
  );
  const porEstado = useMemo(
    () =>
      contarPorFiltro(
        recorte.map((e) => e.id),
        resumos,
      ),
    [recorte, resumos],
  );
  const filtrados = useMemo(
    () => recorte.filter((e) => passaNoFiltro(resumos.get(e.id), filtros.estado)),
    [recorte, resumos, filtros.estado],
  );

  const topo = <Topo titulo={{ curto: 'PCM', completo: 'Levantamento PCM' }} />;
  if (erro) {
    return (
      <>
        {topo}
        <main class="tela">
          <p class="erro">{erro}</p>
        </main>
      </>
    );
  }
  if (!dados) {
    return (
      <>
        {topo}
        <main class="tela">
          <p class="suave">Abrindo dados do aparelho…</p>
        </main>
      </>
    );
  }

  const total = dados.equipamentos.length;
  if (total === 0) {
    return (
      <>
        {topo}
        <main class="tela">
          <EstadoDoAparelho status={status} />
          <section class="cartao vazio">
            <h2>Nenhum PCM neste aparelho</h2>
            <ol class="passos">
              <li>
                <strong>Importe o PCM</strong> (.xls ou .xlsx). Ele fica só neste celular.
              </li>
              <li>
                <strong>Meça</strong>: abra o equipamento, preencha, marque ✓ ou ✗ e tire fotos.
                Tudo grava sozinho, sem internet.
              </li>
              <li>
                <strong>Faça o backup</strong> no fim do dia e envie o PCM atualizado.
              </li>
            </ol>
            <a class="botao botao--grande" href={rotas.importar}>
              <IconeArquivo />
              Importar PCM
            </a>
            <a class="botao botao--secundario botao--largo" href={rotas.importarExemplo}>
              Conhecer com um exemplo
            </a>
            <a class="botao botao--texto" href={rotas.ajuda}>
              O que cada sinal quer dizer
            </a>
            <p class="suave">Trocando de celular? Restaure o backup do outro aparelho.</p>
            <a class="botao botao--secundario botao--largo" href={rotas.restaurar}>
              <IconeRestaurar />
              Restaurar backup
            </a>
          </section>
          {rodape}
        </main>
      </>
    );
  }

  return (
    <>
      {topo}
      <main class="tela">
        <EstadoDoAparelho status={status} dados={dados} />
        <div class="filtros">
          <div class="busca">
            <IconeBuscar />
            <input
              type="search"
              class="campo"
              placeholder="Buscar TAG ou nome"
              aria-label="Buscar equipamento por TAG ou nome"
              value={filtros.termo}
              onInput={(e) => onFiltros({ ...filtros, termo: e.currentTarget.value })}
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="characters"
              spellcheck={false}
              onKeyDown={(e) => {
                // "Buscar" no teclado: fecha o teclado para ver os resultados
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            {filtros.termo && (
              <button
                type="button"
                class="busca-limpar"
                aria-label="Limpar busca"
                onClick={() => onFiltros({ ...filtros, termo: '' })}
              >
                <IconeDiverge />
              </button>
            )}
          </div>
          <select
            class="campo"
            aria-label="Filtrar por aba"
            value={filtros.aba}
            onChange={(e) => onFiltros({ ...filtros, aba: e.currentTarget.value })}
          >
            <option value="">Todas as abas ({total})</option>
            {abas.map(([aba, n]) => (
              <option key={aba} value={aba}>
                {aba} ({n})
              </option>
            ))}
          </select>
          <div class="filtro-estado" role="group" aria-label="Filtrar por estado">
            {FILTROS_ESTADO.map((f) => (
              <button
                key={f.id}
                type="button"
                class="opcao filtro-estado-botao"
                aria-pressed={filtros.estado === f.id}
                onClick={() => onFiltros({ ...filtros, estado: f.id })}
              >
                {f.rotulo}
                <span class="filtro-estado-n">{porEstado[f.id]}</span>
              </button>
            ))}
          </div>
        </div>

        <p class="contagem" aria-live="polite">
          {filtrados.length === total
            ? `${total} equipamentos`
            : `${filtrados.length} de ${total} equipamentos`}
        </p>

        {filtrados.length === 0 ? (
          <div class="cartao vazio">
            <p>
              {filtros.estado && recorte.length > 0
                ? semResultado(filtros.estado)
                : filtros.termo
                  ? `Nada encontrado para “${filtros.termo}”.`
                  : 'Nada encontrado.'}
            </p>
            <button type="button" class="botao" onClick={() => onFiltros(SEM_FILTROS)}>
              Limpar filtros
            </button>
          </div>
        ) : (
          <ul class="lista-eq">
            {filtrados.map((eq) => {
              const r = resumos.get(eq.id);
              const pct = r ? percentual(r.progresso) : 0;
              const diverg = r?.progresso.divergencias ?? 0;
              const fotos = r?.fotos ?? 0;
              return (
                <li key={eq.id}>
                  <a class="eq" href={rotas.equipamento(eq.id)}>
                    <span class="eq-linha1">
                      <span class={eq.tag ? 'eq-tag' : 'eq-tag eq-tag--nome'}>
                        {eq.tag ?? eq.nome}
                      </span>
                      {!filtros.aba && <span class="eq-aba">{eq.aba}</span>}
                    </span>
                    {eq.tag && <span class="eq-nome">{eq.nome}</span>}
                    <span class="eq-linha3">
                      <span class="barra" aria-hidden="true">
                        <span style={{ width: `${pct}%` }} />
                      </span>
                      <span class="eq-pct">{pct}%</span>
                      {fotos > 0 && (
                        <span class="eq-fotos">
                          <IconeCamera />
                          {fotos === 1 ? '1 foto' : `${fotos} fotos`}
                        </span>
                      )}
                      {diverg > 0 && (
                        <span class="eq-diverge">
                          <IconeDiverge />
                          {diverg} diverge
                        </span>
                      )}
                      {(r?.avisos ?? 0) > 0 && (
                        <span class="eq-aviso">
                          <IconeAviso />
                          aviso
                        </span>
                      )}
                      {eq.orfao && <span class="selo selo--alerta">Fora do PCM atual</span>}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {rodape}
      </main>
    </>
  );
}
