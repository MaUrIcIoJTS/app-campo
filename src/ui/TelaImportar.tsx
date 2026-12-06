import { useEffect, useRef, useState } from 'preact/hooks';
import type { Pcm } from '../dominio/tipos.ts';
import {
  COPIAS_MANTIDAS,
  DadosMudaramDuranteImportacao,
  gravarImportacao,
  lerCopias,
  previaImportacao,
  type ImportacaoResumo,
  type PreviaImportacao,
} from '../db/repositorio.ts';
import { registrosNoDiario } from '../db/edicao.ts';
import { emOperacaoCritica, filaDeGravacao, semRecarregarDurante } from '../db/salvamento.ts';
import { useDados } from './dados.tsx';
import { rotas } from './rota.ts';
import { Topo } from './Topo.tsx';
import { NOME_DO_EXEMPLO } from '../dominio/nomeDoExemplo.ts';
import { IconeAviso, IconeErro } from './Icones.tsx';

type Previa = {
  etapa: 'previa';
  arquivo: File;
  pcm: Pcm;
  previa: PreviaImportacao;
  id: string;
  /** O PCM atual é o de exemplo (e o novo não): pode descartar o que foi medido nele. */
  doExemplo?: boolean;
};
type Etapa =
  | { etapa: 'escolher' }
  | { etapa: 'lendo'; nome: string }
  | Previa
  | { etapa: 'gravando' }
  | { etapa: 'copiando'; feitas: number; total: number }
  | { etapa: 'erro'; mensagem: string };

const ACEITA =
  '.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const ERRO = {
  pendente:
    'Ainda há medidas ou fotos sendo salvas no aparelho. Espere aparecer “Salvo no aparelho” e tente de novo.',
  app: 'Uma parte do app não carregou. Abra o app uma vez com internet e tente de novo.',
  arquivo: 'Não consegui ler este arquivo. Ele abre no Excel? Tente salvar de novo como .xlsx.',
  vazio: 'Não achei equipamentos nesta planilha. Confira se é o arquivo do PCM.',
  aparelho: 'Não consegui ler os dados do aparelho. Feche e abra o app de novo.',
  gravar: 'Não consegui gravar no aparelho. Nada foi alterado. Verifique o espaço livre.',
  mudou: 'As medidas mudaram enquanto você conferia. Nada foi alterado. Escolha o arquivo de novo.',
};

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function TelaImportar({
  onImportado,
  exemplo = false,
}: {
  onImportado: (mensagem: string) => void;
  /** Veio de "Conhecer com um exemplo": já abre a prévia do PCM de exemplo. */
  exemplo?: boolean;
}) {
  const { dados, recarregar } = useDados();
  const [estado, setEstado] = useState<Etapa>({ etapa: 'escolher' });
  const erro = (mensagem: string) => setEstado({ etapa: 'erro', mensagem });
  const pedidoDescartar = useRef(0);
  const [recalculando, setRecalculando] = useState(false);

  const pediuExemplo = useRef(false);
  useEffect(() => {
    if (!exemplo || pediuExemplo.current) return;
    pediuExemplo.current = true;
    void abrirExemplo();
    // Uma vez só, ao abrir a tela pelo "Conhecer com um exemplo".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exemplo]);

  async function escolheu(input: HTMLInputElement) {
    const arquivo = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    await lerArquivo(arquivo);
  }

  async function abrirExemplo() {
    let arquivo: File;
    try {
      const { arquivoDoExemplo } = await import('../exportar/exemplo.ts');
      arquivo = arquivoDoExemplo();
    } catch (e) {
      console.error(e);
      return erro(ERRO.app);
    }
    await lerArquivo(arquivo);
  }

  async function lerArquivo(arquivo: File) {
    setEstado({ etapa: 'lendo', nome: arquivo.name });

    // Medidas na fila entram no plano; se não gravaram, não dá para importar com segurança.
    // O diário também: a importação remapeia ids e a entrada iria para um id velho. Idem
    // para uma foto ainda gravando (iria para o id velho do item).
    await filaDeGravacao.descarregar();
    if (filaDeGravacao.pendentes() > 0 || registrosNoDiario().length > 0 || emOperacaoCritica())
      return erro(ERRO.pendente);

    let lerPcm: (dados: ArrayBuffer) => Pcm;
    try {
      // SheetJS é pesado: só carrega aqui (e já está no cache offline).
      ({ lerPcm } = await import('../dominio/pcm/parser.ts'));
    } catch (e) {
      console.error(e);
      return erro(ERRO.app);
    }

    let pcm: Pcm;
    try {
      pcm = lerPcm(await arquivo.arrayBuffer());
    } catch (e) {
      console.error(e);
      return erro(ERRO.arquivo);
    }
    if (pcm.abas.every((a) => a.equipamentos.length === 0)) return erro(ERRO.vazio);

    const id = `imp-${Date.now()}`;
    try {
      // Trocando o PCM de exemplo pelo real: a prévia oferece apagar o que foi medido no
      // exemplo, mas desmarcado — apagar foto não tem volta, só com o técnico marcando.
      const doExemplo =
        dados?.importacao?.nomeArquivo === NOME_DO_EXEMPLO && arquivo.name !== NOME_DO_EXEMPLO;
      setEstado({
        etapa: 'previa',
        arquivo,
        pcm,
        previa: await previaImportacao(pcm, id),
        id,
        doExemplo,
      });
    } catch (e) {
      console.error(e);
      erro(ERRO.aparelho);
    }
  }

  async function confirmar(e: Previa) {
    setEstado({ etapa: 'gravando' });
    await filaDeGravacao.descarregar(); // de novo: pode ter chegado edição de outra janela
    if (filaDeGravacao.pendentes() > 0 || registrosNoDiario().length > 0 || emOperacaoCritica())
      return erro(ERRO.pendente);
    const importacao = {
      id: e.id,
      nomeArquivo: e.arquivo.name,
      importadaEm: new Date().toISOString(),
      tamanho: e.arquivo.size,
      abas: e.pcm.abas.map((a) => a.nome),
      arquivo: e.arquivo,
    };
    try {
      if (e.previa.descartarDados) {
        // Do zero: cópia completa (com fotos) e troca, pelo caminho da restauração.
        const { trocarPcmDoZero } = await import('../exportar/trocarDoZero.ts');
        const { copia } = await trocarPcmDoZero(importacao, e.previa, (etapa) => setEstado(etapa));
        await recarregar();
        onImportado(
          `PCM trocado do zero: ${e.previa.plano.resumo.equipamentos} equipamentos.${copia ? ' Cópia do anterior em “Restaurar backup”.' : ''}`,
        );
        return;
      }
      await semRecarregarDurante(() => gravarImportacao(importacao, e.previa));
      await recarregar();
      onImportado(`PCM importado: ${e.previa.plano.resumo.equipamentos} equipamentos.`);
    } catch (falha) {
      console.error(falha);
      erro(
        falha instanceof DadosMudaramDuranteImportacao
          ? ERRO.mudou
          : falha instanceof Error && falha.name === 'ErroAoRestaurar'
            ? falha.message
            : ERRO.gravar,
      );
    }
  }

  return (
    <>
      {/* Gravando ou copiando: sem "voltar" (medir agora poderia ser apagado pela troca). */}
      <Topo
        voltar={
          estado.etapa === 'gravando' || estado.etapa === 'copiando'
            ? undefined
            : { href: rotas.lista, rotulo: 'Lista' }
        }
      />
      <main class="tela">
        <h1 class="titulo-tela">{dados?.importacao ? 'Trocar o PCM' : 'Importar PCM'}</h1>

        {estado.etapa === 'escolher' && (
          <section class="cartao">
            {dados?.importacao ? (
              <p>
                PCM atual: <strong>{dados.importacao.nomeArquivo}</strong>, de{' '}
                {dataCurta(dados.importacao.importadaEm)}. Suas medidas e fotos são mantidas (ou, na
                prévia, você escolhe começar do zero).
              </p>
            ) : (
              <p>Escolha a planilha do PCM (.xls ou .xlsx). Os dados ficam só neste aparelho.</p>
            )}
            <BotaoArquivo onEscolher={escolheu} />
            {!dados?.importacao && (
              <>
                <p class="suave">Sem a planilha agora? Conheça o app com um PCM inventado.</p>
                <button
                  type="button"
                  class="botao botao--secundario botao--largo"
                  onClick={() => void abrirExemplo()}
                >
                  Abrir exemplo
                </button>
              </>
            )}
          </section>
        )}

        {estado.etapa === 'lendo' && (
          <p class="cartao" role="status">
            Lendo “{estado.nome}”…
          </p>
        )}

        {estado.etapa === 'previa' && (
          <Previa
            estado={estado}
            atual={dados?.importacao ?? null}
            onConfirmar={confirmar}
            recalculando={recalculando}
            onDescartar={(descartarDados) => {
              // Só vale a resposta do último toque, e só se a prévia ainda está na tela.
              const n = ++pedidoDescartar.current;
              setRecalculando(true);
              void previaImportacao(estado.pcm, estado.id, { descartarDados })
                .then((previa) => {
                  if (n !== pedidoDescartar.current) return;
                  setEstado((atual) =>
                    atual.etapa === 'previa' && atual.id === estado.id
                      ? { ...atual, previa }
                      : atual,
                  );
                })
                .catch((e: unknown) => {
                  console.error(e);
                  if (n === pedidoDescartar.current) erro(ERRO.aparelho);
                })
                .finally(() => {
                  if (n === pedidoDescartar.current) setRecalculando(false);
                });
            }}
          />
        )}

        {estado.etapa === 'gravando' && (
          <p class="cartao" role="status">
            Gravando no aparelho… não feche o app.
          </p>
        )}

        {estado.etapa === 'copiando' && (
          <p class="cartao" role="status">
            {estado.total > 0
              ? `Guardando cópia do que está no celular… ${estado.feitas} de ${estado.total} fotos. Não feche o app.`
              : 'Guardando cópia do que está no celular… não feche o app.'}
          </p>
        )}

        {estado.etapa === 'erro' && (
          <section class="cartao">
            <p class="erro" role="alert">
              <IconeErro />
              {estado.mensagem}
            </p>
            <BotaoArquivo onEscolher={escolheu} rotulo="Escolher arquivo de novo" />
          </section>
        )}
      </main>
    </>
  );
}

/** Arquivos (e câmera) SEMPRE por <label> + <input>: nunca .click() programático. */
function BotaoArquivo({
  onEscolher,
  rotulo = 'Escolher arquivo do PCM',
}: {
  onEscolher: (input: HTMLInputElement) => void;
  rotulo?: string;
}) {
  return (
    <label class="botao botao--grande">
      <input
        type="file"
        accept={ACEITA}
        class="oculto"
        onChange={(e) => void onEscolher(e.currentTarget)}
      />
      {rotulo}
    </label>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Para a troca do zero: quanto a cópia deve ocupar (o que o app usa hoje, pelo navegador) e
 * qual cópia antiga sai (o app guarda só `COPIAS_MANTIDAS`). Sem estimativa: só não mostra.
 */
function useEspacoDaCopia(ativo: boolean): { mb: number | null; sai: string | null } | null {
  const [r, setR] = useState<{ mb: number | null; sai: string | null } | null>(null);
  useEffect(() => {
    if (!ativo) return setR(null);
    let vivo = true;
    void (async () => {
      let mb: number | null = null;
      try {
        const uso = (await navigator.storage?.estimate?.())?.usage;
        if (typeof uso === 'number' && uso > 0) mb = Math.max(1, Math.round(uso / 1_048_576));
      } catch {
        // sem estimativa
      }
      let sai: string | null = null;
      try {
        const copias = await lerCopias(); // da mais nova para a mais velha
        if (copias.length >= COPIAS_MANTIDAS) sai = copias.at(-1)!.criadaEm;
      } catch {
        // sem cópias legíveis: nada a avisar
      }
      if (vivo) setR({ mb, sai });
    })();
    return () => {
      vivo = false;
    };
  }, [ativo]);
  return r;
}

function Previa({
  estado,
  atual,
  recalculando,
  onConfirmar,
  onDescartar,
}: {
  estado: Previa;
  atual: ImportacaoResumo | null;
  recalculando: boolean;
  onConfirmar: (e: Previa) => void;
  onDescartar: (descartar: boolean) => void;
}) {
  const { pcm, previa, arquivo } = estado;
  const { existentes, plano } = previa;
  const { resumo } = plano;
  const temDados = existentes.medicoes + existentes.fotos + existentes.notas > 0;
  const doZero = !!previa.descartarDados;
  // A caixa responde na hora; o resto da prévia (e o botão) segue `doZero` quando recalcula.
  const [marcado, setMarcado] = useState(doZero);
  const [confirmandoZero, setConfirmandoZero] = useState(false);
  const espaco = useEspacoDaCopia(doZero);
  const oQueApaga = `${plural(existentes.medicoes, 'item medido', 'itens medidos')}, ${plural(existentes.fotos, 'foto', 'fotos')} e ${plural(existentes.notas, 'observação', 'observações')}`;
  const avisos = [
    ...pcm.abas.flatMap((a) => a.avisos.map((t) => `${a.nome}: ${t}`)),
    ...(pcm.avisos ?? []),
  ];
  const comPlano = pcm.abas.reduce(
    (s, a) => s + a.equipamentos.reduce((t, e) => t + e.itens.filter((i) => i.campos).length, 0),
    0,
  );
  const orfaos = [
    resumo.orfaosItens > 0 && plural(resumo.orfaosItens, 'item', 'itens'),
    resumo.orfaosEquipamentos > 0 &&
      plural(resumo.orfaosEquipamentos, 'equipamento', 'equipamentos'),
  ].filter(Boolean);

  return (
    <section class="cartao">
      {atual && (
        <p class="previa-troca">
          Trocar <strong>{atual.nomeArquivo}</strong> ({dataCurta(atual.importadaEm)}) por:
        </p>
      )}
      <h2 class="previa-titulo">{arquivo.name}</h2>
      <table class="tabela">
        <thead>
          <tr>
            <th>Aba</th>
            <th>Equip.</th>
            <th>Itens</th>
          </tr>
        </thead>
        <tbody>
          {pcm.abas.map((a) => (
            <tr key={a.nome}>
              <td>{a.nome}</td>
              <td>{a.equipamentos.length}</td>
              <td>
                {a.equipamentos.reduce(
                  (s, e) => s + e.itens.filter((i) => i.origem === 'pcm').length,
                  0,
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {comPlano > 0 && (
        <p class="previa-plano">
          Plano de levantamento:{' '}
          {plural(comPlano, 'item com campos próprios', 'itens com campos próprios')}.
        </p>
      )}

      {avisos.length > 0 && (
        <div class="aviso aviso--bloco">
          <strong>
            <IconeAviso />
            Atenção na leitura:
          </strong>
          <ul>
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      {temDados && (
        <label class="aviso aviso--bloco previa-exemplo">
          <input
            type="checkbox"
            checked={marcado}
            onChange={(e) => {
              setMarcado(e.currentTarget.checked);
              setConfirmandoZero(false);
              onDescartar(e.currentTarget.checked);
            }}
          />
          <span>
            <strong>
              {estado.doExemplo
                ? 'Apagar o que medi e fotografei no exemplo'
                : 'Começar do zero: apagar as medidas, fotos e observações do PCM anterior'}
            </strong>{' '}
            ({oQueApaga}).{' '}
            {doZero
              ? 'Antes de apagar, o app guarda uma cópia completa, com as fotos, em “Restaurar backup”.'
              : 'Desmarcado, tudo continua no aparelho.'}
          </span>
        </label>
      )}

      {doZero && espaco && (espaco.mb !== null || espaco.sai) && (
        <div class="aviso aviso--bloco">
          {espaco.mb !== null && (
            <p>A cópia ocupa cerca de {espaco.mb} MB no celular até você apagá-la.</p>
          )}
          {espaco.sai && (
            <p>
              <strong>O app guarda só {COPIAS_MANTIDAS} cópias:</strong> a de{' '}
              {dataCurta(espaco.sai)} vai ser apagada. Se precisar dela,{' '}
              <a href={rotas.restaurar}>baixe antes em “Restaurar backup”</a>.
            </p>
          )}
        </div>
      )}

      {temDados && !previa.descartarDados && (
        <div class="aviso aviso--bloco">
          <p>
            Este aparelho tem {plural(existentes.medicoes, 'item medido', 'itens medidos')},{' '}
            {plural(existentes.fotos, 'foto', 'fotos')} e{' '}
            {plural(existentes.notas, 'observação de equipamento', 'observações de equipamento')}.{' '}
            <strong>Nada será apagado.</strong>
          </p>
          {resumo.remapeados > 0 && (
            <p>
              {plural(resumo.remapeados, 'registro mudou', 'registros mudaram')} de linha no PCM
              novo; as medidas vão junto.
            </p>
          )}
          {orfaos.length > 0 && (
            <p>
              {orfaos.join(' e ')} com medidas não estão no PCM novo: ficam como “Fora do PCM
              atual”.
            </p>
          )}
        </div>
      )}

      {confirmandoZero && doZero ? (
        // "Não, manter" no lugar do botão: um segundo toque no mesmo lugar não apaga nada.
        <div class="acoes acoes--pilha" role="group" aria-label="Confirmar a troca do zero">
          <button
            type="button"
            class="botao botao--grande botao--secundario"
            onClick={() => setConfirmandoZero(false)}
          >
            Não, manter as medidas
          </button>
          <p class="aviso aviso--bloco aviso--perigo">
            Apagar {oQueApaga} deste celular e trocar o PCM? Fica uma cópia em “Restaurar backup”.
          </p>
          <button
            type="button"
            class="botao botao--perigo"
            disabled={recalculando}
            onClick={() => onConfirmar(estado)}
          >
            Sim, apagar e trocar
          </button>
        </div>
      ) : (
        <div class="acoes acoes--pilha">
          <button
            type="button"
            class="botao botao--grande"
            disabled={recalculando}
            onClick={() => (doZero ? setConfirmandoZero(true) : onConfirmar(estado))}
          >
            {doZero ? 'Trocar do zero' : atual ? 'Trocar o PCM' : 'Importar'} (
            {plural(resumo.equipamentos, 'equipamento', 'equipamentos')})
          </button>
          <a class="botao botao--secundario" href={rotas.lista}>
            Cancelar
          </a>
        </div>
      )}
    </section>
  );
}
