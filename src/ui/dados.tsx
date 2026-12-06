import { createContext, type ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { chaveDoDiario } from '../db/diario.ts';
import {
  lerRegistro,
  maisNovo,
  pendentesMaisNovos,
  reaplicarDiario,
  registrarMedicao,
  registrarNota,
} from '../db/edicao.ts';
import type { ItemDb, Medicao } from '../db/esquema.ts';
import {
  apagarItemManual,
  carregarDados,
  ItemComDados,
  gravarItemManual,
  completarCroquis,
  marcarUltimoBackup,
  type Dados,
  type UltimoBackup,
} from '../db/repositorio.ts';
import { emOperacaoCritica, filaDeGravacao } from '../db/salvamento.ts';
import { novaNota } from '../dominio/medicao.ts';
import { CHAVE_RESTAURADO } from '../exportar/restaurar.ts';

interface ContextoDados {
  dados: Dados | null;
  erro: string | null;
  recarregar: () => Promise<void>;
  /** Edição da medição: tela e diário na hora, IndexedDB em até ~300 ms. */
  alterarMedicao: (itemId: string, mudar: (atual: Medicao | undefined) => Medicao) => void;
  alterarNota: (equipamentoId: string, observacao: string) => void;
  /** Foto gravada (+1) ou apagada (−1) no banco: lista e ficha atualizam a contagem. */
  contarFoto: (alvoId: string, delta: 1 | -1) => void;
  /** Backup baixado/compartilhado agora: "Último backup: agora há pouco". */
  marcarBackup: (ultimo: UltimoBackup) => Promise<void>;
  /** Item criado em campo: aparece na ficha só depois de gravado no disco. */
  adicionarItem: (item: ItemDb) => Promise<void>;
  /** Apaga um item criado em campo sem medida nem foto (`ItemComDados` se tiver). */
  apagarItem: (item: ItemDb) => Promise<void>;
}

const Contexto = createContext<ContextoDados>({
  dados: null,
  erro: null,
  recarregar: async () => {},
  alterarMedicao: () => {},
  alterarNota: () => {},
  contarFoto: () => {},
  marcarBackup: async () => {},
  adicionarItem: async () => {},
  apagarItem: async () => {},
});

/**
 * O que o banco não confirmou (ainda no diário e mais novo) vai para a tela e de novo para a
 * fila — que tenta gravar e mostra "⚠ Não salvou" se o banco continuar recusando.
 */
function comPendentesDoDiario(d: Dados): Dados {
  const pendentes = pendentesMaisNovos(d.medicoes, d.notas);
  if (pendentes.medicoes.length === 0 && pendentes.notas.length === 0) return d;
  const medicoes = new Map(d.medicoes);
  const notas = new Map(d.notas);
  for (const m of pendentes.medicoes) {
    medicoes.set(m.itemId, m);
    registrarMedicao(m);
  }
  for (const n of pendentes.notas) {
    notas.set(n.equipamentoId, n);
    registrarNota(n);
  }
  return { ...d, medicoes, notas };
}

export function ProvedorDados({ children }: { children: ComponentChildren }) {
  const [dados, setEstado] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Edições seguidas (antes de redesenhar) partem sempre da versão mais nova, não da renderizada.
  const atualRef = useRef<Dados | null>(null);
  const setDados = useCallback((d: Dados) => {
    atualRef.current = d;
    setEstado(d);
  }, []);

  const recarregar = useCallback(async () => {
    try {
      await filaDeGravacao.descarregar(); // o banco tem que ter o que está na tela
      try {
        // Ao abrir e depois de restaurar: croqui que falta (PCM ou backup de antes dele).
        await completarCroquis();
      } catch (e) {
        console.error('Croquis não completados (fica para a próxima abertura)', e);
      }
      setDados(comPendentesDoDiario(await carregarDados()));
      setErro(null);
    } catch (e) {
      console.error(e);
      setErro('Não consegui abrir os dados do aparelho. Feche e abra o app de novo.');
    }
  }, [setDados]);

  useEffect(() => {
    void (async () => {
      try {
        await reaplicarDiario(); // o que o Android matou antes de chegar ao banco
      } catch (e) {
        console.error('Diário não reaplicado (fica para a próxima abertura)', e);
      }
      await recarregar();
    })();
  }, [recarregar]);

  // App aberto em duas janelas (ícone + aba do Chrome): cada edição da outra chega pelo
  // diário. Sem isto, a próxima edição aqui gravaria o item inteiro sem o campo dela.
  useEffect(() => {
    const deOutraJanela = (e: StorageEvent) => {
      // A outra janela restaurou um backup: tudo mudou.
      if (e.key === CHAVE_RESTAURADO) return void recarregar();
      const chave = chaveDoDiario(e.key);
      const d = atualRef.current;
      if (!chave || !e.newValue || !d) return;
      let valor: unknown;
      try {
        valor = JSON.parse(e.newValue);
      } catch {
        return;
      }
      const r = lerRegistro(chave, valor);
      if (r?.tipo === 'medicao' && maisNovo(r.valor, d.medicoes.get(r.valor.itemId)))
        setDados({ ...d, medicoes: new Map(d.medicoes).set(r.valor.itemId, r.valor) });
      if (r?.tipo === 'nota' && maisNovo(r.valor, d.notas.get(r.valor.equipamentoId)))
        setDados({ ...d, notas: new Map(d.notas).set(r.valor.equipamentoId, r.valor) });
    };
    window.addEventListener('storage', deOutraJanela);
    return () => window.removeEventListener('storage', deOutraJanela);
  }, [setDados, recarregar]);

  const alterarMedicao = useCallback(
    (itemId: string, mudar: (m: Medicao | undefined) => Medicao) => {
      const d = atualRef.current;
      if (!d) return;
      const nova = mudar(d.medicoes.get(itemId));
      registrarMedicao(nova);
      setDados({ ...d, medicoes: new Map(d.medicoes).set(itemId, nova) });
    },
    [setDados],
  );

  const alterarNota = useCallback(
    (equipamentoId: string, observacao: string) => {
      const d = atualRef.current;
      if (!d) return;
      const nota = novaNota(equipamentoId, observacao, d.notas.get(equipamentoId));
      registrarNota(nota);
      setDados({ ...d, notas: new Map(d.notas).set(equipamentoId, nota) });
    },
    [setDados],
  );

  const contarFoto = useCallback(
    (alvoId: string, delta: 1 | -1) => {
      const d = atualRef.current;
      if (!d) return;
      const fotosPorAlvo = new Map(d.fotosPorAlvo);
      const n = (fotosPorAlvo.get(alvoId) ?? 0) + delta;
      if (n > 0) fotosPorAlvo.set(alvoId, n);
      else fotosPorAlvo.delete(alvoId);
      setDados({ ...d, fotosPorAlvo });
    },
    [setDados],
  );

  const marcarBackup = useCallback(
    async (ultimo: UltimoBackup) => {
      await marcarUltimoBackup(ultimo);
      const d = atualRef.current;
      if (d) setDados({ ...d, ultimoBackup: ultimo });
    },
    [setDados],
  );

  const adicionarItem = useCallback(
    async (item: ItemDb) => {
      await gravarItemManual(item);
      const d = atualRef.current;
      if (!d) return;
      const lista = [...(d.itensPorEquipamento.get(item.equipamentoId) ?? []), item].sort(
        (a, b) => a.ordem - b.ordem,
      );
      setDados({
        ...d,
        itensPorEquipamento: new Map(d.itensPorEquipamento).set(item.equipamentoId, lista),
      });
    },
    [setDados],
  );

  const apagarItem = useCallback(
    async (item: ItemDb) => {
      // Medida ainda na fila chegaria ao banco depois: o banco confere com ela já gravada.
      await filaDeGravacao.descarregar();
      // Foto gravando (pode ser deste item): recusa; o técnico tenta depois do "Salvo".
      if (emOperacaoCritica()) throw new ItemComDados();
      await apagarItemManual(item.id);
      const d = atualRef.current;
      if (!d) return;
      const lista = (d.itensPorEquipamento.get(item.equipamentoId) ?? []).filter(
        (i) => i.id !== item.id,
      );
      const medicoes = new Map(d.medicoes);
      medicoes.delete(item.id);
      setDados({
        ...d,
        medicoes,
        itensPorEquipamento: new Map(d.itensPorEquipamento).set(item.equipamentoId, lista),
      });
    },
    [setDados],
  );

  const valor = useMemo(
    () => ({
      dados,
      erro,
      recarregar,
      alterarMedicao,
      alterarNota,
      contarFoto,
      marcarBackup,
      adicionarItem,
      apagarItem,
    }),
    [
      dados,
      erro,
      recarregar,
      alterarMedicao,
      alterarNota,
      contarFoto,
      marcarBackup,
      adicionarItem,
      apagarItem,
    ],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export const useDados = () => useContext(Contexto);
