import React, { useEffect, useRef, useCallback, useState } from 'react';
import type { LocationPoint, Coordinate } from '../types';

interface BehaviorHeatmapProps {
  locationHistory: LocationPoint[];
  width?: number;
  height?: number;
  onCellClick?: (coord: Coordinate, count: number) => void;
}

const BehaviorHeatmap: React.FC<BehaviorHeatmapProps> = ({
  locationHistory,
  width = 400,
  height = 300,
  onCellClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoveredCell, setHoveredCell] = useState<{ x: number; y: number; count: number; coord: Coordinate } | null>(null);

  const drawHeatmap = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);

    if (locationHistory.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No location data', width / 2, height / 2);
      ctx.fillText('Move around to generate heatmap', width / 2, height / 2 + 20);
      return;
    }

    const gridSize = 20;
    const cols = Math.ceil(width / gridSize);
    const rows = Math.ceil(height / gridSize);

    let minLat = Infinity, maxLat = -Infinity;
    let minLng = Infinity, maxLng = -Infinity;

    locationHistory.forEach((point) => {
      minLat = Math.min(minLat, point.lat);
      maxLat = Math.max(maxLat, point.lat);
      minLng = Math.min(minLng, point.lng);
      maxLng = Math.max(maxLng, point.lng);
    });

    const latRange = maxLat - minLat || 0.001;
    const lngRange = maxLng - minLng || 0.001;

    const grid: number[][] = Array(rows).fill(null).map(() => Array(cols).fill(0));
    const maxIntensity = { value: 0 };

    locationHistory.forEach((point) => {
      const x = Math.floor(((point.lng - minLng) / lngRange) * (cols - 1));
      const y = Math.floor(((maxLat - point.lat) / latRange) * (rows - 1));
      
      const clampedX = Math.max(0, Math.min(cols - 1, x));
      const clampedY = Math.max(0, Math.min(rows - 1, y));

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = clampedY + dy;
          const nx = clampedX + dx;
          if (ny >= 0 && ny < rows && nx >= 0 && nx < cols) {
            const dist = Math.sqrt(dx * dx + dy * dy);
            const weight = dist === 0 ? 1 : 1 / (dist + 0.5);
            grid[ny][nx] += weight;
            maxIntensity.value = Math.max(maxIntensity.value, grid[ny][nx]);
          }
        }
      }
    });

    const getColor = (intensity: number, max: number): string => {
      const ratio = max > 0 ? intensity / max : 0;
      
      if (ratio < 0.2) {
        const r = Math.floor(0 + ratio * 5 * 255);
        const g = Math.floor(100 + ratio * 5 * 50);
        const b = Math.floor(255 - ratio * 5 * 100);
        return `rgba(${r}, ${g}, ${b}, 0.4)`;
      } else if (ratio < 0.5) {
        const r = Math.floor(100 + (ratio - 0.2) * (1 / 0.3) * 155);
        const g = Math.floor(150 + (ratio - 0.2) * (1 / 0.3) * 50);
        const b = Math.floor(155 - (ratio - 0.2) * (1 / 0.3) * 100);
        return `rgba(${r}, ${g}, ${b}, 0.6)`;
      } else if (ratio < 0.8) {
        const r = Math.floor(255);
        const g = Math.floor(200 - (ratio - 0.5) * (1 / 0.3) * 150);
        const b = Math.floor(55 - (ratio - 0.5) * (1 / 0.3) * 50);
        return `rgba(${r}, ${g}, ${b}, 0.8)`;
      } else {
        const r = Math.floor(255);
        const g = Math.floor(50 - (ratio - 0.8) * (1 / 0.2) * 30);
        const b = Math.floor(5 + (ratio - 0.8) * (1 / 0.2) * 10);
        return `rgba(${r}, ${g}, ${b}, ${0.8 + (ratio - 0.8) * (1 / 0.2) * 0.2})`;
      }
    };

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d')!;

    grid.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value > 0) {
          tempCtx.fillStyle = getColor(value, maxIntensity.value);
          tempCtx.beginPath();
          tempCtx.arc(
            x * gridSize + gridSize / 2,
            y * gridSize + gridSize / 2,
            gridSize * 0.8,
            0,
            Math.PI * 2
          );
          tempCtx.fill();
        }
      });
    });

    ctx.filter = 'blur(8px)';
    ctx.drawImage(tempCanvas, 0, 0);
    ctx.filter = 'none';

    ctx.globalAlpha = 0.6;
    grid.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value > 0.1) {
          const size = Math.min(gridSize, gridSize * (value / maxIntensity.value) * 1.5);
          ctx.fillStyle = getColor(value, maxIntensity.value);
          ctx.globalAlpha = 0.3 + (value / maxIntensity.value) * 0.5;
          ctx.beginPath();
          ctx.arc(
            x * gridSize + gridSize / 2,
            y * gridSize + gridSize / 2,
            size / 2,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      });
    });
    ctx.globalAlpha = 1;

    if (locationHistory.length > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(10, 10, width - 20, height - 20);
      ctx.setLineDash([]);
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Points: ${locationHistory.length}`, 15, height - 10);

    const legendColors = [
      { color: 'rgba(0, 100, 255, 0.5)', label: 'Low' },
      { color: 'rgba(100, 200, 50, 0.6)', label: '' },
      { color: 'rgba(255, 150, 0, 0.7)', label: '' },
      { color: 'rgba(255, 50, 0, 0.9)', label: 'High' },
    ];

    const legendX = width - 100;
    const legendY = 15;
    const legendSize = 12;

    legendColors.forEach((item, i) => {
      ctx.fillStyle = item.color;
      ctx.fillRect(legendX, legendY + i * (legendSize + 4), legendSize, legendSize);
      if (item.label) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.font = '9px sans-serif';
        ctx.fillText(item.label, legendX + legendSize + 5, legendY + i * (legendSize + 4) + 10);
      }
    });

    canvas.dataset.gridInfo = JSON.stringify({
      grid,
      gridSize,
      cols,
      rows,
      minLat,
      maxLat,
      minLng,
      maxLng,
      maxIntensity: maxIntensity.value,
    });
  }, [locationHistory, width, height]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    try {
      const gridInfo = JSON.parse(canvas.dataset.gridInfo || '{}');
      const { grid, gridSize, cols, rows, minLat, maxLat, minLng, maxLng } = gridInfo;
      
      if (!grid) return;

      const col = Math.floor(x / gridSize);
      const row = Math.floor(y / gridSize);

      if (row >= 0 && row < rows && col >= 0 && col < cols) {
        const count = grid[row][col];
        const lat = maxLat - (row / (rows - 1)) * (maxLat - minLat);
        const lng = minLng + (col / (cols - 1)) * (maxLng - minLng);
        
        onCellClick?.({ lat, lng }, count);
      }
    } catch (error) {
      console.error('Error parsing grid info:', error);
    }
  }, [onCellClick]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    try {
      const gridInfo = JSON.parse(canvas.dataset.gridInfo || '{}');
      const { grid, gridSize, cols, rows, minLat, maxLat, minLng, maxLng } = gridInfo;
      
      if (!grid) {
        setHoveredCell(null);
        return;
      }

      const col = Math.floor(x / gridSize);
      const row = Math.floor(y / gridSize);

      if (row >= 0 && row < rows && col >= 0 && col < cols) {
        const count = grid[row][col];
        const lat = maxLat - (row / (rows - 1)) * (maxLat - minLat);
        const lng = minLng + (col / (cols - 1)) * (maxLng - minLng);
        
        setHoveredCell({ x: col, y: row, count, coord: { lat, lng } });
      } else {
        setHoveredCell(null);
      }
    } catch (error) {
      setHoveredCell(null);
    }
  }, []);

  useEffect(() => {
    drawHeatmap();
  }, [drawHeatmap]);

  return (
    <div className="heatmap-container">
      <div className="heatmap-header">
        <h3>Behavior Heatmap</h3>
        <span className="heatmap-stats">
          {locationHistory.length > 0 ? `${locationHistory.length} points tracked` : 'No data'}
        </span>
      </div>
      <div className="heatmap-wrapper">
        <canvas
          ref={canvasRef}
          className="heatmap-canvas"
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={() => setHoveredCell(null)}
          style={{ width: `${width}px`, height: `${height}px` }}
        />
        {hoveredCell && hoveredCell.count > 0 && (
          <div
            className="heatmap-tooltip"
            style={{
              position: 'absolute',
              left: `${hoveredCell.x * 20 + 30}px`,
              top: `${hoveredCell.y * 20 - 10}px`,
              pointerEvents: 'none',
            }}
          >
            <div className="tooltip-intensity">
              Intensity: {(hoveredCell.count * 100).toFixed(0)}%
            </div>
            <div className="tooltip-coord">
              {hoveredCell.coord.lat.toFixed(4)}°N, {hoveredCell.coord.lng.toFixed(4)}°E
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default BehaviorHeatmap;
