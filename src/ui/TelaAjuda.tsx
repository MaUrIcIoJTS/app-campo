import { GLOSSARIO } from '../dominio/glossario.ts';
import { Definicoes } from './Ajuda.tsx';
import { SeloDoItem } from './CartaoItem.tsx';
import { useDados } from './dados.tsx';
import { IconeConfere, IconeDiverge, IconeFeito } from './Icones.tsx';
import { rotas } from './rota.ts';
import { Topo } from './Topo.tsx';

/** Como usar, o que cada sinal da tela quer dizer e o glossário inteiro. */
export function TelaAjuda() {
  const { dados } = useDados();
  const semPcm = !dados?.importacao;
  return (
    <>
      <Topo voltar={{ href: rotas.lista, rotulo: 'Lista' }} />
      <main class="tela">
        <h1 class="titulo-tela">Ajuda</h1>

        <section class="cartao">
          <h2 class="guia-subtitulo">Como usar</h2>
          <ol class="passos">
            <li>
              <strong>Importe o PCM</strong> (.xls ou .xlsx). Ele fica só neste celular.
            </li>
            <li>
              <strong>Meça</strong>: abra o equipamento, preencha, marque ✓ ou ✗ e tire fotos. Tudo
              grava sozinho, sem internet.
            </li>
            <li>
              <strong>Faça o backup</strong> no fim do dia e envie o PCM atualizado.
            </li>
          </ol>
          {semPcm && (
            <a class="botao botao--secundario botao--largo" href={rotas.importarExemplo}>
              Conhecer com um exemplo
            </a>
          )}
        </section>

        <section class="cartao">
          <h2 class="guia-subtitulo">O que cada sinal quer dizer</h2>
          <ul class="legenda">
            <li>
              <span class="legenda-exemplo">
                <SeloDoItem estado={{ texto: '3/7', classe: '' }} />
              </span>
              <span>3 de 7 campos do item medidos.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <SeloDoItem estado={{ texto: '7/7 feito', classe: 'item-estado--ok' }} />
              </span>
              <span>Item todo medido.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <SeloDoItem estado={{ texto: 'Diverge', classe: 'item-estado--diverge' }} />
              </span>
              <span>Algum campo marcado ✗: não bate com o PCM.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <SeloDoItem estado={{ texto: '4/7', classe: 'item-estado--aviso' }} />
              </span>
              <span>Aviso para conferir (ex.: LD ≠ LE, medida fora do esperado).</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="conferir" aria-hidden="true">
                  <span class="conferir-botao conferir-botao--ok">
                    <IconeConfere />
                  </span>
                  <span class="conferir-botao conferir-botao--erro">
                    <IconeDiverge />
                  </span>
                </span>
              </span>
              <span>Confere / diverge com o valor do PCM. Você decide, campo por campo.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="nao-tem" aria-hidden="true">
                  Não tem
                </span>
              </span>
              <span>A peça não existe neste equipamento. Conta como feito.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="opcao opcao--chip" aria-hidden="true">
                  Sem acesso
                </span>
              </span>
              <span>Não deu para medir. Fica anotado como “sem acesso”.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="opcao opcao--chip" aria-hidden="true">
                  ≈ Estimado
                </span>
              </span>
              <span>Medida no olho ou aproximada. Fica com “≈” na frente.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="delta">Δ −2,4 mm</span>
              </span>
              <span>Medido − PCM. Negativo: menor que o PCM.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="barra" aria-hidden="true">
                  <span style={{ width: '60%' }} />
                </span>
              </span>
              <span>Quanto do equipamento já foi medido.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="selo">Criado em campo</span>
              </span>
              <span>Item que você acrescentou; não está no PCM. Vai na aba “Fora do PCM”.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="selo selo--alerta">Fora do PCM atual</span>
              </span>
              <span>Tinha medida, mas sumiu do PCM novo. Nada foi apagado.</span>
            </li>
            <li>
              <span class="legenda-exemplo">
                <span class="indicador-exemplo">
                  <IconeFeito />
                  Salvo
                </span>
              </span>
              <span>“Salvo no aparelho”: tudo gravado no celular.</span>
            </li>
          </ul>
        </section>

        <section class="cartao">
          <h2 class="guia-subtitulo">Palavras do PCM</h2>
          <p class="guia-dica">Nos campos, o “?” ao lado do nome mostra a explicação.</p>
          <Definicoes termos={GLOSSARIO} />
        </section>
      </main>
    </>
  );
}
