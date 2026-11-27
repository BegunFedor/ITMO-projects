import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { authApi } from '../api/endpoints';
import { maxLength, minLength, required, sameAs, useValidation } from '../validation';
import { useFeedback } from './Feedback';

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const feedback = useFeedback();
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const v = useValidation(form, {
    current: [required],
    next: [required, minLength(6), maxLength(100),
      (x: string) => (x && x === form.current ? 'Новый пароль совпадает с текущим' : null)],
    repeat: [required, sameAs(form.next, 'Пароли не совпадают')],
  });
  const mutation = useMutation({
    mutationFn: () => authApi.changePassword(form.current, form.next),
    onSuccess: () => {
      feedback.success('Пароль изменён');
      onClose();
    },
    onError: feedback.error,
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Смена пароля</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        <Stack spacing={2}>
          <TextField type="password" label="Текущий пароль" value={form.current} onChange={set('current')}
                     autoFocus {...v.field('current')} />
          <TextField type="password" label="Новый пароль" value={form.next} onChange={set('next')}
                     {...v.field('next')} helperText={v.field('next').helperText ?? 'Не менее 6 символов'} />
          <TextField type="password" label="Повторите новый пароль" value={form.repeat} onChange={set('repeat')}
                     {...v.field('repeat')} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Отмена</Button>
        <Button variant="contained" disabled={mutation.isPending}
                onClick={() => { if (v.submit()) mutation.mutate(); }}>Сменить</Button>
      </DialogActions>
    </Dialog>
  );
}
