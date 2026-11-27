import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Button, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { authApi, referenceApi } from '../api/endpoints';
import type { OwnershipType } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { errorText, ownershipLabels } from '../i18n/ru';
import {
  emailRule, loginRule, maxLength, minLength, phoneRule, required, sameAs, useValidation,
} from '../validation';
import { AuthShell } from './LoginPage';

export function RegisterPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    login: '', password: '', password2: '', fullName: '', phone: '', email: '', house: '', apartment: '',
  });
  const [ownership, setOwnership] = useState<OwnershipType>('OWNER');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const houses = useQuery({ queryKey: ['houses'], queryFn: referenceApi.houses });
  const apartments = useQuery({
    queryKey: ['apartments', form.house], queryFn: () => referenceApi.apartments(Number(form.house)), enabled: form.house !== '',
  });
  const v = useValidation(form, {
    fullName: [required, minLength(3), maxLength(150)],
    login: [required, loginRule],
    password: [required, minLength(6), maxLength(100)],
    password2: [required, sameAs(form.password, 'Пароли не совпадают')],
    phone: [phoneRule],
    email: [emailRule, maxLength(100)],
    house: [required],
    apartment: [required],
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!v.submit()) return;
    setError(null);
    setBusy(true);
    try {
      setUser(await authApi.register({
        login: form.login.trim(), password: form.password, fullName: form.fullName.trim(),
        phone: form.phone.trim(), email: form.email.trim(), apartmentId: Number(form.apartment), ownership,
      }));
      navigate('/');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Регистрация жителя">
      <Stack component="form" spacing={2} onSubmit={submit} noValidate>
        {error ? <Alert severity="error">{error}</Alert> : null}
        <TextField label="ФИО" value={form.fullName} onChange={set('fullName')} {...v.field('fullName')} />
        <TextField label="Логин" value={form.login} onChange={set('login')} {...v.field('login')}
                   helperText={v.field('login').helperText ?? 'Латиница, цифры, точка, дефис; от 3 символов'} />
        <TextField label="Пароль" type="password" value={form.password} onChange={set('password')} {...v.field('password')}
                   helperText={v.field('password').helperText ?? 'Не менее 6 символов'} />
        <TextField label="Повторите пароль" type="password" value={form.password2} onChange={set('password2')}
                   {...v.field('password2')} />
        <Stack direction="row" spacing={2}>
          <TextField label="Телефон" value={form.phone} onChange={set('phone')} fullWidth {...v.field('phone')} />
          <TextField label="E-mail" value={form.email} onChange={set('email')} fullWidth {...v.field('email')} />
        </Stack>
        <TextField select label="Дом" value={form.house} {...v.field('house')}
                   onChange={(e) => setForm({ ...form, house: e.target.value, apartment: '' })}>
          {(houses.data ?? []).map((h) => <MenuItem key={h.id} value={String(h.id)}>{h.address}</MenuItem>)}
        </TextField>
        <Stack direction="row" spacing={2}>
          <TextField select label="Квартира" value={form.apartment} fullWidth disabled={form.house === ''}
                     {...v.field('apartment')} onChange={set('apartment')}>
            {(apartments.data ?? []).map((a) => <MenuItem key={a.id} value={String(a.id)}>кв. {a.number}</MenuItem>)}
          </TextField>
          <TextField select label="Основание" value={ownership} fullWidth
                     onChange={(e) => setOwnership(e.target.value as OwnershipType)}>
            {(Object.keys(ownershipLabels) as OwnershipType[]).map((o) =>
              <MenuItem key={o} value={o}>{ownershipLabels[o]}</MenuItem>)}
          </TextField>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          После регистрации управляющая компания подтвердит, что вы проживаете в квартире.
        </Typography>
        <Button type="submit" variant="contained" size="large" disabled={busy}>Зарегистрироваться</Button>
        <Typography variant="body2" textAlign="center">
          Уже есть аккаунт? <Link component={RouterLink} to="/login">Войти</Link>
        </Typography>
      </Stack>
    </AuthShell>
  );
}
