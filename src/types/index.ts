export interface Coordinate {
  lat: number;
  lng: number;
}

export interface GeoFence {
  id: string;
  name: string;
  center: Coordinate;
  radius: number;
  isActive: boolean;
  createdAt: number;
}

export interface LocationPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracy: number;
}

export interface HealthMetric {
  id: string;
  timestamp: number;
  heartRate: number;
  temperature: number;
  activityLevel: number;
  steps: number;
  sleepHours: number;
}

export interface BehaviorHeatPoint {
  x: number;
  y: number;
  intensity: number;
  count: number;
}

export interface Alert {
  id: string;
  type: 'geo_fence_breach' | 'health_anomaly' | 'low_battery' | 'system';
  title: string;
  message: string;
  timestamp: number;
  isRead: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface PetProfile {
  id: string;
  name: string;
  type: 'dog' | 'cat' | 'other';
  breed: string;
  age: number;
  weight: number;
  avatar?: string;
}

export interface NotificationSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}
