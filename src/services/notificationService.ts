import type { NotificationSubscription, Alert } from '../types';

const VAPID_PUBLIC_KEY = 'YOUR_VAPID_PUBLIC_KEY';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArrayToBase64(uint8Array: Uint8Array): string {
  let binary = '';
  const bytes = new Uint8Array(uint8Array);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

class NotificationService {
  private subscription: NotificationSubscription | null = null;
  private serviceWorkerRegistration: ServiceWorkerRegistration | null = null;

  async init(): Promise<boolean> {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      console.warn('Push notifications not supported');
      return false;
    }

    try {
      this.serviceWorkerRegistration = await navigator.serviceWorker.register('/sw.js');
      const existingSubscription = await this.serviceWorkerRegistration.pushManager.getSubscription();
      
      if (existingSubscription) {
        const p256dhKey = existingSubscription.getKey('p256dh');
        const authKey = existingSubscription.getKey('auth');
        
        this.subscription = {
          endpoint: existingSubscription.endpoint,
          keys: {
            p256dh: p256dhKey ? uint8ArrayToBase64(new Uint8Array(p256dhKey)) : '',
            auth: authKey ? uint8ArrayToBase64(new Uint8Array(authKey)) : '',
          },
        };
        return true;
      }

      return false;
    } catch (error) {
      console.error('Failed to initialize notification service:', error);
      return false;
    }
  }

  async requestPermission(): Promise<boolean> {
    if (!('Notification' in window)) {
      console.warn('Notifications not supported');
      return false;
    }

    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  async subscribe(): Promise<NotificationSubscription | null> {
    if (!this.serviceWorkerRegistration) {
      await this.init();
    }

    if (!this.serviceWorkerRegistration) {
      return null;
    }

    const permissionGranted = await this.requestPermission();
    if (!permissionGranted) {
      return null;
    }

    try {
      const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      const subscription = await this.serviceWorkerRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as unknown as BufferSource,
      });

      const p256dhKey = subscription.getKey('p256dh');
      const authKey = subscription.getKey('auth');

      this.subscription = {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: p256dhKey ? uint8ArrayToBase64(new Uint8Array(p256dhKey)) : '',
          auth: authKey ? uint8ArrayToBase64(new Uint8Array(authKey)) : '',
        },
      };

      return this.subscription;
    } catch (error) {
      console.error('Failed to subscribe:', error);
      return null;
    }
  }

  async unsubscribe(): Promise<boolean> {
    if (!this.serviceWorkerRegistration) {
      return false;
    }

    try {
      const subscription = await this.serviceWorkerRegistration.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
      }
      this.subscription = null;
      return true;
    } catch (error) {
      console.error('Failed to unsubscribe:', error);
      return false;
    }
  }

  showLocalNotification(alert: Alert): void {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }

    const notificationOptions: NotificationOptions = {
      body: alert.message,
      icon: '/icons.svg',
      tag: alert.id,
      requireInteraction: alert.severity === 'high' || alert.severity === 'critical',
      badge: '/icons.svg',
    };

    const notification = new Notification(alert.title, notificationOptions);

    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    setTimeout(() => notification.close(), 8000);
  }

  getSubscription(): NotificationSubscription | null {
    return this.subscription;
  }

  isSupported(): boolean {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }
}

export const notificationService = new NotificationService();
