// Talks to the Worker's API (docs/data_layout.md#api). No DOM; fetch and the secret are passed in,
// so it can be tested in Node.

// kind: 'secret' (wrong or missing secret), 'not-found' (no such account), 'name-taken' (another
// list has that name), 'network' (no connection or the server failed).
export class ApiError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

export function createApi({ fetch, secret }) {
  async function request(method, path, body) {
    let response;
    try {
      response = await fetch(`/api/${path}`, {
        method,
        headers: { authorization: `Bearer ${secret()}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new ApiError('network', error.message);
    }
    if (response.status === 401) {
      throw new ApiError('secret', 'wrong secret');
    }
    if (response.status === 404) {
      throw new ApiError('not-found', 'no such account');
    }
    if (response.status === 409) {
      throw new ApiError('name-taken', 'name taken');
    }
    if (!response.ok) {
      throw new ApiError('network', `HTTP ${response.status}`);
    }
    return response.json();
  }
  // The list calls resolve to { name (the list's), items }.
  return {
    createAccount: async (name) => (await request('POST', 'accounts', { name })).id,
    getItems: (account) => request('GET', `accounts/${account}/items`),
    addItems: (account, list) => request('POST', `accounts/${account}/items`, { items: list }),
    deleteItem: (account, name) => request('DELETE', `accounts/${account}/items/${encodeURIComponent(name)}`),
    finishShopping: (account, store, bought) => request('POST', `accounts/${account}/shopping`, { store, bought }),
    pushKey: async () => (await request('GET', 'push-key')).key,
    subscribe: (account, subscription) => request('POST', `accounts/${account}/subscriptions`, subscription),
    unsubscribe: (account, endpoint) => request('DELETE', `accounts/${account}/subscriptions`, { endpoint }),
  };
}
