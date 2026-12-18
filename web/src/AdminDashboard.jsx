import React, { useEffect, useState } from 'react';

export function AdminDashboard({ token }) {
  const [orders, setOrders] = useState([]);
  const [riders, setRiders] = useState([]);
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

  async function loadRiders() {
    try {
      const response = await fetch('/api/riders', { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load rider locations.');
      setRiders(data.riders || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadOrders();
    loadRiders();
    const timer = setInterval(() => {
      loadOrders();
      loadRiders();
    }, 5000);
    return () => clearInterval(timer);
  }, [token]);

  // Load Leaflet from CDN so the deployed dashboard can render the live map
  // without requiring an additional package installation.
  useEffect(() => {
    if (document.getElementById('leaflet-css')) return;
    const css = document.createElement('link');
    css.id = 'leaflet-css';
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.id = 'leaflet-js';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    const container = document.getElementById('dispatchiq-live-map');
    if (!container || !window.L) return;
    let map = container._leaflet_map;
    if (!map) {
      map = window.L.map(container).setView([21.1458, 79.0882], 12);
      container._leaflet_map = map;
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);
    }
    if (container._rider_layer) container._rider_layer.clearLayers();
    const layer = window.L.layerGroup().addTo(map);
    container._rider_layer = layer;
    riders.forEach(rider => {
      const lat = Number(rider.latitude);
      const lng = Number(rider.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const active = Number(rider.active_orders) > 0;
      const marker = window.L.circleMarker([lat, lng], {
        radius: 9, color: active ? '#b45309' : '#047857',
        fillColor: active ? '#f59e0b' : '#10b981',
        fillOpacity: 0.95, weight: 2
      }).addTo(layer);
      const jobs = Array.isArray(rider.orders) ? rider.orders : [];
      marker.bindPopup(`<strong>${rider.name}</strong><br/>${active ? rider.active_orders + ' active order(s)' : 'Available'}<br/>${jobs.map(job => 'Order #' + job.id + ' · ' + job.status.replaceAll('_', ' ')).join('<br/>') || 'No active orders'}`);
    });
    if (riders.length) {
      const bounds = window.L.latLngBounds(riders
        .filter(r => Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)))
        .map(r => [Number(r.latitude), Number(r.longitude)]));
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.18), { maxZoom: 13 });
    }
  }, [riders]);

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
      await loadRiders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const statuses = ['placed', 'accepted', 'rider_assigned', 'picked_up', 'delivered', 'cancelled'];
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
        <button type="button" onClick={() => { loadOrders(); loadRiders(); }}>Refresh</button>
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
        <h3>Live Rider Map</h3>
        <span>{riders.length} riders · updates every 5 seconds</span>
      </div>
      <div id="dispatchiq-live-map" style={{ height: 390, width: '100%', borderRadius: 12, zIndex: 0, background: '#e5e7eb', marginBottom: 28 }}>
        <p style={{ padding: 16 }}>Loading live map…</p>
      </div>
      <p className="map-legend">🟢 Available riders &nbsp; 🟠 Riders with active orders. Select a marker to view rider details.</p>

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
              <tr><th>Order</th><th>Store</th><th>Rider</th><th>Amount</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {orders.map(order => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>{order.store_name}</td>
                  <td>{order.rider_name || 'Unassigned'}</td>
                  <td>₹{Number(order.amount).toFixed(2)}</td>
                  <td><span className={`order-status ${order.status}`}>{order.status.replaceAll('_', ' ')}</span></td>
                  <td>
                    {order.status === 'placed' && <button disabled={busyId === order.id} onClick={() => updateOrder(order.id, 'accept')}>Accept</button>}
                    {['placed', 'accepted'].includes(order.status) && <button className="cancel-button" disabled={busyId === order.id} onClick={() => updateOrder(order.id, 'cancel')}>Cancel</button>}
                    {order.status === 'accepted' && <button disabled={busyId === order.id} onClick={() => updateOrder(order.id, 'assign')}>Retry assignment</button>}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan="6">No orders found.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
