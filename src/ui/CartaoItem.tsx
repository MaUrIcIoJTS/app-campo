import { Fragment } from 'preact';
import type { ItemDb, Medicao } from '../db/esquema.ts';
import {
  avisosDoItem,
  comConferencia,
  comObservacao,
  comValor,
  itemDiverge,
  valorPcm,
} from '../dominio/medicao.ts';
import { progressoItem } from '../dominio/progresso.ts';
import { templateDoItem, type IdDesenho } from '../dominio/templates/registro.ts';
import { chavePerimetro } from '../dominio/croqui.ts';
import { useAjudaDoTermo } from './Ajuda.tsx';
import { CampoCroqui } from './CampoCroqui.tsx';
import { CampoMedicao } from './CampoMedicao.tsx';
import { DesenhosDoItem } from './DesenhosDoItem.tsx';
import { irAoProximoCampo } from './foco.ts';
import { FotosDoAlvo } from './FotosDoAlvo.tsx';
import { secaoDe, useEstadoFotos } from './fotos.ts';
import { useDados } from './dados.tsx';
import { medicaoVazia } from '../dominio/itemManual.ts';
import { ItemComDados } from '../db/repositorio.ts';
import { useState } from 'preact/hooks';
import {
  IconeApagar,
  IconeAviso,
  IconeConfere,
  IconeDiverge,
  IconeErro,
  IconeSetaBaixo,
} from './Icones.tsx';

export const idDoCartao = (itemId: string) => `item-${itemId}`;

type EstadoDoItem = ReturnType<typeof estadoDoItem>;

/** Selo do item (no cartão e no índice): diverge, aviso, feito ou "3/7". */
export function estadoDoItem(item: ItemDb, medicao: Medicao | undefined) {
  const p = progressoItem(item, medicao);
  const contagem = `${p.preenchidos}/${p.total}`;
  if (itemDiverge(item, medicao)) return { texto: 'Diverge', classe: 'item-estado--diverge' };
  if (avisosDoItem(item, medicao).length > 0)
    return { texto: contagem, classe: 'item-estado--aviso' };
  if (p.preenchidos === p.total) return { texto: `${contagem} feito`, classe: 'item-estado--ok' };
  return { texto: contagem, classe: '' };
}

/**
 * O selo com o ícone do estado. "Diverge" e "feito" se leem pelo texto; o aviso ("3/7") se
 * distingue do neutro pelo triângulo e pelo âmbar (nunca só pela cor).
 */
export function SeloDoItem({ estado }: { estado: EstadoDoItem }) {
  return (
    <span class={`item-estado ${estado.classe}`}>
      {estado.classe === 'item-estado--diverge' && <IconeDiverge />}
      {estado.classe === 'item-estado--aviso' && <IconeAviso />}
      {estado.classe === 'item-estado--ok' && <IconeConfere />}
      {estado.texto}
    </span>
  );
}

/** Altura do que fica preso no alto da tela: a barra e, na ficha, as guias. */
export function alturaFixa(): number {
  const topo = document.querySelector('.topo')?.getBoundingClientRect().height ?? 64;
  const guias = document.querySelector('.guias')?.getBoundingClientRect().height ?? 0;
  return topo + guias;
}

/**
 * Leva o item para o topo da tela, logo abaixo das barras fixas (sem abrir o teclado). Com
 * `'fotos'`, vai direto aos botões de foto do cartão (vindo da guia Fotos).
 */
export function irParaItem(itemId: string, parte?: 'fotos') {
  const cartao = document.getElementById(idDoCartao(itemId));
  if (!cartao) return;
  const fotos = parte === 'fotos' ? cartao.querySelector('.fotos:not(.fotos--placa)') : null;
  if (fotos) {
    // O nome do item fica preso sob as barras: desconta a altura dele também.
    const nome = cartao.querySelector('.item-topo')?.getBoundingClientRect().height ?? 0;
    const y = fotos.getBoundingClientRect().top + window.scrollY - alturaFixa() - nome - 8;
    window.scrollTo(0, y);
    return;
  }
  window.scrollTo(0, cartao.getBoundingClientRect().top + window.scrollY - alturaFixa() - 8);
  cartao.querySelector<HTMLElement>('.item-nome')?.focus({ preventScroll: true });
}

interface Props {
  item: ItemDb;
  medicao: Medicao | undefined;
  /** Os outros itens do equipamento (referência do PCM do mancal no tambor). */
  irmaos: readonly ItemDb[];
  /** Próximo item da guia (null no último). */
  proximo: ItemDb | null;
  /** Desenho que já está aberto no alto da guia: não repete no cartão. */
  desenhoNoTopo?: IdDesenho | null;
  /** Linha MANCAL/ROLAMENTO/BUCHA: o que já foi anotado nos tambores, para conferir. */
  anotadoNosTambores?: string | null;
  onMedicao: (mudar: (atual: Medicao | undefined) => Medicao) => void;
}

export function CartaoItem({
  item,
  medicao,
  irmaos,
  proximo,
  desenhoNoTopo = null,
  anotadoNosTambores = null,
  onMedicao,
}: Props) {
  const template = templateDoItem(item);
  const ajuda = useAjudaDoTermo([item.nome], item.nome);
  // Plano de campos mudou (campo renomeado): o valor antigo continua no banco e na exportação;
  // aqui só para ler, para o técnico não medir de novo à toa.
  const conhecidos = new Set(
    template.campos.flatMap((c) => (c.perimetro ? [c.id, chavePerimetro(c.id)] : [c.id])),
  );
  const antigas = Object.entries(medicao?.valores ?? {}).filter(
    ([id, v]) => v.trim() && !conhecidos.has(id),
  );
  const estado = estadoDoItem(item, medicao);
  const avisos = avisosDoItem(item, medicao);
  // Se um campo já mostra a especificação inteira como valor do PCM, não repete aqui.
  const especNoCampo = template.campos.some(
    (c) => valorPcm(c, item, irmaos) === item.especificacao,
  );
  const idObs = `obs-${item.id}`;

  return (
    <li
      id={idDoCartao(item.id)}
      class={estado.classe === 'item-estado--diverge' ? 'item cartao item--diverge' : 'item cartao'}
    >
      {/* Fica preso no topo enquanto o cartão está na tela: sempre se sabe qual item é. */}
      <div class="item-topo">
        <h2 class="item-nome" tabIndex={-1}>
          {item.nome}
        </h2>
        <SeloDoItem estado={estado} />
      </div>
      <div class="item-tipo-linha">
        <p class="item-tipo">{template.nome}</p>
        {ajuda.botao}
      </div>
      {ajuda.conteudo}
      {item.especificacao && !especNoCampo && (
        <p class="item-pcm">
          <span class="rotulo-pcm">
            {item.campos || item.origem === 'manual' ? 'Medir:' : 'PCM:'}
          </span>{' '}
          <span class="valor-pcm">{item.especificacao}</span>
        </p>
      )}
      {item.quantidade && <p class="item-qtd">Qtd.: {item.quantidade}</p>}
      {antigas.length > 0 && (
        <p class="item-anotado">
          <span class="rotulo-pcm">Medidas de campos que o plano não tem mais:</span>{' '}
          {antigas.map(([id, v]) => `${id}: ${v}`).join('; ')}
        </p>
      )}
      {anotadoNosTambores && (
        <p class="item-anotado">
          <span class="rotulo-pcm">Nos tambores:</span> {anotadoNosTambores}
        </p>
      )}
      {item.origem === 'deduzido' && (
        <span class="selo">
          {item.tipo === 'tambor'
            ? 'Não está no PCM — deduzido dos mancais'
            : 'Não está no PCM — medidas do corpo'}
        </span>
      )}
      {item.origem === 'manual' && <span class="selo">Criado em campo — não está no PCM</span>}
      {item.orfao && <span class="selo selo--alerta">Fora do PCM atual</span>}
      <DesenhosDoItem ids={template.desenhos.filter((d) => d !== desenhoNoTopo)} />
      {/* Motor e redutor: a placa é a primeira coisa a registrar (modelo, série, redução). */}
      {template.fotoPlaca && (
        <FotosDoAlvo alvoId={item.id} nome={item.nome} rotulo="Foto da placa" placa />
      )}

      <div class="campos">
        {template.campos.map((c, k) => (
          <Fragment key={c.id}>
            {/* Bloco dentro do cartão (ex.: o mancal e o rolamento de cada tambor). */}
            {c.grupo && c.grupo !== template.campos[k - 1]?.grupo && (
              <h3 class="campos-grupo">{c.grupo}</h3>
            )}
            {c.letra ? (
              <CampoCroqui
                campo={c}
                item={item}
                valor={medicao?.valores[c.id]}
                perimetro={medicao?.valores[chavePerimetro(c.id)]}
                conferencia={medicao?.conferencia[c.id]}
                onValor={(v) => onMedicao((m) => comValor(m, item.id, c.id, v))}
                onPerimetro={(v) => onMedicao((m) => comValor(m, item.id, chavePerimetro(c.id), v))}
                onConferencia={(marca) => onMedicao((m) => comConferencia(m, item.id, c.id, marca))}
              />
            ) : (
              <CampoMedicao
                campo={c}
                item={item}
                irmaos={irmaos}
                valor={medicao?.valores[c.id]}
                conferencia={medicao?.conferencia[c.id]}
                onValor={(v) => onMedicao((m) => comValor(m, item.id, c.id, v))}
                onConferencia={(marca) => onMedicao((m) => comConferencia(m, item.id, c.id, marca))}
              />
            )}
          </Fragment>
        ))}
      </div>

      {avisos.map((a) => (
        <p key={a} class="aviso aviso--bloco" role="status">
          <IconeAviso />
          {a}
        </p>
      ))}

      {/* Antes da observação: longe do "Próximo item" (toque mais comum). */}
      <FotosDoAlvo
        alvoId={item.id}
        nome={item.nome}
        rotulo="Tirar foto"
        comPlaca={!template.fotoPlaca}
      />

      <label class="campo-med-rotulo obs-rotulo" for={idObs}>
        Observação do item
      </label>
      <textarea
        id={idObs}
        class="campo campo-texto"
        rows={2}
        enterkeyhint="next"
        value={medicao?.observacao ?? ''}
        onInput={(e) => {
          const texto = e.currentTarget.value;
          onMedicao((m) => comObservacao(m, item.id, texto));
        }}
        onKeyDown={irAoProximoCampo}
        data-campo-ficha
      />

      {proximo && (
        <button
          type="button"
          class="botao botao--secundario botao--largo item-proximo"
          onClick={() => irParaItem(proximo.id)}
        >
          <IconeSetaBaixo />
          Próximo item
        </button>
      )}
      {item.origem === 'manual' && <ApagarItem item={item} medicao={medicao} />}
    </li>
  );
}

/**
 * Item criado em campo por engano (nome errado): apaga, com confirmação. Só sem medida nem
 * foto — com dado, explica o que fazer (nunca apaga medida). Na confirmação, "Não, manter" fica
 * onde estava o botão: um segundo toque no mesmo lugar não apaga.
 */
function ApagarItem({ item, medicao }: { item: ItemDb; medicao: Medicao | undefined }) {
  const { dados, apagarItem } = useDados();
  const { andamento } = useEstadoFotos();
  const [confirmar, setConfirmar] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Foto do item ainda gravando: apagar agora deixaria a foto sem item.
  const fotoNaFila = [secaoDe(item.id, false), secaoDe(item.id, true)].some((s) => {
    const a = andamento.get(s);
    return !!a && a.total > a.feitas;
  });
  const temFoto = (dados?.fotosPorAlvo.get(item.id) ?? 0) > 0 || fotoNaFila;
  if (!medicaoVazia(medicao) || temFoto)
    return (
      <p class="dica apagar-item-dica">
        Para apagar este item, apague antes as medidas, a observação e as fotos dele.
      </p>
    );
  if (!confirmar)
    return (
      <button
        type="button"
        class="botao botao--texto apagar-item"
        onClick={() => {
          setErro(null);
          setConfirmar(true);
        }}
      >
        <IconeApagar />
        Apagar este item
      </button>
    );
  return (
    <div class="apagar-item-confirmar" role="group" aria-label="Apagar este item?">
      <p>Apagar “{item.nome}”? Ele foi criado em campo e não tem medida.</p>
      {erro && (
        <p class="erro" role="alert">
          <IconeErro />
          {erro}
        </p>
      )}
      <button
        type="button"
        class="botao botao--secundario botao--largo"
        disabled={apagando}
        onClick={() => setConfirmar(false)}
      >
        Não, manter
      </button>
      <button
        type="button"
        class="botao botao--perigo botao--largo"
        disabled={apagando}
        onClick={async () => {
          setApagando(true);
          try {
            await apagarItem(item);
          } catch (e) {
            console.error(e);
            setErro(
              e instanceof ItemComDados
                ? 'O item tem medida ou foto, ou ainda está salvando: não apaguei.'
                : 'Não consegui apagar. Tente de novo.',
            );
            setApagando(false);
          }
        }}
      >
        Sim, apagar
      </button>
    </div>
  );
}
