
import React, { useEffect, useState } from 'react';

export function AdminDashboard({ token }) {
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
      const response = await fetch('/api/orders', { headers });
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

  async function updateOrder(id, action) {
    setBusyId(id);
    setError('');

    try {
      const response = await fetch(`/api/orders/${id}/${action}`, {
        method: 'POST',
        headers
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Action failed.');
      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const statuses = [
    'placed',
    'accepted',
    'rider_assigned',
    'picked_up',
    'delivered',
    'cancelled'
  ];

  const counts = statuses.reduce((result, status) => {
    result[status] = orders.filter(order => order.status === status).length;
    return result;
  }, {});

  return (
    <section className="admin-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">OPERATIONS OVERVIEW</p>
          <h2>Admin Dashboard</h2>
          <p>Monitor and manage all delivery orders.</p>
        </div>
        <button type="button" onClick={loadOrders}>Refresh</button>
      </div>

      {error && <p className="dashboard-error" role="alert">{error}</p>}

      <div className="status-grid">
        {statuses.map(status => (
          <article className="status-card" key={status}>
            <span>{status.replaceAll('_', ' ')}</span>
            <strong>{counts[status] || 0}</strong>
          </article>
        ))}
      </div>

      <div className="orders-heading">
        <h3>Recent Orders</h3>
        <span>{orders.length} total</span>
      </div>

      {loading ? (
        <p>Loading orders...</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Store</th>
                <th>Rider</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(order => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>{order.store_name}</td>
                  <td>{order.rider_name || 'Unassigned'}</td>
                  <td>₹{Number(order.amount).toFixed(2)}</td>
                  <td>
                    <span className={`order-status ${order.status}`}>
                      {order.status.replaceAll('_', ' ')}
                    </span>
                  </td>
                  <td>
                    {order.status === 'placed' && (
                      <button
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, 'accept')}
                      >
                        Accept
                      </button>
                    )}
                    {['placed', 'accepted'].includes(order.status) && (
                      <button
                        className="cancel-button"
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, 'cancel')}
                      >
                        Cancel
                      </button>
                    )}
                    {order.status === 'accepted' && (
                      <button
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, 'assign')}
                      >
                        Retry assignment
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr><td colSpan="6">No orders found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
