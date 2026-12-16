import React, { useEffect, useState } from 'react';

export function CreateOrder({ token }) {
  const [stores, setStores] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/stores', {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setStores(result.stores);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [token]);

  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const order = Object.fromEntries(
      ['storeId', 'latitude', 'longitude', 'amount'].map(name => [name, Number(values.get(name))])
    );
    setPending(true);
    setNotice('');
    setError('');
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(order)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setNotice(`Order #${result.order.id} placed.`);
      form.reset();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="create-order">
      <h2>Create order</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {stores?.length === 0 && <p>No stores are available. Run the database seed first.</p>}
      {!stores && !error && <p>Loading stores…</p>}
      {stores?.length > 0 && (
        <form onSubmit={create}>
          <label>Store
            <select name="storeId" defaultValue="" required>
              <option value="" disabled>Select a store</option>
              {stores.map(store => <option value={store.id} key={store.id}>{store.name}</option>)}
            </select>
          </label>
          <label>Customer latitude
            <input name="latitude" type="number" min="-90" max="90" step="any" required />
          </label>
          <label>Customer longitude
            <input name="longitude" type="number" min="-180" max="180" step="any" required />
          </label>
          <label>Amount (₹)
            <input name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" required />
          </label>
          <button disabled={pending}>{pending ? 'Creating…' : 'Create order'}</button>
        </form>
      )}
    </section>
  );
}
