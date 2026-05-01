import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GeoFence, LocationPoint, Coordinate } from '../types';
import { isPointInFence } from '../services/mapService';

interface MapViewProps {
  geoFences: GeoFence[];
  locationHistory: LocationPoint[];
  currentLocation?: Coordinate;
  onGeoFenceCreate?: (fence: Omit<GeoFence, 'id' | 'createdAt'>) => void;
  onGeoFenceDelete?: (id: string) => void;
  onGeoFenceBreach?: (fence: GeoFence) => void;
}

const MapView: React.FC<MapViewProps> = ({
  geoFences,
  locationHistory,
  currentLocation,
  onGeoFenceCreate,
  onGeoFenceDelete,
  onGeoFenceBreach,
}) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const fenceLayersRef = useRef<Map<string, { circle: L.Circle; marker: L.Marker }>>(new Map());
  const trackPolylineRef = useRef<L.Polyline | null>(null);
  const currentMarkerRef = useRef<L.Marker | null>(null);
  const [isDrawingMode, setIsDrawingMode] = useState(false);
  const [tempCircle, setTempCircle] = useState<L.Circle | null>(null);

  const createCustomIcon = useCallback((color: string, size: number = 25) => {
    return L.divIcon({
      html: `<div style="
        width: ${size}px;
        height: ${size}px;
        background: ${color};
        border: 3px solid white;
        border-radius: 50%;
        box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        animation: pulse 2s infinite;
      "></div>
      <style>
        @keyframes pulse {
          0% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.1); opacity: 0.8; }
          100% { transform: scale(1); opacity: 1; }
        }
      </style>`,
      className: 'custom-pet-icon',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }, []);

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    mapInstanceRef.current = L.map(mapRef.current, {
      center: [39.9042, 116.4074],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | GeoPet',
      maxZoom: 19,
    }).addTo(mapInstanceRef.current);

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          mapInstanceRef.current?.setView([latitude, longitude], 15);
        },
        () => {
          console.warn('Could not get current location');
        }
      );
    }

    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapInstanceRef.current) return;

    fenceLayersRef.current.forEach((layers) => {
      mapInstanceRef.current?.removeLayer(layers.circle);
      mapInstanceRef.current?.removeLayer(layers.marker);
    });
    fenceLayersRef.current.clear();

    geoFences.forEach((fence) => {
      const fillColor = fence.isActive ? 'rgba(59, 130, 246, 0.2)' : 'rgba(156, 163, 175, 0.1)';
      const borderColor = fence.isActive ? '#3B82F6' : '#9CA3AF';

      const circle = L.circle([fence.center.lat, fence.center.lng], fence.radius, {
        color: borderColor,
        fillColor: fillColor,
        fillOpacity: 0.5,
        weight: 3,
        dashArray: fence.isActive ? undefined : '10, 10',
      }).addTo(mapInstanceRef.current!);

      circle.on('click', () => {
        if (confirm(`Delete fence "${fence.name}"?`)) {
          onGeoFenceDelete?.(fence.id);
        }
      });

      const marker = L.marker([fence.center.lat, fence.center.lng], {
        icon: L.divIcon({
          html: `<div style="
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            background: ${borderColor};
            border: 2px solid white;
            border-radius: 50%;
            color: white;
            font-size: 12px;
            font-weight: bold;
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
          ">${fence.name.charAt(0)}</div>`,
          className: 'fence-marker',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      })
        .bindPopup(`<b>${fence.name}</b><br>Radius: ${fence.radius}m<br>${fence.isActive ? 'Active' : 'Inactive'}`)
        .addTo(mapInstanceRef.current!);

      fenceLayersRef.current.set(fence.id, { circle, marker });
    });
  }, [geoFences, onGeoFenceDelete]);

  useEffect(() => {
    if (!mapInstanceRef.current) return;

    if (trackPolylineRef.current) {
      mapInstanceRef.current.removeLayer(trackPolylineRef.current);
    }

    if (locationHistory.length > 1) {
      const latLngs = locationHistory.map((p) => [p.lat, p.lng] as [number, number]);
      
      trackPolylineRef.current = L.polyline(latLngs, {
        color: '#10B981',
        weight: 4,
        opacity: 0.8,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(mapInstanceRef.current);

      const arrowIcon = L.divIcon({
        html: '<div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 12px solid #10B981;"></div>',
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });

      for (let i = 0; i < locationHistory.length - 1; i += Math.max(1, Math.floor(locationHistory.length / 10))) {
        const point = locationHistory[i];
        L.marker([point.lat, point.lng], { icon: arrowIcon }).addTo(mapInstanceRef.current);
      }

      const startPoint = locationHistory[0];
      const endPoint = locationHistory[locationHistory.length - 1];

      L.circleMarker([startPoint.lat, startPoint.lng], {
        radius: 8,
        fillColor: '#22C55E',
        color: '#fff',
        weight: 2,
        fillOpacity: 1,
      }).addTo(mapInstanceRef.current).bindTooltip('Start', { permanent: false });

      L.circleMarker([endPoint.lat, endPoint.lng], {
        radius: 8,
        fillColor: '#EF4444',
        color: '#fff',
        weight: 2,
        fillOpacity: 1,
      }).addTo(mapInstanceRef.current).bindTooltip('Current', { permanent: false });
    }
  }, [locationHistory]);

  useEffect(() => {
    if (!mapInstanceRef.current || !currentLocation) return;

    if (currentMarkerRef.current) {
      mapInstanceRef.current.removeLayer(currentMarkerRef.current);
    }

    currentMarkerRef.current = L.marker([currentLocation.lat, currentLocation.lng], {
      icon: createCustomIcon('#EF4444', 30),
    }).addTo(mapInstanceRef.current);

    geoFences
      .filter((f) => f.isActive)
      .forEach((fence) => {
        if (!isPointInFence(currentLocation, fence)) {
          onGeoFenceBreach?.(fence);
        }
      });

    currentMarkerRef.current
      .bindPopup(
        `<b>Current Location</b><br>
         Lat: ${currentLocation.lat.toFixed(6)}<br>
         Lng: ${currentLocation.lng.toFixed(6)}`
      )
      .openPopup();
  }, [currentLocation, geoFences, createCustomIcon, onGeoFenceBreach]);

  useEffect(() => {
    if (!mapInstanceRef.current) return;

    const map = mapInstanceRef.current;
    let tempCircleLocal: L.Circle | null = null;
    let centerMarker: L.Marker | null = null;

    if (isDrawingMode) {
      map.getContainer().style.cursor = 'crosshair';

      const handleMapClick = (e: L.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;

        if (!tempCircleLocal) {
          tempCircleLocal = L.circle([lat, lng], 100, {
            color: '#F59E0B',
            fillColor: 'rgba(245, 158, 11, 0.2)',
            fillOpacity: 0.5,
            weight: 3,
            dashArray: '10, 5',
          }).addTo(map);

          centerMarker = L.marker([lat, lng], {
            draggable: true,
            icon: L.divIcon({
              html: '<div style="width: 20px; height: 20px; background: #F59E0B; border: 2px solid white; border-radius: 50%;"></div>',
              iconSize: [20, 20],
              iconAnchor: [10, 10],
            }),
          }).addTo(map);

          centerMarker.on('drag', (dragEvent: any) => {
            const newLatLng = dragEvent.target.getLatLng();
            tempCircleLocal?.setLatLng(newLatLng);
          });

          tempCircleLocal.on('click', () => {
            const fenceName = prompt('Enter fence name:');
            if (fenceName && tempCircleLocal) {
              const radius = tempCircleLocal.getRadius();
              const center = tempCircleLocal.getLatLng();
              
              onGeoFenceCreate?.({
                name: fenceName,
                center: { lat: center.lat, lng: center.lng },
                radius: radius,
                isActive: true,
              });

              if (tempCircleLocal) {
                map.removeLayer(tempCircleLocal);
                tempCircleLocal = null;
              }
              if (centerMarker) {
                map.removeLayer(centerMarker);
                centerMarker = null;
              }
              setIsDrawingMode(false);
            }
          });

          setTempCircle(tempCircleLocal);
        }
      };

      map.on('click', handleMapClick);

      return () => {
        map.off('click', handleMapClick);
        map.getContainer().style.cursor = '';
        if (tempCircleLocal) {
          map.removeLayer(tempCircleLocal);
        }
        if (centerMarker) {
          map.removeLayer(centerMarker);
        }
        setTempCircle(null);
      };
    }
  }, [isDrawingMode, onGeoFenceCreate]);

  useEffect(() => {
    if (!mapInstanceRef.current || !tempCircle) return;

    const map = mapInstanceRef.current;
    let isResizing = false;

    const handleMouseMove = (e: L.LeafletMouseEvent) => {
      if (!isResizing || !tempCircle) return;
      const center = tempCircle.getLatLng();
      const radius = center.distanceTo(e.latlng);
      tempCircle.setRadius(radius);
    };

    const handleMouseDown = () => {
      isResizing = true;
    };

    const handleMouseUp = () => {
      isResizing = false;
    };

    map.on('mousemove', handleMouseMove);
    tempCircle.on('mousedown', handleMouseDown);
    map.on('mouseup', handleMouseUp);

    return () => {
      map.off('mousemove', handleMouseMove);
      tempCircle.off('mousedown', handleMouseDown);
      map.off('mouseup', handleMouseUp);
    };
  }, [tempCircle]);

  return (
    <div className="map-container">
      <div className="map-controls">
        <button
          className={`control-btn ${isDrawingMode ? 'active' : ''}`}
          onClick={() => setIsDrawingMode(!isDrawingMode)}
          title={isDrawingMode ? 'Cancel Drawing' : 'Draw GeoFence'}
        >
          <span className="btn-icon">{isDrawingMode ? '✕' : '⊕'}</span>
          <span className="btn-text">{isDrawingMode ? 'Cancel' : 'Draw Fence'}</span>
        </button>
        {isDrawingMode && (
          <p className="hint-text">Click on map to set fence center, then drag to adjust radius. Click again to save.</p>
        )}
      </div>
      <div ref={mapRef} className="leaflet-map" />
    </div>
  );
};

export default MapView;
