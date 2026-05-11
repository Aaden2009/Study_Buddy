import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Minimize2, Calculator, Trash2, Plus, History, Delete, Move } from 'lucide-react';
import { motion, AnimatePresence, useDragControls } from 'motion/react';
import { all, create } from 'mathjs';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

const math = create(all);

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Equation {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
}

const COLORS = ['#FF6321', '#22C55E', '#3B82F6', '#A855F7', '#EC4899'];

export const GraphingCalculator = ({ onClose }: { onClose: () => void }) => {
  const dragControls = useDragControls();
  const [mode, setMode] = useState<'graph' | 'standard'>('graph');
  const [equations, setEquations] = useState<Equation[]>([
    { id: '1', expression: 'x^2', color: COLORS[0], visible: true }
  ]);
  const [isMinimized, setIsMinimized] = useState(false);
  const [range, setRange] = useState({ 
    xMin: -10, 
    xMax: 10, 
    xScale: 2,
    yMin: -10, 
    yMax: 10, 
    yScale: 2 
  });
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDraggingRef = useRef(false);
  const lastMousePosRef = useRef({ x: 0, y: 0 });

  // Helper to parse equations into functions
  const fns = useMemo(() => {
    return equations.map(eq => {
      if (!eq.visible || !eq.expression.trim()) return null;
      try {
        let expr = eq.expression.toLowerCase().replace(/ /g, '');
        let type: 'function' | 'implicit' = 'implicit';
        let variable: 'y' | 'x' = 'y'; // for 'function' type

        if (expr.includes('=')) {
          const [left, right] = expr.split('=');
          if (left === 'y' && !right.includes('y')) {
            type = 'function';
            variable = 'y';
            expr = right;
          } else if (left === 'x' && !right.includes('x')) {
            type = 'function';
            variable = 'x';
            expr = right;
          } else {
            expr = `(${left}) - (${right})`;
          }
        } else {
          // No equals sign
          if (expr.includes('x') && !expr.includes('y')) {
            type = 'function';
            variable = 'y';
            // expr stays same (e.g. x^2)
          } else if (expr.includes('y') && !expr.includes('x')) {
            type = 'function';
            variable = 'x';
            // expr stays same (e.g. y^2)
          } else if (!expr.includes('x') && !expr.includes('y')) {
            // Constant, assume y = constant
            type = 'function';
            variable = 'y';
          } else {
            // Both x and y are present but no equals. Assume f(x,y)=0
            type = 'implicit';
          }
        }

        return {
          id: eq.id,
          color: eq.color,
          type,
          variable,
          compiled: math.compile(expr)
        };
      } catch (e) {
        return null;
      }
    });
  }, [equations]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeObserver = new ResizeObserver(entries => {
      for (let entry of entries) {
        const { width, height } = entry.contentRect;
        // Use dpr for sharpness
        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        setTick(t => t + 1);
      }
    });

    resizeObserver.observe(canvas.parentElement!);
    return () => resizeObserver.disconnect();
  }, []);

  const [tick, setTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || mode !== 'graph') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;

    // Clear
    ctx.clearRect(0, 0, width, height);
    
    // Scaling for DPR
    ctx.save();
    // ctx.scale(dpr, dpr); // We'll handle scaling in toScreen directly for better control

    // Coordinate transforms
    const toScreenX = (x: number) => ((x - range.xMin) / (range.xMax - range.xMin)) * width;
    const toScreenY = (y: number) => height - ((y - range.yMin) / (range.yMax - range.yMin)) * height;
    
    // Draw grid
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.15)';
    ctx.lineWidth = 1;
    
    // Vertical grid lines
    const startX = Math.ceil(range.xMin / range.xScale) * range.xScale;
    for (let x = startX; x <= range.xMax; x += range.xScale) {
      const sx = toScreenX(x);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
      
      // Label
      if (Math.abs(x) > 0.0001) {
        ctx.fillStyle = 'rgba(128, 128, 128, 0.5)';
        ctx.font = `${10 * dpr}px sans-serif`;
        ctx.fillText(x.toFixed(1), sx + 4 * dpr, height - 4 * dpr);
      }
    }

    // Horizontal grid lines
    const startY = Math.ceil(range.yMin / range.yScale) * range.yScale;
    for (let y = startY; y <= range.yMax; y += range.yScale) {
      const sy = toScreenY(y);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();

      // Label
      if (Math.abs(y) > 0.0001) {
        ctx.fillStyle = 'rgba(128, 128, 128, 0.5)';
        ctx.font = `${10 * dpr}px sans-serif`;
        ctx.fillText(y.toFixed(1), 4 * dpr, sy - 4 * dpr);
      }
    }

    // Axes
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.4)';
    ctx.lineWidth = 2 * dpr;
    const zeroX = toScreenX(0);
    const zeroY = toScreenY(0);
    
    if (zeroX >= 0 && zeroX <= width) {
      ctx.beginPath();
      ctx.moveTo(zeroX, 0);
      ctx.lineTo(zeroX, height);
      ctx.stroke();
    }
    if (zeroY >= 0 && zeroY <= height) {
      ctx.beginPath();
      ctx.moveTo(0, zeroY);
      ctx.lineTo(width, zeroY);
      ctx.stroke();
    }

    // Plot equations
    fns.forEach(fn => {
      if (!fn) return;
      ctx.strokeStyle = fn.color;
      ctx.lineWidth = 2.5 * dpr;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (fn.type === 'function') {
        // High resolution path plotting
        ctx.beginPath();
        let first = true;
        
        if (fn.variable === 'y') {
          // y = f(x)
          const stepSize = (range.xMax - range.xMin) / (width / (1 * dpr)); 
          for (let x = range.xMin; x <= range.xMax; x += stepSize) {
            try {
              const y = fn.compiled.evaluate({ x });
              if (typeof y === 'number' && isFinite(y)) {
                const sx = toScreenX(x);
                const sy = toScreenY(y);
                if (first) {
                  ctx.moveTo(sx, sy);
                  first = false;
                } else {
                  // Only draw if within reasonable bounds to avoid artifacts at asymptotes
                  if (sy > -height && sy < height * 2) {
                    ctx.lineTo(sx, sy);
                  } else {
                     first = true;
                  }
                }
              } else {
                first = true;
              }
            } catch (e) {
              first = true;
            }
          }
        } else {
          // x = f(y)
          const stepSize = (range.yMax - range.yMin) / (height / (1 * dpr));
          for (let y = range.yMin; y <= range.yMax; y += stepSize) {
            try {
              const x = fn.compiled.evaluate({ y });
              if (typeof x === 'number' && isFinite(x)) {
                const sx = toScreenX(x);
                const sy = toScreenY(y);
                if (first) {
                  ctx.moveTo(sx, sy);
                  first = false;
                } else {
                  if (sx > -width && sx < width * 2) {
                    ctx.lineTo(sx, sy);
                  } else {
                    first = true;
                  }
                }
              } else {
                first = true;
              }
            } catch (e) {
              first = true;
            }
          }
        }
        ctx.stroke();
      } else {
        // Implicit plotting using marching squares
        const resolution = 80; // We can afford more now with the hybrid approach
        const dx = (range.xMax - range.xMin) / resolution;
        const dy = (range.yMax - range.yMin) / resolution;

        for (let i = 0; i < resolution; i++) {
          for (let j = 0; j < resolution; j++) {
            const x0 = range.xMin + i * dx;
            const x1 = x0 + dx;
            const y0 = range.yMin + j * dy;
            const y1 = y0 + dy;

            try {
              const v00 = fn.compiled.evaluate({ x: x0, y: y0 });
              const v10 = fn.compiled.evaluate({ x: x1, y: y0 });
              const v01 = fn.compiled.evaluate({ x: x0, y: y1 });
              const v11 = fn.compiled.evaluate({ x: x1, y: y1 });

              // Robust crossing check
              const edges = [];
              const checkEdge = (va: number, vb: number, xa: number, ya: number, xb: number, yb: number) => {
                if ((va >= 0) !== (vb >= 0)) {
                  const t = Math.abs(va) / (Math.abs(va) + Math.abs(vb));
                  edges.push({ x: xa + (xb - xa) * t, y: ya + (yb - ya) * t });
                }
              };

              checkEdge(v00, v10, x0, y0, x1, y0);
              checkEdge(v10, v11, x1, y0, x1, y1);
              checkEdge(v11, v01, x1, y1, x0, y1);
              checkEdge(v01, v00, x0, y1, x0, y0);

              if (edges.length >= 2) {
                ctx.beginPath();
                ctx.moveTo(toScreenX(edges[0].x), toScreenY(edges[0].y));
                for (let k = 1; k < edges.length; k++) {
                  ctx.lineTo(toScreenX(edges[k].x), toScreenY(edges[k].y));
                }
                ctx.stroke();
              }
            } catch(e) { }
          }
        }
      }
    });

    ctx.restore();
  }, [fns, range, mode, tick]);

  // Standard Mode State
  const [calcInput, setCalcInput] = useState('');
  const [calcResult, setCalcResult] = useState<string | null>(null);
  const [calcHistory, setCalcHistory] = useState<{ query: string, result: string }[]>([]);

  const handleStandardCalc = () => {
    if (!calcInput.trim()) return;
    try {
      // Handle some common TI-84 syntax differences if needed
      let processedInput = calcInput
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/π/g, 'pi');
      
      const result = math.evaluate(processedInput);
      const formattedResult = typeof result === 'number' ? 
        (Number.isInteger(result) ? result.toString() : Number(result.toFixed(8)).toString()) : 
        String(result);
      
      setCalcResult(formattedResult);
      setCalcHistory([{ query: calcInput, result: formattedResult }, ...calcHistory].slice(0, 20));
      setCalcInput('');
    } catch (e) {
      setCalcResult('Error');
    }
  };

  const appendToInput = (val: string) => {
    setCalcInput(prev => prev + val);
  };

  const clearCalc = () => {
    setCalcInput('');
    setCalcResult(null);
  };

  const backspace = () => {
    setCalcInput(prev => prev.slice(0, -1));
  };

  const addEquation = () => {
    const newId = Math.random().toString(36).substr(2, 9);
    setEquations([...equations, { 
      id: newId, 
      expression: '', 
      color: COLORS[equations.length % COLORS.length], 
      visible: true 
    }]);
  };

  const updateEquation = (id: string, expression: string) => {
    setEquations(equations.map(eq => eq.id === id ? { ...eq, expression } : eq));
  };

  const removeEquation = (id: string) => {
    if (equations.length > 1) {
      setEquations(equations.filter(eq => eq.id !== id));
    } else {
      setEquations([{ ...equations[0], expression: '' }]);
    }
  };

  const toggleVisibility = (id: string) => {
    setEquations(equations.map(eq => eq.id === id ? { ...eq, visible: !eq.visible } : eq));
  };

  if (isMinimized) {
    return (
      <motion.button
        layoutId="calculator-window"
        onClick={() => setIsMinimized(false)}
        className="fixed bottom-6 right-6 w-14 h-14 bg-primary text-white rounded-full shadow-2xl flex items-center justify-center z-[100] hover:scale-110 transition-transform"
      >
        <Calculator size={24} />
      </motion.button>
    );
  }

  return (
    <motion.div
      layoutId="calculator-window"
      drag={window.innerWidth > 640}
      dragMomentum={false}
      dragListener={false}
      dragControls={dragControls}
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9, y: 20 }}
      className={cn(
        "fixed z-[100] bg-white dark:bg-[#1E1E1E] shadow-2xl border border-black/5 dark:border-white/5 flex flex-col overflow-hidden",
        "inset-0 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[700px] sm:h-[600px] sm:rounded-2xl"
      )}
    >
      {/* Header */}
      <div 
        onPointerDown={(e) => dragControls.start(e)}
        className="p-4 border-b border-black/5 dark:border-white/5 flex items-center justify-between bg-gray-50 dark:bg-white/5 cursor-move active:cursor-grabbing"
      >
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Calculator size={18} className="text-primary" />
            <span className="font-bold text-sm">Calculator</span>
          </div>
          <div className="flex bg-black/5 dark:bg-white/5 p-1 rounded-lg">
            <button 
              onClick={() => setMode('standard')}
              className={cn(
                "px-3 py-1 text-[10px] font-bold rounded-md transition-all",
                mode === 'standard' ? "bg-white dark:bg-white/10 shadow-sm text-primary" : "text-gray-500"
              )}
            >
              Standard
            </button>
            <button 
              onClick={() => setMode('graph')}
              className={cn(
                "px-3 py-1 text-[10px] font-bold rounded-md transition-all",
                mode === 'graph' ? "bg-white dark:bg-white/10 shadow-sm text-primary" : "text-gray-500"
              )}
            >
              Graphing
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setIsMinimized(true)} className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition-colors">
            <Minimize2 size={16} />
          </button>
          <button onClick={onClose} className="p-2 hover:bg-red-500/10 hover:text-red-500 rounded-lg transition-colors">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-grow flex flex-col sm:flex-row overflow-hidden">
        {mode === 'graph' ? (
          <>
            {/* Equations List */}
            <div className="w-full sm:w-72 border-r border-black/5 dark:border-white/5 flex flex-col bg-gray-50/50 dark:bg-transparent">
              <div className="p-4 flex-grow overflow-y-auto space-y-3">
                {equations.map((eq) => (
                  <div key={eq.id} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => toggleVisibility(eq.id)}
                        className={cn(
                          "w-4 h-4 rounded-full border-2 transition-all",
                          eq.visible ? "bg-current" : "bg-transparent"
                        )}
                        style={{ color: eq.color, borderColor: eq.color }}
                      />
                      <div className="flex-grow relative">
                        <input
                          value={eq.expression}
                          onChange={(e) => updateEquation(eq.id, e.target.value)}
                          placeholder="e.g. x^2 or x^2+y^2=25"
                          className="w-full px-3 py-1.5 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-lg text-sm font-mono outline-none focus:border-primary transition-all"
                        />
                      </div>
                      <button 
                        onClick={() => removeEquation(eq.id)}
                        className="p-1.5 hover:text-red-500 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
                <button 
                  onClick={addEquation}
                  className="w-full py-2 border border-dashed border-black/10 dark:border-white/10 rounded-lg text-xs font-bold text-gray-400 hover:border-primary hover:text-primary transition-all flex items-center justify-center gap-2"
                >
                  <Plus size={14} />
                  Add Equation
                </button>
              </div>
              
              <div className="p-4 border-t border-black/5 dark:border-white/5 bg-gray-50 dark:bg-white/5 overflow-y-auto max-h-48">
                <div className="space-y-4">
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">X Range & Scale</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Min</label>
                        <input 
                          type="number" 
                          value={range.xMin} 
                          onChange={e => setRange({...range, xMin: Number(e.target.value)})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Max</label>
                        <input 
                          type="number" 
                          value={range.xMax} 
                          onChange={e => setRange({...range, xMax: Number(e.target.value)})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Scale</label>
                        <input 
                          type="number" 
                          step="0.1"
                          value={range.xScale} 
                          onChange={e => setRange({...range, xScale: Math.max(0.1, Number(e.target.value))})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Y Range & Scale</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Min</label>
                        <input 
                          type="number" 
                          value={range.yMin} 
                          onChange={e => setRange({...range, yMin: Number(e.target.value)})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Max</label>
                        <input 
                          type="number" 
                          value={range.yMax} 
                          onChange={e => setRange({...range, yMax: Number(e.target.value)})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] opacity-50">Scale</label>
                        <input 
                          type="number" 
                          step="0.1"
                          value={range.yScale} 
                          onChange={e => setRange({...range, yScale: Math.max(0.1, Number(e.target.value))})}
                          className="w-full p-1 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Graph Area */}
            <div className="flex-grow p-4 bg-white dark:bg-[#121212] relative overflow-hidden group">
              <canvas 
                ref={canvasRef}
                width={800}
                height={600}
                className="w-full h-full cursor-move"
                onMouseDown={(e) => {
                  isDraggingRef.current = true;
                  lastMousePosRef.current = { x: e.clientX, y: e.clientY };
                }}
                onMouseMove={(e) => {
                  if (!isDraggingRef.current) return;
                  const dx = e.clientX - lastMousePosRef.current.x;
                  const dy = e.clientY - lastMousePosRef.current.y;
                  lastMousePosRef.current = { x: e.clientX, y: e.clientY };

                  const canvas = canvasRef.current;
                  if (!canvas) return;
                  const worldWidth = range.xMax - range.xMin;
                  const worldHeight = range.yMax - range.yMin;
                  const shiftX = (dx / canvas.clientWidth) * worldWidth;
                  const shiftY = (dy / canvas.clientHeight) * worldHeight;

                  setRange(prev => ({
                    ...prev,
                    xMin: prev.xMin - shiftX,
                    xMax: prev.xMax - shiftX,
                    yMin: prev.yMin + shiftY,
                    yMax: prev.yMax + shiftY
                  }));
                }}
                onMouseUp={() => isDraggingRef.current = false}
                onMouseLeave={() => isDraggingRef.current = false}
                onWheel={(e) => {
                  e.preventDefault();
                  const delta = e.deltaY > 0 ? 1.1 : 0.9;
                  const centerX = (range.xMax + range.xMin) / 2;
                  const centerY = (range.yMax + range.yMin) / 2;
                  const newXHalf = ((range.xMax - range.xMin) * delta) / 2;
                  const newYHalf = ((range.yMax - range.yMin) * delta) / 2;
                  setRange({
                    ...range,
                    xMin: centerX - newXHalf,
                    xMax: centerX + newXHalf,
                    yMin: centerY - newYHalf,
                    yMax: centerY + newYHalf
                  });
                }}
              />
              
              {/* Zoom Controls Overlay */}
              <div className="absolute bottom-6 right-6 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button 
                  onClick={() => {
                    const centerX = (range.xMax + range.xMin) / 2;
                    const centerY = (range.yMax + range.yMin) / 2;
                    const newXHalf = ((range.xMax - range.xMin) * 0.8) / 2;
                    const newYHalf = ((range.yMax - range.yMin) * 0.8) / 2;
                    setRange({ ...range, xMin: centerX - newXHalf, xMax: centerX + newXHalf, yMin: centerY - newYHalf, yMax: centerY + newYHalf });
                  }}
                  className="w-8 h-8 bg-white dark:bg-[#1E1E1E] border border-black/10 dark:border-white/10 rounded-lg shadow-lg flex items-center justify-center hover:bg-primary hover:text-white transition-all"
                >
                  <Plus size={16} />
                </button>
                <button 
                  onClick={() => {
                    const centerX = (range.xMax + range.xMin) / 2;
                    const centerY = (range.yMax + range.yMin) / 2;
                    const newXHalf = ((range.xMax - range.xMin) * 1.2) / 2;
                    const newYHalf = ((range.yMax - range.yMin) * 1.2) / 2;
                    setRange({ ...range, xMin: centerX - newXHalf, xMax: centerX + newXHalf, yMin: centerY - newYHalf, yMax: centerY + newYHalf });
                  }}
                  className="w-8 h-8 bg-white dark:bg-[#1E1E1E] border border-black/10 dark:border-white/10 rounded-lg shadow-lg flex items-center justify-center hover:bg-primary hover:text-white transition-all text-2xl font-light"
                >
                  -
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-grow flex flex-col sm:flex-row overflow-hidden">
            {/* Standard Calculator UI */}
            <div className="flex-grow flex flex-col p-6 space-y-4">
              <div className="flex-grow flex flex-col justify-end bg-gray-50 dark:bg-white/5 p-6 rounded-2xl border border-black/5 dark:border-white/5 min-h-[140px]">
                <div className="text-right space-y-1">
                  <div className="text-sm text-gray-400 font-mono truncate overflow-x-auto whitespace-nowrap">{calcInput || '0'}</div>
                  <div className="text-4xl font-bold font-mono truncate text-primary">{calcResult || '0'}</div>
                </div>
              </div>

              {/* Keypad */}
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {/* Scientific Row 1 */}
                <CalcBtn onClick={() => appendToInput('sin(')} label="sin" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('cos(')} label="cos" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('tan(')} label="tan" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('log(')} label="log" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('ln(')} label="ln" variant="secondary" className="hidden sm:flex" />

                {/* Scientific Row 2 */}
                <CalcBtn onClick={() => appendToInput('^')} label="x^y" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('sqrt(')} label="√" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('(')} label="(" variant="secondary" />
                <CalcBtn onClick={() => appendToInput(')')} label=")" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('pi')} label="π" variant="secondary" className="hidden sm:flex" />

                {/* Scientific Row 3 */}
                <CalcBtn onClick={() => appendToInput('abs(')} label="abs" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('!')} label="x!" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('inv(')} label="1/x" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('mod(')} label="mod" variant="secondary" />
                <CalcBtn onClick={() => appendToInput('e')} label="e" variant="secondary" className="hidden sm:flex" />

                {/* Numbers & Basic Ops */}
                <CalcBtn onClick={() => appendToInput('7')} label="7" />
                <CalcBtn onClick={() => appendToInput('8')} label="8" />
                <CalcBtn onClick={() => appendToInput('9')} label="9" />
                <CalcBtn onClick={clearCalc} label="AC" variant="danger" />
                <CalcBtn onClick={backspace} label={<Delete size={18} />} variant="danger" className="hidden sm:flex" />

                <CalcBtn onClick={() => appendToInput('4')} label="4" />
                <CalcBtn onClick={() => appendToInput('5')} label="5" />
                <CalcBtn onClick={() => appendToInput('6')} label="6" />
                <CalcBtn onClick={() => appendToInput('*')} label="×" variant="primary" />
                <CalcBtn onClick={() => appendToInput('/')} label="÷" variant="primary" className="hidden sm:flex" />

                <CalcBtn onClick={() => appendToInput('1')} label="1" />
                <CalcBtn onClick={() => appendToInput('2')} label="2" />
                <CalcBtn onClick={() => appendToInput('3')} label="3" />
                <CalcBtn onClick={() => appendToInput('-')} label="-" variant="primary" />
                <CalcBtn onClick={() => appendToInput('+')} label="+" variant="primary" className="hidden sm:flex" />

                <CalcBtn onClick={() => appendToInput('0')} label="0" />
                <CalcBtn onClick={() => appendToInput('.')} label="." />
                <CalcBtn onClick={handleStandardCalc} label="=" variant="success" className="col-span-2 sm:col-span-1" />
                <CalcBtn onClick={() => appendToInput('+')} label="+" variant="primary" className="sm:hidden" />
                <CalcBtn onClick={() => appendToInput('/')} label="÷" variant="primary" className="sm:hidden" />
                <CalcBtn onClick={() => appendToInput('e')} label="e" variant="secondary" className="sm:hidden" />
              </div>
            </div>

            {/* History Panel */}
            <div className="w-full sm:w-72 border-l border-black/5 dark:border-white/5 bg-gray-50/50 dark:bg-transparent flex flex-col">
              <div className="p-4 border-b border-black/5 dark:border-white/5 flex items-center gap-2">
                <History size={14} className="text-gray-400" />
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">History</span>
              </div>
              <div className="flex-grow overflow-y-auto p-4 space-y-4">
                {calcHistory.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center opacity-30 space-y-2">
                    <History size={24} />
                    <p className="text-[10px]">No history yet</p>
                  </div>
                )}
                {calcHistory.map((item, i) => (
                  <div 
                    key={i} 
                    className="space-y-1 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 p-2 rounded-lg transition-colors border border-transparent hover:border-black/5 dark:hover:border-white/5"
                    onClick={() => {
                      setCalcInput(item.query);
                      setCalcResult(item.result);
                    }}
                  >
                    <div className="text-[10px] text-gray-400 font-mono truncate">{item.query}</div>
                    <div className="text-sm font-bold font-mono text-primary truncate">= {item.result}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

const CalcBtn = ({ onClick, label, variant = 'default', className }: { onClick: () => void, label: React.ReactNode, variant?: 'default' | 'primary' | 'secondary' | 'danger' | 'success', className?: string }) => {
  const variants = {
    default: "bg-white dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200",
    primary: "bg-primary/10 hover:bg-primary/20 text-primary",
    secondary: "bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 text-gray-500 dark:text-gray-400",
    danger: "bg-red-500/10 hover:bg-red-500/20 text-red-500",
    success: "bg-green-500 hover:bg-green-600 text-white shadow-lg shadow-green-500/20"
  };

  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center justify-center p-3 rounded-xl text-sm font-bold transition-all active:scale-95",
        variants[variant],
        className
      )}
    >
      {label}
    </button>
  );
};
