import React, { useEffect, useRef, useCallback } from 'react';
import type { HealthMetric } from '../types';

interface HealthTrendChartProps {
  metrics: HealthMetric[];
  title?: string;
  height?: number;
}

const HealthTrendChart: React.FC<HealthTrendChartProps> = ({
  metrics,
  title = 'Health Trends',
  height = 300,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || metrics.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width;
    
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const padding = { top: 50, right: 60, bottom: 50, left: 60 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = padding.top + (chartHeight / 5) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();
    }

    const timeLabels = metrics.filter((_, i) => i % Math.max(1, Math.floor(metrics.length / 6)) === 0);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    timeLabels.forEach((metric, i) => {
      const x = padding.left + (chartWidth / Math.max(timeLabels.length - 1, 1)) * i;
      const time = new Date(metric.timestamp);
      const label = `${time.getHours()}:${String(time.getMinutes()).padStart(2, '0')}`;
      ctx.fillText(label, x, height - padding.bottom + 20);
    });

    const dataSets = [
      {
        key: 'heartRate' as const,
        label: 'Heart Rate (bpm)',
        color: '#EF4444',
        gradient: ['rgba(239, 68, 68, 0.3)', 'rgba(239, 68, 68, 0)'],
        min: 60,
        max: 200,
      },
      {
        key: 'temperature' as const,
        label: 'Temp (°C)',
        color: '#F59E0B',
        gradient: ['rgba(245, 158, 11, 0.3)', 'rgba(245, 158, 11, 0)'],
        min: 35,
        max: 42,
      },
      {
        key: 'activityLevel' as const,
        label: 'Activity (%)',
        color: '#10B981',
        gradient: ['rgba(16, 185, 129, 0.3)', 'rgba(16, 185, 129, 0)'],
        min: 0,
        max: 100,
      },
    ];

    const drawLine = (
      data: number[],
      color: string,
      gradientColors: string[],
      min: number,
      max: number
    ) => {
      if (data.length < 2) return;

      const points = data.map((value, i) => ({
        x: padding.left + (chartWidth / (data.length - 1)) * i,
        y: padding.top + chartHeight - ((value - min) / (max - min)) * chartHeight,
      }));

      const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
      gradient.addColorStop(0, gradientColors[0]);
      gradient.addColorStop(1, gradientColors[1]);

      ctx.beginPath();
      ctx.moveTo(points[0].x, height - padding.bottom);
      points.forEach((point, i) => {
        if (i === 0) {
          ctx.lineTo(point.x, point.y);
        } else {
          const prevPoint = points[i - 1];
          const cpx1 = prevPoint.x + (point.x - prevPoint.x) / 3;
          const cpx2 = prevPoint.x + ((point.x - prevPoint.x) * 2) / 3;
          ctx.bezierCurveTo(cpx1, prevPoint.y, cpx2, point.y, point.x, point.y);
        }
      });
      ctx.lineTo(points[points.length - 1].x, height - padding.bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.beginPath();
      points.forEach((point, i) => {
        if (i === 0) {
          ctx.moveTo(point.x, point.y);
        } else {
          const prevPoint = points[i - 1];
          const cpx1 = prevPoint.x + (point.x - prevPoint.x) / 3;
          const cpx2 = prevPoint.x + ((point.x - prevPoint.x) * 2) / 3;
          ctx.bezierCurveTo(cpx1, prevPoint.y, cpx2, point.y, point.x, point.y);
        }
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      points.forEach((point, i) => {
        if (i % Math.max(1, Math.floor(points.length / 20)) === 0 || i === points.length - 1) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = '#1a1a2e';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      });
    };

    dataSets.forEach((dataset) => {
      const data = metrics.map((m) => m[dataset.key]);
      drawLine(data, dataset.color, dataset.gradient, dataset.min, dataset.max);
    });

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, padding.left, 25);

    let legendX = padding.left + 150;
    ctx.font = '11px sans-serif';
    dataSets.forEach((dataset) => {
      ctx.fillStyle = dataset.color;
      ctx.fillRect(legendX, 15, 12, 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.fillText(dataset.label, legendX + 16, 25);
      legendX += 140;
    });

    if (metrics.length > 0) {
      const latestMetric = metrics[metrics.length - 1];
      const valueBoxX = width - padding.right + 10;
      
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      
      dataSets.forEach((dataset, i) => {
        const y = padding.top + i * 30;
        const value = latestMetric[dataset.key];
        
        ctx.fillStyle = dataset.color;
        ctx.fillRect(valueBoxX, y, 8, 8);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(String(value), valueBoxX + 12, y + 9);
        
        ctx.font = '9px sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillText(dataset.label.split(' ')[0], valueBoxX + 12, y + 20);
      });
    }
  }, [metrics, title, height]);

  useEffect(() => {
    drawChart();

    const handleResize = () => {
      drawChart();
    };
    window.addEventListener('resize', handleResize);

    return () => window.removeEventListener('resize', handleResize);
  }, [drawChart]);

  return (
    <div className="health-chart-container" ref={containerRef}>
      <canvas ref={canvasRef} className="health-canvas" />
      {metrics.length === 0 && (
        <div className="no-data-message">
          <p>No health data available</p>
          <span>Data will appear here once collected</span>
        </div>
      )}
    </div>
  );
};

export default HealthTrendChart;
