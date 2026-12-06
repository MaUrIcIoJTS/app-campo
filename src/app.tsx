import { useEffect, useState } from 'preact/hooks';
import { useRegisterSW } from 'virtual:pwa-register/preact';
import { pedirArmazenamentoPersistente } from './armazenamento.ts';
import { prontoParaRecarregar } from './db/salvamento.ts';
import { ProvedorDados } from './ui/dados.tsx';
import type { StatusAparelho } from './ui/EstadoDoAparelho.tsx';
import { RodapeAparelho } from './ui/RodapeAparelho.tsx';
import { rotas, useRota, voltarPara } from './ui/rota.ts';
import { TelaEquipamento } from './ui/TelaEquipamento.tsx';
import { TelaExportar } from './ui/TelaExportar.tsx';
import { TelaImportar } from './ui/TelaImportar.tsx';
import { useRestaurando } from './exportar/restaurar.ts';
import { useTrocandoDoZero } from './exportar/trocando.ts';
import { procurarAtualizacaoAoVoltar } from './ui/atualizacao.ts';
import { guardarFiltros, lerFiltros, TelaLista, type Filtros } from './ui/TelaLista.tsx';
import { useTema } from './ui/tema.ts';

export function App() {
  const {
    offlineReady: [offlinePronto],
    needRefresh: [temAtualizacao],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registro) => {
      if (registro) procurarAtualizacaoAoVoltar(registro);
    },
  });
  const rota = useRota();
  // Restaurando: só a tela de restaurar (sair e medir agora seria apagado pela restauração).
  const restaurando = useRestaurando();
  // Troca do PCM do zero em andamento: fica na tela de importar (voltar não sai dela).
  const trocando = useTrocandoDoZero();
  const [tema, trocarTema] = useTema();
  // O Android recarrega a página depois da câmera: o filtro da lista volta igual.
  const [filtros, setFiltros] = useState<Filtros>(lerFiltros);
  useEffect(() => guardarFiltros(filtros), [filtros]);
  // Aviso temporário de uma tela: só aparece nela (trocar de tela não leva o aviso junto).
  const [aviso, setAviso] = useState<{ texto: string; tela: string } | null>(null);
  const [avisoAtualizacao, setAvisoAtualizacao] = useState<string | null>(null);
  const [persistente, setPersistente] = useState<boolean | null>(null);
  const [adiouAtualizacao, setAdiouAtualizacao] = useState(false);

  useEffect(() => {
    void pedirArmazenamentoPersistente().then(setPersistente);
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  useEffect(() => {
    if (!avisoAtualizacao) return;
    const t = setTimeout(() => setAvisoAtualizacao(null), 5000);
    return () => clearTimeout(t);
  }, [avisoAtualizacao]);

  const status: StatusAparelho = {
    offline: offlinePronto || !!navigator.serviceWorker?.controller,
    persistente,
  };

  async function atualizar() {
    // Recarregar com medida na fila (ou durante uma importação) perderia dado.
    if (await prontoParaRecarregar()) await updateServiceWorker(true);
    // A resposta aparece na própria barra, perto do dedo que tocou "Atualizar".
    else setAvisoAtualizacao('Ainda salvando medidas. Tente daqui a pouco.');
  }

  const mostrarAtualizacao = temAtualizacao && !adiouAtualizacao;

  return (
    <ProvedorDados>
      {rota.tela === 'importar' || trocando ? (
        <TelaImportar
          exemplo={rota.tela === 'importar' && rota.exemplo}
          onImportado={(mensagem) => {
            setAviso({ texto: mensagem, tela: 'lista' });
            voltarPara(rotas.lista);
          }}
        />
      ) : rota.tela === 'exportar' ? (
        <TelaExportar />
      ) : rota.tela === 'ajuda' && !restaurando ? (
        <AjudaSobDemanda />
      ) : restaurando || rota.tela === 'restaurar' ? (
        <RestaurarSobDemanda />
      ) : rota.tela === 'equipamento' ? (
        <TelaEquipamento
          id={rota.id}
          guia={rota.guia}
          abaFiltrada={filtros.aba}
          estadoFiltrado={filtros.estado}
        />
      ) : (
        <TelaLista
          filtros={filtros}
          onFiltros={setFiltros}
          status={status}
          rodape={<RodapeAparelho status={status} tema={tema} trocarTema={trocarTema} />}
        />
      )}

      {aviso?.tela === rota.tela && !restaurando && (
        // No topo, logo abaixo da barra: nunca cobre os botões do fim da tela.
        <div class="toast" role="status">
          {aviso.texto}
        </div>
      )}

      {mostrarAtualizacao && (
        <div class="barra-atualizacao" role="status">
          <span>{avisoAtualizacao ?? 'Nova versão do app.'}</span>
          <button
            type="button"
            class="botao botao--secundario"
            onClick={() => setAdiouAtualizacao(true)}
          >
            Agora não
          </button>
          <button type="button" class="botao" onClick={() => void atualizar()}>
            Atualizar
          </button>
        </div>
      )}
    </ProvedorDados>
  );
}

// Telas pouco usadas vêm em chunks à parte (ficam no precache: abrem offline). Depois de
// carregadas uma vez, ficam na memória (a de restaurar fica montada durante a restauração).
function sobDemanda<M>(carregar: () => Promise<M>, mostrar: (m: M) => preact.JSX.Element) {
  let carregado: M | null = null;
  return function TelaSobDemanda() {
    const [m, setM] = useState(carregado);
    useEffect(() => {
      if (carregado) return;
      let vivo = true;
      carregar()
        .then((mod) => {
          carregado = mod;
          if (vivo) setM(() => mod);
        })
        .catch((e: unknown) => console.error('Tela não carregou', e));
      return () => {
        vivo = false;
      };
    }, []);
    return m ? mostrar(m) : null;
  };
}

const AjudaSobDemanda = sobDemanda(
  () => import('./ui/TelaAjuda.tsx'),
  (m) => <m.TelaAjuda />,
);
const RestaurarSobDemanda = sobDemanda(
  () => import('./ui/TelaRestaurar.tsx'),
  (m) => <m.TelaRestaurar />,
);
