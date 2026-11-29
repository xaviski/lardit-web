(() => {
  const poll = document.querySelector('[data-salary-poll]');
  if (!poll?.dataset.endpoint) return;

  const endpoint = new URL(poll.dataset.endpoint, location.href);
  const usesGoogle = endpoint.origin === 'https://script.google.com' &&
    /^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname);
  const form = poll.querySelector('form');
  const input = form.elements.amount;
  const button = form.querySelector('button');
  const message = poll.querySelector('[role="status"]');
  const result = poll.querySelector('[data-poll-result]');
  const storageKey = 'lardit:enquesta-sou:voter';
  const currency = new Intl.NumberFormat('ca-ES', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 2
  });
  const number = new Intl.NumberFormat('ca-ES');
  let voterId;
  let pending = false;
  let googleConnection;

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(saved)) voterId = saved;
  } catch {
    // Storage can be disabled. Retries can still reuse the ID until the page closes.
  }

  function connectToGoogle() {
    const channel = crypto.randomUUID();
    const url = new URL(endpoint);
    url.searchParams.set('origin', location.origin);
    url.searchParams.set('channel', channel);
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Servei de l’enquesta';
    frame.src = url.href;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        window.removeEventListener('message', ready);
        frame.remove();
        reject(new Error('Poll connection timed out'));
      }, 10000);

      function ready(event) {
        const fromGoogle = event.origin === endpoint.origin ||
          /^https:\/\/[\w-]+\.googleusercontent\.com$/.test(event.origin);
        if (!fromGoogle || !event.source || event.data?.type !== 'lardit-poll-ready' || event.data.channel !== channel) return;
        clearTimeout(timeout);
        window.removeEventListener('message', ready);
        resolve({ target: event.source, origin: event.origin, channel });
      }

      window.addEventListener('message', ready);
      poll.append(frame);
    });
  }

  async function requestGoogle(payload) {
    googleConnection ??= connectToGoogle().catch(error => {
      googleConnection = undefined;
      throw error;
    });
    const { target, origin, channel } = await googleConnection;
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        window.removeEventListener('message', receive);
        reject(new Error('Poll request timed out'));
      }, 10000);

      function receive(event) {
        const data = event.data;
        if (event.source !== target || event.origin !== origin || data?.type !== 'lardit-poll-result' ||
            data.channel !== channel || data.id !== id) return;
        clearTimeout(timeout);
        window.removeEventListener('message', receive);
        resolve(data.result);
      }

      window.addEventListener('message', receive);
      target.postMessage({ type: 'lardit-poll-request', channel, id, payload }, origin);
    });
  }

  async function requestHttp(payload) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Poll request failed (${response.status})`);
    return response.json();
  }

  async function request(payload) {
    const stats = await (usesGoogle ? requestGoogle(payload) : requestHttp(payload));
    if (!Number.isSafeInteger(stats?.count) || stats.count < 1 ||
        !Number.isFinite(stats.average) || stats.average < 1 || stats.average > 100000) {
      throw new Error('Invalid poll result');
    }
    return stats;
  }

  function showResult(stats, focus) {
    poll.querySelector('[data-poll-average]').textContent = currency.format(stats.average);
    poll.querySelector('[data-poll-count]').textContent = stats.count === 1
      ? '1 resposta'
      : `${number.format(stats.count)} respostes`;
    message.textContent = '';
    form.hidden = true;
    result.hidden = false;
    if (focus) result.focus();
  }

  function setPending(value) {
    pending = value;
    button.disabled = value;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || form.hidden || !form.reportValidity()) return;

    setPending(true);
    message.textContent = 'S’està enviant la resposta…';
    try {
      voterId ??= crypto.randomUUID();
      try {
        localStorage.setItem(storageKey, voterId);
      } catch {
        // A successful vote still shows the result in this visit.
      }
      showResult(await request({ voterId, amount: input.valueAsNumber }), true);
    } catch {
      message.textContent = 'No hem pogut confirmar la resposta. Torna-ho a provar.';
    } finally {
      setPending(false);
    }
  });

  poll.hidden = false;
  if (voterId) {
    setPending(true);
    request({ voterId })
      .then(stats => showResult(stats, false))
      .catch(() => {
        // Allow a retry with the same ID if the earlier submission did not complete.
      })
      .finally(() => setPending(false));
  }
})();
