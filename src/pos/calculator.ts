/**
 * Satış ekranı hesap makinesi: toplama ve çıkarma. eval() kullanılmaz; tüm hesap kuruş cinsinden tam sayıyla
 * yapılır (0,1 + 0,2 gibi ondalık hataları olmaz).
 */

export type Op = '+' | '-';

export interface CalcState {
  /** Girilmiş terimler (işaretleriyle) */
  terms: { op: Op; text: string }[];
  /** Yazılmakta olan sayı, ör. "12,5" */
  current: string;
  currentOp: Op;
}

export const emptyCalc: CalcState = { terms: [], current: '', currentOp: '+' };

const MAX_DIGITS = 9;

/** "12,5" → 1250 kuruş */
export function parseKurus(text: string): number {
  if (!text || text === ',') return 0;
  const [whole, fraction = ''] = text.split(',');
  return Number(whole || '0') * 100 + Number((fraction + '00').slice(0, 2));
}

export function total(state: CalcState): number {
  const sign = (op: Op) => (op === '+' ? 1 : -1);
  return (
    state.terms.reduce((sum, t) => sum + sign(t.op) * parseKurus(t.text), 0) +
    sign(state.currentOp) * parseKurus(state.current)
  );
}

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' | ',' | '+' | '-' | 'C' | '←';

export function press(state: CalcState, key: Key): CalcState {
  switch (key) {
    case 'C':
      return emptyCalc;
    case '←':
      if (state.current) return { ...state, current: state.current.slice(0, -1) };
      if (state.terms.length) {
        const last = state.terms[state.terms.length - 1];
        return { terms: state.terms.slice(0, -1), current: last.text, currentOp: last.op };
      }
      return state;
    case '+':
    case '-':
      if (!state.current) return { ...state, currentOp: key };
      return { terms: [...state.terms, { op: state.currentOp, text: state.current }], current: '', currentOp: key };
    case ',':
      if (state.current.includes(',')) return state;
      return { ...state, current: (state.current || '0') + ',' };
    default: {
      const [whole, fraction] = state.current.split(',');
      if (fraction !== undefined && fraction.length + key.length > 2) return state; // en fazla 2 kuruş hanesi
      if (fraction === undefined && whole.replace(/^0+/, '').length + key.length > MAX_DIGITS) return state;
      const next = state.current === '0' ? key : state.current + key;
      return { ...state, current: next.replace(/^0+(?=\d)/, '') };
    }
  }
}

/** Ekranda gösterilecek ifade, ör. "250 + 30,50 − 10" */
export function expression(state: CalcState): string {
  const parts: string[] = [];
  state.terms.forEach((t, i) => parts.push(i === 0 && t.op === '+' ? t.text : `${t.op === '+' ? '+' : '−'} ${t.text}`));
  if (state.current || state.terms.length === 0) {
    const text = state.current || '0';
    parts.push(parts.length === 0 && state.currentOp === '+' ? text : `${state.currentOp === '+' ? '+' : '−'} ${text}`);
  } else {
    parts.push(state.currentOp === '+' ? '+' : '−');
  }
  return parts.join(' ');
}

/** Hesap makinesine dışarıdan tutar ekler (ör. sepet toplamı). */
export function appendAmount(state: CalcState, kurus: number): CalcState {
  const text = (kurus / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
  const base = state.current ? press(state, '+') : state;
  return { ...base, current: text };
}
