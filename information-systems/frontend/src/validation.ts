import { useCallback, useMemo, useState } from 'react';

export type Rule = (value: string) => string | null;

export const required: Rule = (v) => (v.trim() ? null : 'Обязательное поле');

export const minLength = (n: number): Rule => (v) =>
  v.trim() && v.trim().length < n ? `Не менее ${n} символов` : null;

export const maxLength = (n: number): Rule => (v) =>
  v.trim().length > n ? `Не более ${n} символов` : null;

export const pattern = (re: RegExp, message: string): Rule => (v) =>
  v.trim() && !re.test(v.trim()) ? message : null;

export const loginRule = pattern(/^[A-Za-z0-9_.-]{3,50}$/, 'Латиница, цифры, точка, дефис, подчёркивание; 3–50 символов');
export const phoneRule = pattern(/^\+?[0-9() -]{5,20}$/, 'Неверный формат телефона');
export const emailRule = pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Неверный адрес e-mail');

export const nonNegativeNumber: Rule = (v) => {
  if (!v.trim()) return null;
  const n = Number(v.replace(',', '.'));
  if (!Number.isFinite(n)) return 'Введите число';
  if (n < 0) return 'Значение не может быть отрицательным';
  if (!/^\d{1,9}([.,]\d{1,3})?$/.test(v.trim())) return 'Не более 3 знаков после запятой';
  return null;
};

export const notLessThan = (min: number | null, message: string): Rule => (v) => {
  if (min === null || !v.trim()) return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n < min ? message : null;
};

export const futureDate: Rule = (v) => {
  if (!v) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(v) <= today ? 'Дата должна быть позже сегодняшней' : null;
};

export const futureDateTime: Rule = (v) => (v && new Date(v) <= new Date() ? 'Укажите время в будущем' : null);

export const sameAs = (other: string, message: string): Rule => (v) => (v && v !== other ? message : null);

export function check(value: string, rules: Rule[]): string | null {
  for (const rule of rules) {
    const error = rule(value);
    if (error) return error;
  }
  return null;
}

export function useValidation<K extends string>(values: Record<K, string>, rules: Record<K, Rule[]>) {
  const [touched, setTouched] = useState<Partial<Record<K, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);

  const errors = useMemo(() => {
    const result = {} as Record<K, string | null>;
    (Object.keys(rules) as K[]).forEach((key) => {
      result[key] = check(values[key] ?? '', rules[key]);
    });
    return result;
  }, [values, rules]);

  const valid = (Object.values(errors) as (string | null)[]).every((e) => e === null);

  const field = useCallback((key: K) => {
    const shown = (touched[key] || submitted) && errors[key];
    return {
      error: Boolean(shown),
      helperText: shown || undefined,
      onBlur: () => setTouched((t) => ({ ...t, [key]: true })),
    };
  }, [errors, touched, submitted]);

  const submit = useCallback(() => {
    setSubmitted(true);
    return valid;
  }, [valid]);

  const reset = useCallback(() => {
    setTouched({});
    setSubmitted(false);
  }, []);

  return { errors, valid, field, submit, reset };
}
