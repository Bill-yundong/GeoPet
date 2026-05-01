import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { HealthMetric, GeoFence, LocationPoint, Alert, PetProfile } from '../types';

interface GeoPetDB extends DBSchema {
  healthMetrics: {
    key: string;
    value: HealthMetric;
    indexes: { 'by-timestamp': number };
  };
  geoFences: {
    key: string;
    value: GeoFence;
    indexes: { 'by-created': number };
  };
  locationHistory: {
    key: string;
    value: LocationPoint;
    indexes: { 'by-timestamp': number };
  };
  alerts: {
    key: string;
    value: Alert;
    indexes: { 'by-timestamp': number; 'by-read': number };
  };
  petProfiles: {
    key: string;
    value: PetProfile;
  };
}

const DB_NAME = 'GeoPetDB';
const DB_VERSION = 1;

class DatabaseService {
  private db: IDBPDatabase<GeoPetDB> | null = null;

  async initDB(): Promise<void> {
    this.db = await openDB<GeoPetDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('healthMetrics')) {
          const healthStore = db.createObjectStore('healthMetrics', { keyPath: 'id' });
          healthStore.createIndex('by-timestamp', 'timestamp');
        }

        if (!db.objectStoreNames.contains('geoFences')) {
          const fenceStore = db.createObjectStore('geoFences', { keyPath: 'id' });
          fenceStore.createIndex('by-created', 'createdAt');
        }

        if (!db.objectStoreNames.contains('locationHistory')) {
          const locationStore = db.createObjectStore('locationHistory', { keyPath: 'id' });
          locationStore.createIndex('by-timestamp', 'timestamp');
        }

        if (!db.objectStoreNames.contains('alerts')) {
          const alertStore = db.createObjectStore('alerts', { keyPath: 'id' });
          alertStore.createIndex('by-timestamp', 'timestamp');
          alertStore.createIndex('by-read', 'isRead');
        }

        if (!db.objectStoreNames.contains('petProfiles')) {
          db.createObjectStore('petProfiles', { keyPath: 'id' });
        }
      },
    });
  }

  private async getDB(): Promise<IDBPDatabase<GeoPetDB>> {
    if (!this.db) {
      await this.initDB();
    }
    return this.db!;
  }

  async addHealthMetric(metric: Omit<HealthMetric, 'id'>): Promise<string> {
    const db = await this.getDB();
    const id = `hm_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await db.add('healthMetrics', { ...metric, id } as HealthMetric);
    return id;
  }

  async getHealthMetricsByTimeRange(start: number, end: number): Promise<HealthMetric[]> {
    const db = await this.getDB();
    const index = db.transaction('healthMetrics').store.index('by-timestamp');
    const range = IDBKeyRange.bound(start, end);
    const metrics: HealthMetric[] = [];
    let cursor = await index.openCursor(range);
    while (cursor) {
      metrics.push(cursor.value);
      cursor = await cursor.continue();
    }
    return metrics.sort((a, b) => a.timestamp - b.timestamp);
  }

  async addGeoFence(fence: Omit<GeoFence, 'id' | 'createdAt'>): Promise<string> {
    const db = await this.getDB();
    const id = `gf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await db.add('geoFences', {
      ...fence,
      id,
      createdAt: Date.now(),
    } as GeoFence);
    return id;
  }

  async updateGeoFence(fence: GeoFence): Promise<void> {
    const db = await this.getDB();
    await db.put('geoFences', fence);
  }

  async deleteGeoFence(id: string): Promise<void> {
    const db = await this.getDB();
    await db.delete('geoFences', id);
  }

  async getAllGeoFences(): Promise<GeoFence[]> {
    const db = await this.getDB();
    return db.getAll('geoFences');
  }

  async addLocationPoint(point: Omit<LocationPoint, 'id'>): Promise<string> {
    const db = await this.getDB();
    const id = `loc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await db.add('locationHistory', { ...point, id } as LocationPoint);
    return id;
  }

  async getLocationHistory(start?: number, end?: number): Promise<LocationPoint[]> {
    const db = await this.getDB();
    const index = db.transaction('locationHistory').store.index('by-timestamp');
    let range: IDBKeyRange | undefined;
    if (start && end) {
      range = IDBKeyRange.bound(start, end);
    } else if (start) {
      range = IDBKeyRange.lowerBound(start);
    }
    const points: LocationPoint[] = [];
    let cursor = await index.openCursor(range, 'prev');
    while (cursor) {
      points.push(cursor.value);
      cursor = await cursor.continue();
    }
    return points.reverse();
  }

  async addAlert(alert: Omit<Alert, 'id' | 'timestamp' | 'isRead'>): Promise<string> {
    const db = await this.getDB();
    const id = `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newAlert: Alert = {
      ...alert,
      id,
      timestamp: Date.now(),
      isRead: false,
    };
    await db.add('alerts', newAlert);
    return id;
  }

  async getUnreadAlerts(): Promise<Alert[]> {
    const db = await this.getDB();
    const index = db.transaction('alerts').store.index('by-read');
    return index.getAll(IDBKeyRange.only(false));
  }

  async markAlertAsRead(id: string): Promise<void> {
    const db = await this.getDB();
    const alert = await db.get('alerts', id);
    if (alert) {
      alert.isRead = true;
      await db.put('alerts', alert);
    }
  }

  async savePetProfile(profile: PetProfile): Promise<string> {
    const db = await this.getDB();
    await db.put('petProfiles', profile);
    return profile.id;
  }

  async getPetProfile(id: string): Promise<PetProfile | undefined> {
    const db = await this.getDB();
    return db.get('petProfiles', id);
  }

  async clearOldData(olderThanDays: number = 30): Promise<void> {
    const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
    const db = await this.getDB();

    const tx = db.transaction(['healthMetrics', 'locationHistory', 'alerts'], 'readwrite');
    
    const healthIndex = tx.objectStore('healthMetrics').index('by-timestamp');
    const locationIndex = tx.objectStore('locationHistory').index('by-timestamp');
    const alertIndex = tx.objectStore('alerts').index('by-timestamp');

    let cursor: any;
    cursor = await healthIndex.openCursor(IDBKeyRange.upperBound(cutoff));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }

    cursor = await locationIndex.openCursor(IDBKeyRange.upperBound(cutoff));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }

    cursor = await alertIndex.openCursor(IDBKeyRange.upperBound(cutoff));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }

    await tx.done;
  }
}

export const dbService = new DatabaseService();
