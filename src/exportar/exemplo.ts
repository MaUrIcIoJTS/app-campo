/**
 * Monta o .xlsx do PCM de exemplo (`dominio/exemplo.ts`) no próprio aparelho, sem internet.
 * Carregar com `import()`: SheetJS é pesado e só entra aqui (já está no cache offline).
 */
import * as XLSX from 'xlsx';
import { abasDoExemplo } from '../dominio/exemplo.ts';
import { NOME_DO_EXEMPLO } from '../dominio/nomeDoExemplo.ts';

export function bytesDoExemplo(): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const { nome, linhas } of abasDoExemplo()) {
    const ws = XLSX.utils.aoa_to_sheet(linhas);
    ws['!cols'] = [{ wch: 36 }, { wch: 26 }, { wch: 34 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, nome);
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array;
}

export function arquivoDoExemplo(): File {
  return new File([bytesDoExemplo() as BlobPart], NOME_DO_EXEMPLO, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
