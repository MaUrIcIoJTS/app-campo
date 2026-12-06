import { useEffect, useMemo } from 'preact/hooks';

/** URL temporária do blob, revogada quando o componente sai da tela. */
export function useUrl(blob: Blob): string {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return url;
}
