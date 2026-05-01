import type { Coordinate, GeoFence, LocationPoint } from '../types';

const EARTH_RADIUS = 6371000;

export function haversineDistance(coord1: Coordinate, coord2: Coordinate): number {
  const lat1 = (coord1.lat * Math.PI) / 180;
  const lat2 = (coord2.lat * Math.PI) / 180;
  const dLat = ((coord2.lat - coord1.lat) * Math.PI) / 180;
  const dLng = ((coord2.lng - coord1.lng) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS * c;
}

export function isPointInFence(point: Coordinate, fence: GeoFence): boolean {
  const distance = haversineDistance(point, fence.center);
  return distance <= fence.radius;
}

export function calculateSpeed(point1: LocationPoint, point2: LocationPoint): number {
  const distance = haversineDistance(point1, point2);
  const timeDiff = (point2.timestamp - point1.timestamp) / 1000;
  
  if (timeDiff <= 0) return 0;
  return (distance / timeDiff) * 3.6;
}

export function simplifyTrajectory(
  points: LocationPoint[],
  tolerance: number = 10
): LocationPoint[] {
  if (points.length < 3) return points;

  const result: LocationPoint[] = [points[0]];

  function douglasPeucker(start: number, end: number): void {
    let maxDist = 0;
    let index = 0;

    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(points[i], points[start], points[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > tolerance) {
      douglasPeucker(start, index);
      result.push(points[index]);
      douglasPeucker(index, end);
    }
  }

  douglasPeucker(0, points.length - 1);
  result.push(points[points.length - 1]);

  return result;
}

function perpendicularDistance(point: LocationPoint, lineStart: LocationPoint, lineEnd: LocationPoint): number {
  const dx = lineEnd.lng - lineStart.lng;
  const dy = lineEnd.lat - lineStart.lat;
  const mag = Math.sqrt(dx * dx + dy * dy);

  if (mag === 0) {
    return haversineDistance(point, lineStart);
  }

  const u = ((point.lng - lineStart.lng) * dx + (point.lat - lineStart.lat) * dy) / (mag * mag);
  let nearest: Coordinate;

  if (u <= 0) {
    nearest = lineStart;
  } else if (u >= 1) {
    nearest = lineEnd;
  } else {
    nearest = {
      lat: lineStart.lat + u * dy,
      lng: lineStart.lng + u * dx,
    };
  }

  return haversineDistance(point, nearest);
}

export function calculateTotalDistance(points: LocationPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistance(points[i - 1], points[i]);
  }
  return total;
}

export function calculateAverageSpeed(points: LocationPoint[]): number {
  if (points.length < 2) return 0;
  
  let totalSpeed = 0;
  let count = 0;
  
  for (let i = 1; i < points.length; i++) {
    const speed = calculateSpeed(points[i - 1], points[i]);
    if (speed > 0) {
      totalSpeed += speed;
      count++;
    }
  }
  
  return count > 0 ? totalSpeed / count : 0;
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  } else if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  } else {
    return `${secs}s`;
  }
}
