import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, Stack } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useQuery } from '@tanstack/react-query';
import { authApi, residentApi } from '../../api/endpoints';
import { PageHeader, QueryView } from '../../components/common';
import { RequestTable } from '../../components/RequestTable';

export function MyRequestsPage() {
  const query = useQuery({ queryKey: ['resident', 'requests'], queryFn: residentApi.requests });
  const scope = useQuery({ queryKey: ['scope'], queryFn: authApi.scope });
  const pending = (scope.data?.apartments ?? []).filter((a) => !a.confirmed);
  const confirmed = (scope.data?.apartments ?? []).filter((a) => a.confirmed);
  return (
    <>
      <PageHeader title="Мои заявки" subtitle="Обращения в управляющую компанию"
                  action={<Button variant="contained" startIcon={<AddIcon />} component={RouterLink} to="/my/requests/new"
                                  disabled={scope.isSuccess && confirmed.length === 0}>
                    Новая заявка</Button>} />
      {pending.length > 0 ? (
        <Stack spacing={1} sx={{ mb: 2 }}>
          {pending.map((a) => (
            <Alert key={a.apartmentId} severity="info">
              {a.address}, кв. {a.number}: управляющая компания ещё не подтвердила привязку.
              После подтверждения можно подавать заявки и передавать показания счётчиков.
            </Alert>
          ))}
        </Stack>
      ) : null}
      <QueryView query={query} empty="Вы ещё не подавали заявок">
        {(rows) => <RequestTable rows={rows} />}
      </QueryView>
    </>
  );
}
