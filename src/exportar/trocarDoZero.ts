/**
 * Trocar o PCM "do zero": o técnico pediu para apagar as medidas, notas e fotos do PCM
 * anterior em vez de levá-las para o novo ("Fora do PCM atual"). É o caminho da restauração:
 * 1. nada pode estar gravando (fila, diário, foto, cota, importação);
 * 2. cópia automática COMPLETA do estado atual (backup .json, com as fotos), guardada no
 *    aparelho — aparece em "Restaurar backup" e restaura tudo como estava;
 * 3. cópia + PCM novo numa transação só, conferindo que nada mudou desde a cópia. Se falhar,
 *    nada muda.
 */
import type { Importacao } from '../db/esquema.ts';
import { VERSAO_BANCO } from '../db/esquema.ts';
import {
  DadosMudaramDuranteRestauracao,
  gravarRestauracao,
  impressaoDe,
  lerTudo,
  type CopiaAntesDeRestaurar,
  type PreviaImportacao,
} from '../db/repositorio.ts';
import { registrosNoDiario } from '../db/edicao.ts';
import {
  filaDeGravacao,
  outraOperacaoCritica,
  semEspaco,
  semRecarregarDurante,
} from '../db/salvamento.ts';
import { gerarBackup } from './backup.ts';
import { nomeDaCopiaAntesDeTrocar } from './nomes.ts';
import { VERSAO_APP } from './preparar.ts';
import { CHAVE_RESTAURADO, ErroAoRestaurar, prontoParaRestaurar } from './restaurar.ts';
import { comTelaAcesa } from './telaAcesa.ts';
import { estaTrocando, marcarTrocando } from './trocando.ts';

export const MENSAGEM_TROCA = {
  pendente:
    'Ainda há medidas ou fotos sendo salvas no aparelho. Espere aparecer “Salvo no aparelho” e tente de novo. Nada foi alterado.',
  mudou:
    'As medidas mudaram enquanto o app trocava o PCM (o app está aberto em outra janela?). Nada foi alterado. Feche a outra janela e tente de novo.',
  semEspaco:
    'Celular sem espaço para guardar a cópia e trocar o PCM. Nada foi alterado. Apague fotos e vídeos do celular (fora do app) ou baixe e apague uma cópia antiga em “Restaurar backup”.',
  gravar: 'Não consegui gravar no aparelho. Nada foi alterado. Feche e abra o app e tente de novo.',
};

export type EtapaDoZero =
  | { etapa: 'copiando'; feitas: number; total: number }
  | {
      etapa: 'gravando';
    };

export async function trocarPcmDoZero(
  importacao: Importacao,
  previa: PreviaImportacao,
  aoEtapa: (e: EtapaDoZero) => void = () => {},
): Promise<{ copia: CopiaAntesDeRestaurar | null }> {
  if (!previa.descartarDados) throw new Error('Prévia sem "começar do zero".');
  if (estaTrocando() || !(await prontoParaRestaurar()))
    throw new ErroAoRestaurar(MENSAGEM_TROCA.pendente);
  // Daqui até o fim, o app fica na tela de importar: nada de medir o que vai ser apagado.
  marcarTrocando(true);
  try {
    return await comTelaAcesa(() =>
      semRecarregarDurante(async () => {
        const atual = await lerTudo();
        const esperado = impressaoDe(atual);
        let copia: CopiaAntesDeRestaurar | null = null;
        if (
          atual.importacoes.length +
            atual.medicoes.length +
            atual.notas.length +
            atual.fotos.length >
          0
        ) {
          aoEtapa({ etapa: 'copiando', feitas: 0, total: atual.fotos.length });
          const agora = new Date();
          const arquivo = await gerarBackup(atual, {
            criadoEm: agora,
            esquemaDb: VERSAO_BANCO,
            app: VERSAO_APP,
            aoProgredir: (feitas, total) => aoEtapa({ etapa: 'copiando', feitas, total }),
          });
          const anterior = atual.importacoes.find((i) => i.id === atual.importacaoAtual);
          copia = {
            nome: nomeDaCopiaAntesDeTrocar(agora),
            criadaEm: agora.toISOString(),
            arquivo,
            motivo: `Antes de trocar o PCM do zero${anterior ? ` — ${anterior.nomeArquivo}` : ''}`,
          };
        }
        // Alguma edição chegou no meio (outra janela)? Então não troca.
        // (cotas e fotos na fila contam; a própria troca é 1 operação crítica)
        await filaDeGravacao.descarregar();
        if (
          filaDeGravacao.pendentes() > 0 ||
          registrosNoDiario().length > 0 ||
          outraOperacaoCritica(1)
        )
          throw new ErroAoRestaurar(MENSAGEM_TROCA.mudou);
        aoEtapa({ etapa: 'gravando' });
        await gravarRestauracao(
          {
            importacaoAtual: importacao.id,
            importacoes: [importacao],
            equipamentos: previa.plano.equipamentos,
            itens: previa.plano.itens,
            medicoes: [],
            notas: [],
            fotos: [],
          },
          { esperado, copia },
        );
        try {
          localStorage.setItem(CHAVE_RESTAURADO, new Date().toISOString());
        } catch {
          // sem localStorage: outra janela aberta só vê o PCM novo ao reabrir
        }
        return { copia };
      }),
    );
  } catch (e) {
    console.error('Troca do PCM do zero não feita', e);
    if (e instanceof ErroAoRestaurar) throw e;
    if (e instanceof DadosMudaramDuranteRestauracao)
      throw new ErroAoRestaurar(MENSAGEM_TROCA.mudou);
    throw new ErroAoRestaurar(semEspaco(e) ? MENSAGEM_TROCA.semEspaco : MENSAGEM_TROCA.gravar);
  } finally {
    marcarTrocando(false);
  }
}
