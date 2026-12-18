import React, { useEffect, useState } from 'react';

export function RiderDashboard({ token }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  async function loadOrders() {
    try {
      const response = await fetch('/api/rider/orders', { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load orders.');
      setOrders(data.orders || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
    const timer = setInterval(loadOrders, 5000);
    return () => clearInterval(timer);
  }, [token]);

  async function updateStatus(orderId, status) {
    setBusyId(orderId);
    setError('');
    try {
      const response = await fetch(`/api/rider/orders/${orderId}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update order.');
      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const activeOrders = orders.filter(order =>
    ['rider_assigned', 'picked_up'].includes(order.status)
  );
  const deliveredOrders = orders.filter(order => order.status === 'delivered');
  const currentLocation = orders.find(order =>
    ['rider_assigned', 'picked_up'].includes(order.status)
  ) || orders[0];

  return (
    <section className="rider-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">RIDER WORKSPACE</p>
          <h2>My Deliveries</h2>
          <p>Track your assigned deliveries and update their progress.</p>
        </div>
        <button type="button" onClick={loadOrders}>Refresh</button>
      </div>

      {error && <p className="dashboard-error" role="alert">{error}</p>}

      <div className="status-grid">
        <article className="status-card"><span>Total Orders</span><strong>{orders.length}</strong></article>
        <article className="status-card"><span>Active Orders</span><strong>{activeOrders.length}</strong></article>
        <article className="status-card"><span>Delivered</span><strong>{deliveredOrders.length}</strong></article>
      </div>

      {currentLocation && (
        <div className="rider-location-card">
          <h3>Current Rider Location</h3>
          <p>Latitude: {Number(currentLocation.rider_latitude).toFixed(6)}</p>
          <p>Longitude: {Number(currentLocation.rider_longitude).toFixed(6)}</p>
        </div>
      )}

      <div className="orders-heading">
        <h3>My Order History</h3>
        <span>{orders.length} orders</span>
      </div>

      {loading ? (
        <p>Loading your deliveries...</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr><th>Order</th><th>Store</th><th>Amount</th><th>Status</th><th>Last Updated</th><th>Action</th></tr>
            </thead>
            <tbody>
              {orders.map(order => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>{order.store_name}</td>
                  <td>₹{Number(order.amount).toFixed(2)}</td>
                  <td><span className={`order-status ${order.status}`}>{order.status.replaceAll('_', ' ')}</span></td>
                  <td>{new Date(order.updated_at).toLocaleString()}</td>
                  <td>
                    {order.status === 'rider_assigned' && (
                      <button type="button" disabled={busyId === order.id}
                        onClick={() => updateStatus(order.id, 'picked_up')}>
                        {busyId === order.id ? 'Updating...' : 'Mark Picked Up'}
                      </button>
                    )}
                    {order.status === 'picked_up' && (
                      <button type="button" disabled={busyId === order.id}
                        onClick={() => updateStatus(order.id, 'delivered')}>
                        {busyId === order.id ? 'Updating...' : 'Mark Delivered'}
                      </button>
                    )}
                    {order.status === 'delivered' && <span>Completed</span>}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan="6">No deliveries assigned yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
