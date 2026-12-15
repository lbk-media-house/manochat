import { describe, it, expect, afterAll } from 'vitest';

const TZ_ORIGINAL = process.env.TZ;
process.env.TZ = 'UTC';
afterAll(() => { process.env.TZ = TZ_ORIGINAL; });

const { APP_TIME_ZONE, formatDate, formatDateTime, formatDateTimeFull } = await import('@/lib/format-date');

const OCULTADO_EM = '2026-08-25T20:23:13.315Z';

describe('formatação de data na UI', () => {
  it('fixa o fuso em São Paulo', () => {
    expect(APP_TIME_ZONE).toBe('America/Sao_Paulo');
  });

  it('mostra o horário do Teste, não o do servidor', () => {
    expect(formatDateTime(OCULTADO_EM)).toBe('25/08/2026, 17:23');
  });

  it('não depende do fuso do processo - o fuso é explícito, não ambiente', () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = 'UTC';
      const emUtc = formatDateTime(OCULTADO_EM);
      process.env.TZ = 'Asia/Tokyo';
      const emTokyo = formatDateTime(OCULTADO_EM);
      expect(emUtc).toBe('25/08/2026, 17:23');
      expect(emTokyo).toBe('25/08/2026, 17:23');
    } finally {
      process.env.TZ = original;
    }
  });

  it('a versão com segundos mantém o formato longo da tabela de eventos', () => {
    expect(formatDateTimeFull(OCULTADO_EM)).toBe('25/08/2026, 17:23:13');
  });

  it('só data, para a coluna "Desde" das publicações moderadas', () => {
    expect(formatDate(OCULTADO_EM)).toBe('25/08/2026');
  });

  it('vira o dia quando o instante UTC cai na madrugada', () => {
    expect(formatDateTime('2026-08-26T02:00:00.000Z')).toBe('25/08/2026, 23:00');
    expect(formatDate('2026-08-26T02:00:00.000Z')).toBe('25/08/2026');
  });

  it('aceita Date, string ISO e epoch', () => {
    const esperado = '25/08/2026, 17:23';
    expect(formatDateTime(new Date(OCULTADO_EM))).toBe(esperado);
    expect(formatDateTime(OCULTADO_EM)).toBe(esperado);
    expect(formatDateTime(Date.parse(OCULTADO_EM))).toBe(esperado);
  });
});
