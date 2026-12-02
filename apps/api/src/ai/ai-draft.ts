/**
 * Fuso de Portugal: o modelo devolve data e hora LOCAIS; a conversão para UTC
 * (com hora de verão) é feita aqui, porque um LLM não é fiável a fazer contas de fusos.
 */

export const TIME_ZONE = 'Europe/Lisbon';

/** Partes da data/hora de um instante, em Portugal. */
function lisbonParts(at: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

/** "2030-07-10" + "21:00" em Portugal → ISO UTC (trata a hora de verão). */
export function lisbonToUtcIso(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (h > 23 || mi > 59) return null;

  const wanted = Date.UTC(y, mo - 1, da, h, mi);
  // O instante cuja hora em Portugal é a pedida: tirar o desvio de Portugal nesse dia.
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = lisbonParts(new Date(guess));
    const shown = Date.parse(`${p.date}T${p.time}:00Z`);
    guess += wanted - shown;
  }
  const check = lisbonParts(new Date(guess));
  // Datas que não existem (31 de fevereiro) ou horas que não existem (mudança de hora).
  if (
    check.date !== date ||
    check.time !== `${String(h).padStart(2, '0')}:${t[2]}`
  ) {
    return null;
  }
  return new Date(guess).toISOString();
}
