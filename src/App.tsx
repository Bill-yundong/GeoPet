import React, { useState, useEffect, useCallback, useRef } from 'react';
import MapView from './components/MapView';
import HealthTrendChart from './components/HealthTrendChart';
import BehaviorHeatmap from './components/BehaviorHeatmap';
import { dbService } from './services/database';
import { notificationService } from './services/notificationService';
import { calculateTotalDistance, calculateAverageSpeed, formatDuration } from './services/mapService';
import type { GeoFence, LocationPoint, HealthMetric, Alert, Coordinate } from './types';
import './App.css';

function App() {
  const [geoFences, setGeoFences] = useState<GeoFence[]>([]);
  const [locationHistory, setLocationHistory] = useState<LocationPoint[]>([]);
  const [healthMetrics, setHealthMetrics] = useState<HealthMetric[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [currentLocation, setCurrentLocation] = useState<Coordinate | undefined>();
  const [isTracking, setIsTracking] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationsDenied, setNotificationsDenied] = useState(false);
  const [activeTab, setActiveTab] = useState<'map' | 'health' | 'alerts'>('map');
  
  const trackingIntervalRef = useRef<number | null>(null);
  const watchPositionRef = useRef<number | null>(null);

  useEffect(() => {
    const initApp = async () => {
      await dbService.initDB();
      
      const savedFences = await dbService.getAllGeoFences();
      setGeoFences(savedFences);
      
      const recentAlerts = await dbService.getUnreadAlerts();
      setAlerts(recentAlerts);
      
      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1000;
      
      const savedMetrics = await dbService.getHealthMetricsByTimeRange(oneDayAgo, now);
      if (savedMetrics.length > 0) {
        setHealthMetrics(savedMetrics);
      }
      
      const savedLocations = await dbService.getLocationHistory(oneDayAgo);
      if (savedLocations.length > 0) {
        setLocationHistory(savedLocations);
        const latest = savedLocations[savedLocations.length - 1];
        setCurrentLocation({ lat: latest.lat, lng: latest.lng });
      }
      
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          setNotificationsEnabled(true);
        } else if (Notification.permission === 'denied') {
          setNotificationsDenied(true);
        }
      }
    };
    
    initApp();
    
    return () => {
      if (trackingIntervalRef.current) {
        clearInterval(trackingIntervalRef.current);
      }
      if (watchPositionRef.current && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchPositionRef.current);
      }
    };
  }, []);

  const generateMockHealthMetric = useCallback((): Omit<HealthMetric, 'id'> => {
    return {
      timestamp: Date.now(),
      heartRate: Math.floor(80 + Math.random() * 40),
      temperature: parseFloat((37.5 + Math.random() * 1.5).toFixed(1)),
      activityLevel: Math.floor(Math.random() * 100),
      steps: Math.floor(Math.random() * 500),
      sleepHours: parseFloat((6 + Math.random() * 3).toFixed(1)),
    };
  }, []);

  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    setIsTracking(true);

    watchPositionRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const newLocation: LocationPoint = {
          lat: latitude,
          lng: longitude,
          timestamp: Date.now(),
          accuracy,
        };

        setCurrentLocation({ lat: latitude, lng: longitude });
        setLocationHistory((prev) => [...prev.slice(-99), newLocation]);
        
        await dbService.addLocationPoint(newLocation);
        
        const healthData = generateMockHealthMetric();
        await dbService.addHealthMetric(healthData);
        setHealthMetrics((prev) => [...prev.slice(-99), { ...healthData, id: '' } as HealthMetric]);
      },
      (error) => {
        console.error('Geolocation error:', error);
      },
      {
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0,
      }
    );
  }, [generateMockHealthMetric]);

  const stopTracking = useCallback(() => {
    setIsTracking(false);
    
    if (watchPositionRef.current && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchPositionRef.current);
      watchPositionRef.current = null;
    }
  }, []);

  const handleGeoFenceCreate = useCallback(async (fence: Omit<GeoFence, 'id' | 'createdAt'>) => {
    const id = await dbService.addGeoFence(fence);
    const newFence: GeoFence = {
      ...fence,
      id,
      createdAt: Date.now(),
    };
    setGeoFences((prev) => [...prev, newFence]);
    
    const alert: Omit<Alert, 'id' | 'timestamp' | 'isRead'> = {
      type: 'system',
      title: 'New GeoFence Created',
      message: `GeoFence "${fence.name}" has been created with ${fence.radius}m radius`,
      severity: 'low',
    };
    
    await dbService.addAlert(alert);
    setAlerts((prev) => [
      {
        ...alert,
        id: '',
        timestamp: Date.now(),
        isRead: false,
      } as Alert,
      ...prev,
    ]);
  }, []);

  const handleGeoFenceDelete = useCallback(async (id: string) => {
    await dbService.deleteGeoFence(id);
    setGeoFences((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleGeoFenceBreach = useCallback(async (fence: GeoFence) => {
    const alert: Omit<Alert, 'id' | 'timestamp' | 'isRead'> = {
      type: 'geo_fence_breach',
      title: '⚠️ GeoFence Breach Alert!',
      message: `Your pet has left the safe zone "${fence.name}"`,
      severity: 'critical',
    };
    
    const alertId = await dbService.addAlert(alert);
    
    const newAlert: Alert = {
      ...alert,
      id: alertId,
      timestamp: Date.now(),
      isRead: false,
    };
    
    setAlerts((prev) => [newAlert, ...prev]);
    
    if (notificationsEnabled) {
      notificationService.showLocalNotification(newAlert);
    }
  }, [notificationsEnabled]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      alert('您的浏览器不支持通知功能');
      return;
    }
    
    if (Notification.permission === 'denied') {
      alert('通知权限已被拒绝，请在浏览器设置中手动启用');
      return;
    }
    
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setNotificationsEnabled(true);
    }
  };

  const markAlertAsRead = async (id: string) => {
    await dbService.markAlertAsRead(id);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isRead: true } : a)));
  };

  const stats = React.useMemo(() => {
    if (locationHistory.length < 2) {
      return { distance: 0, speed: 0, duration: '0s', points: 0 };
    }
    
    const distance = calculateTotalDistance(locationHistory);
    const speed = calculateAverageSpeed(locationHistory);
    const startTime = locationHistory[0].timestamp;
    const endTime = locationHistory[locationHistory.length - 1].timestamp;
    const duration = (endTime - startTime) / 1000;
    
    return {
      distance: distance / 1000,
      speed,
      duration: formatDuration(duration),
      points: locationHistory.length,
    };
  }, [locationHistory]);

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-left">
          <div className="logo">
            <span className="logo-icon">🐾</span>
            <h1>GeoPet</h1>
          </div>
          <span className="subtitle">Pet Safety & Health Monitoring</span>
        </div>
        
        <div className="header-right">
          <div className="tracking-controls">
            <button
              className={`track-btn ${isTracking ? 'stop' : 'start'}`}
              onClick={isTracking ? stopTracking : startTracking}
            >
              <span className={`track-dot ${isTracking ? 'active' : ''}`}></span>
              {isTracking ? 'Stop Tracking' : 'Start Tracking'}
            </button>
          </div>
          
          <button
            className={`notification-btn ${notificationsEnabled ? 'enabled' : ''} ${notificationsDenied ? 'denied' : ''}`}
            onClick={enableNotifications}
            disabled={notificationsEnabled || notificationsDenied}
            title={
              notificationsEnabled ? '通知已启用' :
              notificationsDenied ? '通知权限已被拒绝，请在浏览器设置中启用' :
              '点击启用通知'
            }
          >
            {notificationsDenied ? '🔕' : '🔔'}
            {!notificationsEnabled && !notificationsDenied && <span className="notification-badge">!</span>}
          </button>
          
          {unreadCount > 0 && (
            <div className="alert-indicator" onClick={() => setActiveTab('alerts')}>
              {unreadCount}
            </div>
          )}
        </div>
      </header>

      <nav className="app-nav">
        <button
          className={`nav-tab ${activeTab === 'map' ? 'active' : ''}`}
          onClick={() => setActiveTab('map')}
        >
          <span className="tab-icon">🗺️</span>
          <span>Location</span>
          {activeTab === 'map' && <div className="tab-indicator"></div>}
        </button>
        <button
          className={`nav-tab ${activeTab === 'health' ? 'active' : ''}`}
          onClick={() => setActiveTab('health')}
        >
          <span className="tab-icon">❤️</span>
          <span>Health</span>
          {activeTab === 'health' && <div className="tab-indicator"></div>}
        </button>
        <button
          className={`nav-tab ${activeTab === 'alerts' ? 'active' : ''}`}
          onClick={() => setActiveTab('alerts')}
        >
          <span className="tab-icon">⚠️</span>
          <span>Alerts</span>
          {unreadCount > 0 && <span className="tab-badge">{unreadCount}</span>}
          {activeTab === 'alerts' && <div className="tab-indicator"></div>}
        </button>
      </nav>

      <main className="app-main">
        {activeTab === 'map' && (
          <div className="map-tab-content">
            <div className="stats-bar">
              <div className="stat-item">
                <div className="stat-value">{stats.distance.toFixed(2)} km</div>
                <div className="stat-label">Distance</div>
              </div>
              <div className="stat-divider"></div>
              <div className="stat-item">
                <div className="stat-value">{stats.speed.toFixed(1)} km/h</div>
                <div className="stat-label">Avg Speed</div>
              </div>
              <div className="stat-divider"></div>
              <div className="stat-item">
                <div className="stat-value">{stats.duration}</div>
                <div className="stat-label">Duration</div>
              </div>
              <div className="stat-divider"></div>
              <div className="stat-item">
                <div className="stat-value">{stats.points}</div>
                <div className="stat-label">Data Points</div>
              </div>
            </div>

            <div className="map-section">
              <MapView
                geoFences={geoFences}
                locationHistory={locationHistory}
                currentLocation={currentLocation}
                onGeoFenceCreate={handleGeoFenceCreate}
                onGeoFenceDelete={handleGeoFenceDelete}
                onGeoFenceBreach={handleGeoFenceBreach}
              />
            </div>

            <div className="heatmap-section">
              <BehaviorHeatmap
                locationHistory={locationHistory}
                width={400}
                height={280}
              />
            </div>
          </div>
        )}

        {activeTab === 'health' && (
          <div className="health-tab-content">
            <div className="health-stats-grid">
              {healthMetrics.length > 0 && (
                <>
                  <div className="health-card heart">
                    <div className="card-icon">❤️</div>
                    <div className="card-value">{healthMetrics[healthMetrics.length - 1].heartRate}</div>
                    <div className="card-label">Heart Rate (bpm)</div>
                    <div className="card-status">
                      {healthMetrics[healthMetrics.length - 1].heartRate > 120 ? 'High' : 'Normal'}
                    </div>
                  </div>
                  <div className="health-card temp">
                    <div className="card-icon">🌡️</div>
                    <div className="card-value">{healthMetrics[healthMetrics.length - 1].temperature}°C</div>
                    <div className="card-label">Body Temperature</div>
                    <div className="card-status">
                      {healthMetrics[healthMetrics.length - 1].temperature > 39.5 ? 'High' : 'Normal'}
                    </div>
                  </div>
                  <div className="health-card activity">
                    <div className="card-icon">🏃</div>
                    <div className="card-value">{healthMetrics[healthMetrics.length - 1].activityLevel}%</div>
                    <div className="card-label">Activity Level</div>
                    <div className="card-status">
                      {healthMetrics[healthMetrics.length - 1].activityLevel > 70 ? 'Active' : 'Normal'}
                    </div>
                  </div>
                  <div className="health-card steps">
                    <div className="card-icon">👣</div>
                    <div className="card-value">{healthMetrics[healthMetrics.length - 1].steps}</div>
                    <div className="card-label">Steps Today</div>
                    <div className="card-status">
                      {healthMetrics[healthMetrics.length - 1].steps > 5000 ? 'Good' : 'Needs More'}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="chart-section">
              <HealthTrendChart
                metrics={healthMetrics}
                title="Health Trends (24h)"
                height={350}
              />
            </div>

            {healthMetrics.length === 0 && (
              <div className="no-health-data">
                <div className="no-data-icon">📊</div>
                <h3>No Health Data Available</h3>
                <p>Start tracking to see your pet's health metrics</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="alerts-tab-content">
            <div className="alerts-header">
              <h2>Alert History</h2>
              <span className="alerts-count">{alerts.length} total</span>
            </div>

            {alerts.length === 0 ? (
              <div className="no-alerts">
                <div className="no-alerts-icon">✓</div>
                <h3>All Clear</h3>
                <p>No alerts at this time. Your pet is safe and healthy.</p>
              </div>
            ) : (
              <div className="alerts-list">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`alert-item ${alert.isRead ? 'read' : ''} severity-${alert.severity}`}
                    onClick={() => !alert.isRead && markAlertAsRead(alert.id)}
                  >
                    <div className="alert-icon">
                      {alert.type === 'geo_fence_breach' && '🚨'}
                      {alert.type === 'health_anomaly' && '⚠️'}
                      {alert.type === 'low_battery' && '🔋'}
                      {alert.type === 'system' && 'ℹ️'}
                    </div>
                    <div className="alert-content">
                      <div className="alert-title">{alert.title}</div>
                      <div className="alert-message">{alert.message}</div>
                      <div className="alert-time">
                        {new Date(alert.timestamp).toLocaleString()}
                      </div>
                    </div>
                    <div className="alert-severity-badge">{alert.severity}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="app-footer">
        <p>GeoPet - Pet Safety Monitoring System v1.0.0</p>
        <p className="footer-note">Your pet's safety, our priority</p>
      </footer>
    </div>
  );
}

export default App;
