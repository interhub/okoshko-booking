import type { WebhookDelivery, WebhookPayload } from '../../../shared/contract.ts';
import { useLoad } from '../api/useLoad.ts';
import { LoadError } from './LoadError.tsx';
import { useRefresh } from './useRefresh.ts';

const TYPE_LABELS: Record<WebhookPayload['type'], string> = {
  'booking.created': 'Новая запись',
  'booking.cancelled': 'Отмена',
};

/** Reasons the sender writes in words; HTTP codes are shown as they are. */
const ERROR_LABELS: Record<string, string> = {
  timeout: 'внешняя система не ответила вовремя',
  'no connection': 'нет связи с внешней системой',
};

function describeStatus({ status, attempts, lastError }: WebhookDelivery): string {
  if (status === 'delivered') return 'доставлено';
  if (status === 'pending') return attempts > 0 ? `ждёт отправки, попытка ${attempts}` : 'ждёт отправки';
  return lastError ? `не доставлено: ${ERROR_LABELS[lastError] ?? lastError}` : 'не доставлено';
}

function formatStart({ startsAt, timezone }: WebhookPayload['data']): string {
  const options = { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: timezone } as const;
  return new Intl.DateTimeFormat('ru-RU', options).format(new Date(startsAt));
}

function Delivery({ delivery }: { delivery: WebhookDelivery }) {
  const { data } = delivery.payload;
  return (
    <li className="delivery">
      <p>
        <b>{TYPE_LABELS[delivery.type]}</b>: {data.client.firstName} {data.client.lastName}, {formatStart(data)}
      </p>
      <p className="muted">{describeStatus(delivery)}</p>
      <details>
        <summary>Данные в JSON</summary>
        <pre>{JSON.stringify(delivery.payload, null, 2)}</pre>
      </details>
    </li>
  );
}

export function WebhookLog() {
  const { data, error, reload } = useLoad<WebhookDelivery[]>('/calendar/webhooks');
  const { isBusy, refresh } = useRefresh(reload);

  return (
    <details className="admin-panel admin-log" open>
      <summary>Что ушло во внешнюю систему</summary>
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!error && !data && <p className="muted">Загружаем события…</p>}
      {data?.length === 0 && <p>Пока ничего не отправлялось. Событие появится после первой записи или отмены.</p>}
      {data && data.length > 0 && (
        <ul>
          {data.map((delivery) => (
            <Delivery key={delivery.eventId} delivery={delivery} />
          ))}
        </ul>
      )}
      {data && (
        <button className="btn btn-plain" type="button" disabled={isBusy} onClick={refresh}>
          {isBusy ? 'Обновляем…' : 'Обновить события'}
        </button>
      )}
    </details>
  );
}
