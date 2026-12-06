import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Foto } from '../db/esquema.ts';
import {
  cantoMaisLonge,
  CANTOS,
  corDaMarca,
  detalheDe,
  ehCota,
  FERRAMENTAS,
  ferramentaDe,
  nomeDaMarca,
  proximaLetra,
  proximoDesenho,
  comprimentoDoTraco,
  simplificarTraco,
  TAMANHOS,
  tamanhoDaMarca,
  type Ferramenta,
  type Marca,
  type TamanhoDaMarca,
} from '../dominio/marcas.ts';
import { DesenhoDasMarcas } from './DesenhoDasMarcas.tsx';
import { descarregarMarcas, marcasPedidas, pedirMarcas, useGravacaoDeMarcas } from './fotos.ts';
import { IconeErro, IconeMarcar } from './Icones.tsx';
import { useUrl } from './useUrl.ts';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Fração (0–1) do ponto tocado dentro da imagem desenhada com object-fit: contain. */
function pontoNaImagem(
  e: { clientX: number; clientY: number },
  img: HTMLImageElement,
): { x: number; y: number } {
  const caixa = img.getBoundingClientRect();
  const escala = Math.min(caixa.width / img.naturalWidth, caixa.height / img.naturalHeight) || 1;
  const w = img.naturalWidth * escala;
  const h = img.naturalHeight * escala;
  const limitar = (v: number) => Math.min(1, Math.max(0, v));
  return {
    x: limitar((e.clientX - caixa.left - (caixa.width - w) / 2) / w),
    y: limitar((e.clientY - caixa.top - (caixa.height - h) / 2) / h),
  };
}

/**
 * Foto em tela cheia. Tocar na foto amplia ali (e rola com um dedo, sem pinça); tocar de novo
 * mostra inteira. "Apagar" (em cima) pede confirmação embaixo; nenhum toque repetido no
 * mesmo lugar — nem no "Apagar", nem no "Fechar" — cai no "Sim, apagar".
 *
 * "Marcar cotas": dois toques na foto fazem uma cota (A, B, C…) e o técnico pode escrever a
 * medida. Grava sozinho a cada cota (e a medida, ~400 ms depois de digitar); o JPEG não muda.
 */
export function FotoAmpliada({
  foto,
  titulo,
  onFechar,
  onApagar,
}: {
  foto: Foto;
  titulo: string;
  onFechar: () => void;
  onApagar: () => Promise<void>;
}) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const url = useUrl(foto.blob);
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [marcando, setMarcando] = useState(false);
  // Começa do que ainda está na fila (cota que não gravou), não da versão do banco.
  const [marcas, setMarcas] = useState<Marca[]>(() => marcasPedidas(foto.id) ?? foto.marcas ?? []);
  // Cotas tiradas (Desfazer / Apagar X), com a posição: "Refazer" devolve a última, no lugar.
  // Dura enquanto a foto estiver aberta (também depois do "Concluir").
  const [apagadas, setApagadas] = useState<{ marca: Marca; indice: number }[]>([]);
  const desfeita = apagadas.at(-1)?.marca ?? null;
  const [focoNaMedida, setFocoNaMedida] = useState(false);
  const [pendente, setPendente] = useState<{ x: number; y: number } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  // Tamanho das PRÓXIMAS marcas; cada marca guarda o seu (P/M/G muda só a escolhida).
  const [tamanho, setTamanho] = useState<TamanhoDaMarca>(() => tamanhoDaMarca(marcas.at(-1)));
  const [ferramenta, setFerramenta] = useState<Ferramenta>('cota');
  // Traço livre sob o dedo (x, y, x, y… em frações); null fora do arraste.
  const [rascunho, setRascunho] = useState<number[] | null>(null);
  const tracoRef = useRef<number[] | null>(null);
  const dedoRef = useRef<number | null>(null);
  const quadroRef = useRef(0);
  const terminarTracoRef = useRef<() => void>(() => {});
  // Com a foto ampliada e a ferramenta Traço: "Mover" deixa rolar a foto em vez de desenhar.
  const [movendo, setMovendo] = useState(false);
  // Hora em que uma cota foi escolhida na lista: "Apagar X" ignora toque logo depois
  // (o segundo toque de quem achou que o primeiro não pegou).
  const [recemEscolhida, setRecemEscolhida] = useState(0);
  useEffect(() => {
    if (!recemEscolhida) return;
    const t = setTimeout(() => setRecemEscolhida(0), 700);
    return () => clearTimeout(t);
  }, [recemEscolhida]);
  const aoFecharRef = useRef(onFechar);
  useEffect(() => {
    aoFecharRef.current = onFechar;
  }, [onFechar]);

  const gravacao = useGravacaoDeMarcas(foto.id);
  function mudarMarcas(lista: Marca[], { depois = false } = {}) {
    setMarcas(lista);
    pedirMarcas(foto, lista, depois);
  }

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    d.showModal(); // o "voltar" do Android fecha o diálogo (evento close)
    void descarregarMarcas(); // cota que não gravou antes: tenta de novo
    const fechou = () => {
      terminarTracoRef.current(); // traço sob o dedo: vira desenho antes de fechar
      void descarregarMarcas(); // medida digitada há menos de 400 ms
      aoFecharRef.current();
    };
    const escondeu = () => {
      if (document.visibilityState !== 'hidden') return;
      terminarTracoRef.current(); // bloqueou a tela, ligação: o traço não se perde
      void descarregarMarcas();
    };
    d.addEventListener('close', fechou);
    document.addEventListener('visibilitychange', escondeu);
    window.addEventListener('pagehide', escondeu);
    return () => {
      d.removeEventListener('close', fechou);
      document.removeEventListener('visibilitychange', escondeu);
      window.removeEventListener('pagehide', escondeu);
      if (d.open) d.close();
    };
  }, []);

  // Ampliou: centraliza no ponto tocado.
  useLayoutEffect(() => {
    const a = areaRef.current;
    if (!a || !zoom) return;
    a.scrollLeft = zoom.x * a.scrollWidth - a.clientWidth / 2;
    a.scrollTop = zoom.y * a.scrollHeight - a.clientHeight / 2;
  }, [zoom]);

  async function confirmar() {
    setApagando(true);
    setErro(null);
    try {
      await onApagar();
      dialogoRef.current?.close();
    } catch (e) {
      console.error('Foto não apagada', e);
      setErro('Não consegui apagar. Tente de novo.');
      setApagando(false);
    }
  }

  function adicionar(nova: Marca) {
    setPendente(null);
    setEditando(nova.letra);
    // A letra nova pode ser a de uma marca apagada: essa não volta mais (letra repetida).
    setApagadas((a) => a.filter((x) => x.marca.letra !== nova.letra));
    mudarMarcas([...marcas, nova]);
  }

  function tocouNaFoto(e: MouseEvent, img: HTMLImageElement) {
    const p = pontoNaImagem(e, img);
    if (!marcando) return setZoom(zoom ? null : p);
    if (ferramenta === 'livre') return; // o traço livre é pelo arraste (pointer)
    if (!pendente) return setPendente(p);
    adicionar({
      letra: ferramenta === 'cota' ? proximaLetra(marcas) : proximoDesenho(marcas),
      x1: pendente.x,
      y1: pendente.y,
      x2: p.x,
      y2: p.y,
      ...(tamanho !== 'm' && { tamanho }),
      ...(ferramenta !== 'cota' && { tipo: ferramenta }),
    });
  }

  // Traço livre: UM dedo desenha (outro contato — palma, luva — é ignorado); a foto não rola
  // nessa ferramenta, a não ser com "Mover" ligado.
  function comecouTraco(e: PointerEvent, img: HTMLImageElement) {
    if (!marcando || ferramenta !== 'livre' || movendo || tracoRef.current) return;
    if (!e.isPrimary) return;
    e.preventDefault();
    img.setPointerCapture?.(e.pointerId);
    dedoRef.current = e.pointerId;
    const p = pontoNaImagem(e, img);
    tracoRef.current = [p.x, p.y];
    setRascunho([p.x, p.y]);
  }

  function moveuTraco(e: PointerEvent, img: HTMLImageElement) {
    const t = tracoRef.current;
    if (!t || e.pointerId !== dedoRef.current) return;
    const p = pontoNaImagem(e, img);
    t.push(p.x, p.y);
    // Redesenha no máximo uma vez por quadro (celular fraco).
    if (quadroRef.current) return;
    quadroRef.current = requestAnimationFrame(() => {
      quadroRef.current = 0;
      if (tracoRef.current) setRascunho([...tracoRef.current]);
    });
  }

  function terminouTraco(e?: PointerEvent) {
    if (e && e.pointerId !== dedoRef.current) return;
    const t = tracoRef.current;
    tracoRef.current = null;
    dedoRef.current = null;
    if (quadroRef.current) cancelAnimationFrame(quadroRef.current);
    quadroRef.current = 0;
    setRascunho(null);
    if (!t) return;
    const pontos = simplificarTraco(t);
    // Roçada (menos de 3% do maior lado da foto) não vira desenho.
    if (pontos.length < 4 || comprimentoDoTraco(pontos, foto.largura, foto.altura) < 0.03) return;
    adicionar({
      letra: proximoDesenho(marcas),
      tipo: 'livre',
      x1: pontos[0]!,
      y1: pontos[1]!,
      x2: pontos.at(-2)!,
      y2: pontos.at(-1)!,
      pontos,
      ...(tamanho !== 'm' && { tamanho }),
    });
  }
  useEffect(() => {
    terminarTracoRef.current = terminouTraco;
  });

  function mudarMarca(letra: string, mudar: (m: Marca) => Marca, opcoes?: { depois?: boolean }) {
    mudarMarcas(
      marcas.map((m) => (m.letra === letra ? mudar(m) : m)),
      opcoes,
    );
  }

  /** Tira a última cota; "Refazer" devolve (com a medida). */
  function desfazer() {
    if (pendente) return setPendente(null);
    const ultima = marcas.at(-1);
    if (ultima) tirar(ultima);
  }

  function tirar(alvo: Marca) {
    const indice = marcas.indexOf(alvo);
    if (indice < 0) return;
    setApagadas((a) => [...a, { marca: alvo, indice }]);
    setEditando(null);
    mudarMarcas(marcas.filter((m) => m !== alvo));
  }

  function refazer() {
    const volta = apagadas.at(-1);
    if (!volta) return;
    setApagadas(apagadas.slice(0, -1));
    const lista = [...marcas];
    lista.splice(Math.min(volta.indice, lista.length), 0, volta.marca);
    setEditando(volta.marca.letra);
    mudarMarcas(lista);
  }

  const emEdicao = marcas.find((m) => m.letra === editando) ?? null;
  const letraDaVez = proximaLetra(marcas);
  const tamanhoAtivo = emEdicao ? tamanhoDaMarca(emEdicao) : tamanho;
  const tipoEmEdicao = emEdicao ? ferramentaDe(emEdicao) : null;
  // Mesmo texto durante o arraste (texto que muda pode quebrar linha e mover a foto).
  const instrucao = {
    cota: pendente
      ? `Toque no fim da cota ${letraDaVez}.`
      : `Toque no começo da cota ${letraDaVez}.`,
    seta: pendente ? 'Toque de onde a seta sai.' : 'Toque onde a seta aponta.',
    circulo: pendente ? 'Toque na borda do círculo.' : 'Toque no centro do círculo.',
    livre: 'Arraste o dedo na foto para desenhar.',
  }[ferramenta];

  /** Muda só a marca escolhida (cada uma tem o seu) e vale para as próximas. */
  function mudarTamanho(novo: TamanhoDaMarca) {
    setTamanho(novo);
    if (emEdicao)
      mudarMarca(emEdicao.letra, ({ tamanho: _, ...m }) =>
        novo === 'm' ? m : { ...m, tamanho: novo },
      );
  }

  /** "Apagar X": ignora o toque logo depois de escolher na lista (toque repetido). */
  function apagarEscolhida(m: Marca) {
    if (!recemEscolhida) tirar(m);
  }

  function escolherCota(letra: string) {
    setRecemEscolhida((n) => n + 1);
    setPendente(null);
    setEditando(letra);
  }

  return (
    <dialog ref={dialogoRef} class="foto-dialogo" aria-label={`Foto: ${titulo}`}>
      <div class="foto-dialogo-topo">
        <p class="foto-dialogo-titulo">
          {titulo}
          <span class="foto-dialogo-data">{dataHora(foto.criadaEm)}</span>
        </p>
        {marcando && (
          <div class="tamanho-texto" role="group" aria-label="Tamanho do texto">
            {TAMANHOS.map((t) => (
              <button
                key={t}
                type="button"
                class="botao botao--secundario"
                aria-pressed={t === tamanhoAtivo}
                title={`Texto ${NOME_DO_TAMANHO[t]}`}
                onClick={() => mudarTamanho(t)}
              >
                {t.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {/* Apagar fica em cima, longe do "Fechar" e do "Ampliar" (embaixo). */}
        {!marcando && (
          <button
            type="button"
            class="botao botao--secundario botao--perigo-contorno"
            onClick={() => setConfirmando(true)}
          >
            Apagar
          </button>
        )}
      </div>
      <div ref={areaRef} class={zoom ? 'foto-area foto-area--zoom' : 'foto-area'}>
        <div class="foto-quadro">
          <img
            class={
              marcando
                ? ferramenta === 'livre' && !movendo
                  ? 'foto-grande foto-grande--marcando foto-grande--tracando'
                  : 'foto-grande foto-grande--marcando'
                : 'foto-grande'
            }
            src={url}
            alt={`Foto: ${titulo}`}
            draggable={false}
            onClick={(e) => tocouNaFoto(e, e.currentTarget)}
            onPointerDown={(e) => comecouTraco(e, e.currentTarget)}
            onPointerMove={(e) => moveuTraco(e, e.currentTarget)}
            onPointerUp={(e) => terminouTraco(e)}
            onPointerCancel={(e) => terminouTraco(e)}
          />
          {(marcas.length > 0 || pendente || rascunho) && (
            <DesenhoDasMarcas
              marcas={marcas}
              largura={foto.largura}
              altura={foto.altura}
              pendente={pendente}
              rascunho={rascunho}
              url={url}
            />
          )}
        </div>
      </div>
      {marcando ? (
        <div class="foto-dialogo-acoes foto-marcar" role="group" aria-label="Marcar e desenhar">
          {!focoNaMedida && (
            <div class="ferramentas" role="group" aria-label="Ferramenta">
              {FERRAMENTAS.map((f) => (
                <button
                  key={f}
                  type="button"
                  class="botao botao--secundario"
                  aria-pressed={f === ferramenta}
                  onClick={() => {
                    setPendente(null);
                    setEditando(null); // mostra a instrução da ferramenta nova
                    setMovendo(false);
                    setFerramenta(f);
                  }}
                >
                  {NOME_DA_FERRAMENTA[f]}
                </button>
              ))}
            </div>
          )}
          {/* Com uma marca escolhida, a linha dela (nome e "Apagar") ocupa o lugar da instrução.
              Nada aqui pode mudar de altura durante o arraste do traço: a foto andaria sob o dedo. */}
          <div
            class="foto-marcar-instrucao"
            hidden={focoNaMedida || (!!emEdicao && !pendente && !(ferramenta === 'livre' && zoom))}
          >
            <p aria-live="polite">
              {movendo && ferramenta === 'livre' ? 'Arraste para mover a foto.' : instrucao}
              {gravacao === 'salvando' && <span class="suave"> Salvando…</span>}
            </p>
            {ferramenta === 'livre' && zoom && (
              <button
                type="button"
                class="botao botao--secundario"
                aria-pressed={movendo}
                onClick={() => setMovendo(!movendo)}
              >
                Mover
              </button>
            )}
          </div>
          {gravacao === 'erro' && (
            <p class="erro foto-marcar-erro" role="alert">
              <IconeErro />
              Cotas não salvas. Veja o espaço do celular; tento de novo a cada mudança.
            </p>
          )}
          {marcas.length > 0 && !focoNaMedida && (
            <ListaDeCotas
              marcas={marcas}
              selecionada={pendente ? null : (emEdicao?.letra ?? null)}
              onEscolher={(letra) => escolherCota(letra)}
            />
          )}
          {emEdicao && !pendente && (
            <div class="foto-marcar-medida">
              {/* "Apagar X" na linha do rótulo, longe do "Concluir" e de onde estava o chip. */}
              <div class="foto-marcar-linha foto-marcar-linha--rotulo">
                {tipoEmEdicao === 'livre' || tipoEmEdicao === null ? (
                  <span class="campo-med-rotulo">
                    <span class="cota-cor" style={{ background: corDaMarca(emEdicao.letra) }} />
                    {nomeDaMarca(emEdicao)}
                  </span>
                ) : (
                  <label class="campo-med-rotulo" for="medida-da-cota">
                    <span class="cota-cor" style={{ background: corDaMarca(emEdicao.letra) }} />
                    {tipoEmEdicao === 'cota'
                      ? `Medida da cota ${emEdicao.letra}`
                      : `Texto: ${nomeDaMarca(emEdicao).toLowerCase()}`}{' '}
                    <span class="unidade">(opcional)</span>
                  </label>
                )}
                <button
                  type="button"
                  class="botao botao--secundario botao--perigo-contorno"
                  onClick={() => apagarEscolhida(emEdicao)}
                >
                  Apagar {curto(emEdicao)}
                </button>
              </div>
              {tipoEmEdicao !== 'livre' && tipoEmEdicao !== null && (
                <div class="foto-marcar-linha">
                  <input
                    id="medida-da-cota"
                    class="campo"
                    type="text"
                    inputMode={tipoEmEdicao === 'cota' ? 'decimal' : 'text'}
                    autoComplete="off"
                    enterKeyHint="done"
                    placeholder={tipoEmEdicao === 'cota' ? 'Ex.: 1510' : 'Ex.: trinca'}
                    value={emEdicao.texto ?? ''}
                    onInput={(e) => {
                      const texto = e.currentTarget.value;
                      mudarMarca(
                        emEdicao.letra,
                        (m) => ({ ...m, ...(texto ? { texto } : { texto: undefined }) }),
                        { depois: true },
                      );
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onFocus={() => setFocoNaMedida(true)}
                    onBlur={() => {
                      setFocoNaMedida(false);
                      void descarregarMarcas();
                    }}
                  />
                </div>
              )}
              {tipoEmEdicao === 'circulo' && !focoNaMedida && (
                <DetalheDoCirculo
                  marca={emEdicao}
                  onMudar={(mudar) => mudarMarca(emEdicao.letra, mudar)}
                />
              )}
            </div>
          )}
          <button
            type="button"
            class="botao botao--secundario"
            disabled={!pendente && marcas.length === 0}
            aria-label={
              pendente || !marcas.length ? 'Desfazer' : `Desfazer ${nomeDaMarca(marcas.at(-1)!)}`
            }
            onClick={desfazer}
          >
            Desfazer
          </button>
          {desfeita && !pendente && (
            <button
              type="button"
              class="botao botao--secundario"
              aria-label={`Refazer ${nomeDaMarca(desfeita)}`}
              onClick={refazer}
            >
              Refazer
            </button>
          )}
          {!focoNaMedida && (
            <button
              type="button"
              class="botao botao--secundario"
              onClick={() => {
                setMovendo(false);
                setZoom(zoom ? null : { x: 0.5, y: 0.5 });
              }}
            >
              {zoom ? 'Inteira' : 'Ampliar'}
            </button>
          )}
          <button
            type="button"
            class="botao"
            onClick={() => {
              setMovendo(false);
              setPendente(null);
              setEditando(null);
              setMarcando(false);
              void descarregarMarcas();
            }}
          >
            Concluir
          </button>
        </div>
      ) : confirmando ? (
        // "Não, manter" na largura toda, no lugar dos botões de baixo: tocar onde estava o
        // "Fechar" (ou o "Ampliar") nunca apaga.
        <div class="foto-dialogo-acoes foto-confirmar" role="group" aria-label="Confirmar">
          <p>Apagar esta foto? Não dá para desfazer.</p>
          {erro && (
            <p class="erro" role="alert">
              <IconeErro />
              {erro}
            </p>
          )}
          <button
            type="button"
            class="botao botao--perigo"
            disabled={apagando}
            onClick={() => void confirmar()}
          >
            {apagando ? 'Apagando…' : 'Sim, apagar'}
          </button>
          <button
            type="button"
            class="botao botao--secundario foto-manter"
            disabled={apagando}
            onClick={() => setConfirmando(false)}
          >
            Não, manter
          </button>
        </div>
      ) : (
        <div class="foto-dialogo-acoes">
          {marcas.length > 0 && (
            <ListaDeCotas
              marcas={marcas}
              selecionada={null}
              onEscolher={(letra) => {
                setMarcando(true);
                escolherCota(letra);
              }}
            />
          )}
          <button
            type="button"
            class="botao botao--secundario"
            onClick={() => setZoom(zoom ? null : { x: 0.5, y: 0.5 })}
          >
            {zoom ? 'Ver inteira' : 'Ampliar'}
          </button>
          <button
            type="button"
            class="botao botao--secundario"
            onClick={() => {
              setMarcando(true);
              setEditando(null);
            }}
          >
            <IconeMarcar />
            {marcas.length > 0 ? 'Cotas' : 'Marcar'}
          </button>
          <button type="button" class="botao" autoFocus onClick={() => dialogoRef.current?.close()}>
            Fechar
          </button>
        </div>
      )}
    </dialog>
  );
}

const NOME_DA_FERRAMENTA: Record<Ferramenta, string> = {
  cota: 'Cota',
  seta: 'Seta',
  circulo: 'Círculo',
  livre: 'Traço',
};

/** "A" para a cota; "seta 1" para desenho (nos botões Apagar). */
const curto = (m: Marca) => (ehCota(m) ? m.letra : nomeDaMarca(m).toLowerCase());

const NOME_DO_CANTO = {
  'sup-esq': 'em cima à esquerda',
  'sup-dir': 'em cima à direita',
  'inf-dir': 'embaixo à direita',
  'inf-esq': 'embaixo à esquerda',
} as const;
const SETA_DO_CANTO = { 'sup-esq': '↖', 'sup-dir': '↗', 'inf-dir': '↘', 'inf-esq': '↙' } as const;

/**
 * Detalhe ampliado do círculo: "Sem / 2× / 3×" e o canto (toque troca para o próximo). O
 * detalhe é uma cópia da região circulada, num canto da foto, ligada ao círculo por uma linha.
 */
function DetalheDoCirculo({
  marca,
  onMudar,
}: {
  marca: Marca;
  onMudar: (mudar: (m: Marca) => Marca) => void;
}) {
  const d = detalheDe(marca);
  return (
    <div class="foto-marcar-linha detalhe-circulo" role="group" aria-label="Detalhe ampliado">
      {([null, 2, 3] as const).map((zoom) => (
        <button
          key={zoom ?? 0}
          type="button"
          class="botao botao--secundario"
          aria-pressed={(d?.zoom ?? null) === zoom}
          aria-label={zoom ? `Detalhe ampliado ${zoom} vezes` : 'Sem detalhe ampliado'}
          onClick={() =>
            onMudar(({ detalhe: _, ...m }) =>
              zoom ? { ...m, detalhe: { zoom, canto: d?.canto ?? cantoMaisLonge(m.x1, m.y1) } } : m,
            )
          }
        >
          {zoom ? `${zoom}×` : 'Sem'}
        </button>
      ))}
      {d && (
        <button
          type="button"
          class="botao botao--secundario"
          aria-label={`Detalhe ${NOME_DO_CANTO[d.canto]}. Toque para mudar de canto.`}
          onClick={() =>
            onMudar((m) => ({
              ...m,
              detalhe: { zoom: d.zoom, canto: CANTOS[(CANTOS.indexOf(d.canto) + 1) % 4]! },
            }))
          }
        >
          Canto {SETA_DO_CANTO[d.canto]}
        </button>
      )}
    </div>
  );
}

const NOME_DO_TAMANHO: Record<TamanhoDaMarca, string> = { p: 'pequeno', m: 'médio', g: 'grande' };

/**
 * As cotas da foto numa fileira (rola de lado): cor, letra e medida. Tocar escolhe a cota para
 * digitar ou corrigir a medida (fora do modo de marcar, entra nele já com ela escolhida).
 */
function ListaDeCotas({
  marcas,
  selecionada,
  onEscolher,
}: {
  marcas: readonly Marca[];
  selecionada: string | null;
  onEscolher: (letra: string) => void;
}) {
  const listaRef = useRef<HTMLUListElement>(null);
  // A cota escolhida (ou a recém-criada) sempre à vista na fileira.
  useEffect(() => {
    listaRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [selecionada, marcas.length]);
  return (
    <ul ref={listaRef} class="lista-cotas" aria-label="Cotas da foto">
      {marcas.map((m) => (
        <li key={m.letra}>
          <button
            type="button"
            class="cota-chip"
            aria-pressed={m.letra === selecionada}
            onClick={() => onEscolher(m.letra)}
          >
            <span class="cota-cor" style={{ background: corDaMarca(m.letra) }} />
            <strong>{ehCota(m) ? m.letra : nomeDaMarca(m)}</strong>
            {m.texto?.trim() ? (
              <span>{m.texto.trim()}</span>
            ) : ehCota(m) ? (
              <span class="suave" aria-label="sem medida">
                —
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
