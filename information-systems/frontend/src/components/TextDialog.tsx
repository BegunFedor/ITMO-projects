import { useEffect, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, TextField } from '@mui/material';
import { maxLength, minLength, required, useValidation } from '../validation';

interface Props {
  open: boolean;
  title: string;
  label: string;
  hint?: string;
  submitLabel?: string;
  minLength?: number;
  maxLength?: number;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (text: string) => void;
}

export function TextDialog({
  open, title, label, hint, submitLabel = 'Отправить', minLength: min = 1, maxLength: max = 2000, busy, onClose, onSubmit,
}: Props) {
  const [text, setText] = useState('');
  const v = useValidation({ text }, { text: [required, minLength(min), maxLength(max)] });
  const { reset } = v;
  useEffect(() => {
    if (open) {
      setText('');
      reset();
    }
  }, [open, reset]);
  const field = v.field('text');
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        {hint ? <DialogContentText sx={{ mb: 2 }}>{hint}</DialogContentText> : null}
        <TextField autoFocus fullWidth multiline minRows={3} label={label} value={text}
                   onChange={(e) => setText(e.target.value)} onBlur={field.onBlur} error={field.error}
                   helperText={field.helperText ?? (min > 1 ? `Не менее ${min} символов` : `${text.trim().length} / ${max}`)} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Отмена</Button>
        <Button variant="contained" disabled={busy}
                onClick={() => { if (v.submit()) onSubmit(text.trim()); }}>{submitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
