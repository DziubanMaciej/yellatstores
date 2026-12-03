// Talks to the Worker's API (docs/data_layout.md#api). No DOM; fetch and the secret are passed in,
// so it can be tested in Node.

// kind: 'secret' (wrong or missing secret), 'not-found' (no such account), 'network' (no
// connection or the server failed).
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
    if (!response.ok) {
      throw new ApiError('network', `HTTP ${response.status}`);
    }
    return response.json();
  }
  const items = async (promise) => (await promise).items;
  return {
    createAccount: async () => (await request('POST', 'accounts')).id,
    getItems: (account) => items(request('GET', `accounts/${account}/items`)),
    addItems: (account, list) => items(request('POST', `accounts/${account}/items`, { items: list })),
    deleteItem: (account, name) => items(request('DELETE', `accounts/${account}/items/${encodeURIComponent(name)}`)),
    finishShopping: (account, store, bought) => items(request('POST', `accounts/${account}/shopping`, { store, bought })),
    pushKey: async () => (await request('GET', 'push-key')).key,
    subscribe: (account, subscription) => request('POST', `accounts/${account}/subscriptions`, subscription),
  };
}
