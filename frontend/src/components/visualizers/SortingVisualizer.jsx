import React, { useRef } from 'react';

function describeStep(currentStep, isComplete, currentArray) {
  if (!currentStep) {
    return 'Click "Run" to watch the algorithm execute step by step.';
  }
  if (isComplete) {
    return `Sorting complete! Final sorted array: [${currentArray.join(', ')}]`;
  }
  if (currentStep.swap !== null && currentStep.swap !== undefined) {
    const sw = Array.isArray(currentStep.swap) ? currentStep.swap : [currentStep.swap];
    if (sw.length === 2) {
      return `Swapping index [${sw[0]}] (${currentArray[sw[0]]}) and index [${sw[1]}] (${currentArray[sw[1]]})`;
    }
    return `Writing value ${currentArray[sw[0]]} at index [${sw[0]}]`;
  }
  if (currentStep.compare && currentStep.compare.length === 2) {
    const [i, j] = currentStep.compare;
    return `Comparing index [${i}] (${currentArray[i]}) vs index [${j}] (${currentArray[j]})`;
  }
  if (currentStep.line) {
    return `Executing line ${currentStep.line} in main.py`;
  }
  return 'Initializing array state…';
}

export default function SortingVisualizer({ playback, arrayInput }) {
  const currentStep = playback.currentStep;
  const isRunning = playback.steps.length > 0;
  const isComplete = isRunning && playback.currentIdx === playback.steps.length - 1;

  // Use the array from the current playback step if running, else use the raw user inputs
  const currentArray = isRunning && currentStep ? (currentStep.array || []) : arrayInput;
  const maxValue = currentArray.length > 0 ? Math.max(...currentArray, 1) : 1;

  // Determine which indices are being swapped or compared in the current step
  const swapIndices = isRunning && currentStep && currentStep.swap !== null && currentStep.swap !== undefined
    ? (Array.isArray(currentStep.swap) ? currentStep.swap : [currentStep.swap])
    : [];
  const compareIndices = isRunning && currentStep && currentStep.compare
    ? currentStep.compare
    : [];

  // Cumulative comparisons & swaps up to current playback step
  const metrics = React.useMemo(() => {
    if (!isRunning) return { comparisons: 0, swaps: 0 };
    let comparisons = 0;
    let swaps = 0;
    const limit = Math.min(playback.currentIdx + 1, playback.steps.length);
    for (let i = 0; i < limit; i++) {
      const s = playback.steps[i];
      if (s?.compare) comparisons++;
      if (s?.swap !== null && s?.swap !== undefined) swaps++;
    }
    return { comparisons, swaps };
  }, [isRunning, playback.currentIdx, playback.steps]);

  const animSeconds = Math.min(0.28, Math.max(0.04, (playback.speed * 0.75) / 1000)).toFixed(2);

  // Render variables from the execution trace
  const renderVariables = () => {
    if (!currentStep || !currentStep.variables) return null;
    const entries = Object.entries(currentStep.variables).filter(
      ([name, value]) => name !== 'arr' && typeof value !== 'object'
    );
    if (entries.length === 0) return null;

    return (
      <div className="variable-watch-panel">
        {entries.map(([name, value]) => (
          <div className="var-pill" key={name}>
            <span className="var-name">{name}</span>
            <span className="var-val">{String(value)}</span>
          </div>
        ))}
      </div>
    );
  };

  const containerRef = useRef(null);
  const stepMessage = describeStep(isRunning ? currentStep : null, isComplete, currentArray);

  return (
    <div className="stage" style={{ flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', height: '100%', position: 'relative', paddingTop: '12px', paddingBottom: '64px' }}>
      {/* Top Bar: Legend, Step Narration, and Live Counters */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px', zIndex: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          {/* Color Legend */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.73rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: 'linear-gradient(to top, var(--primary), var(--secondary))', display: 'inline-block' }} />
              Default
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#fbbf24', display: 'inline-block' }} />
              Comparing
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#f43f5e', display: 'inline-block' }} />
              Swapping / Write
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#10b981', display: 'inline-block' }} />
              Sorted
            </span>
          </div>

          {/* Live Metrics */}
          {isRunning && (
            <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
              <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(251,191,36,0.12)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.25)' }}>
                Comparisons: {metrics.comparisons}
              </span>
              <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(244,63,94,0.12)', color: '#f43f5e', border: '1px solid rgba(244,63,94,0.25)' }}>
                Swaps: {metrics.swaps}
              </span>
            </div>
          )}
        </div>

        {/* Plain-English Step Narration */}
        <div style={{
          background: isComplete ? 'rgba(16, 185, 129, 0.1)' : 'rgba(99, 102, 241, 0.08)',
          border: `1px solid ${isComplete ? 'rgba(16, 185, 129, 0.3)' : 'rgba(99, 102, 241, 0.2)'}`,
          borderRadius: '8px',
          padding: '8px 12px',
          fontSize: '0.82rem',
          fontWeight: 500,
          color: isComplete ? '#10b981' : 'var(--text-primary)',
          textAlign: 'center',
        }}>
          {stepMessage}
        </div>
      </div>

      {renderVariables()}

      {/* Bars Stage */}
      <div className="sorting-container" ref={containerRef} style={{ flex: 1, paddingBottom: '12px' }}>
        {currentArray.map((val, idx) => {
          const isSwap = swapIndices.includes(idx);
          const isCompare = compareIndices.includes(idx);

          let barBg = 'linear-gradient(to top, var(--primary), var(--secondary))';
          let boxShadow = '0 2px 10px rgba(139, 92, 246, 0.25)';
          let transform = 'none';
          let extraClass = '';

          if (isComplete) {
            barBg = 'linear-gradient(to top, #059669, #10b981)';
            boxShadow = '0 0 14px rgba(16, 185, 129, 0.45)';
          } else if (isSwap && swapIndices.length === 2) {
            barBg = 'linear-gradient(to top, #f43f5e, #be123c)';
            boxShadow = '0 0 18px rgba(244, 63, 94, 0.55)';
            extraClass = 'bar-swapping';

            const otherIdx = swapIndices[0] === idx ? swapIndices[1] : swapIndices[0];
            const gap = 8;
            const barCount = currentArray.length;
            const containerWidth = containerRef.current ? containerRef.current.clientWidth : 600;
            const maxBarWidth = 45;
            const barWidth = Math.min(maxBarWidth, (containerWidth - gap * (barCount - 1)) / barCount);
            const distance = (otherIdx - idx) * (barWidth + gap);
            transform = `translateX(${distance}px) translateY(-6px)`;
          } else if (isSwap) {
            barBg = 'linear-gradient(to top, #f43f5e, #be123c)';
            boxShadow = '0 0 15px rgba(244, 63, 94, 0.6)';
            transform = 'translateY(-4px)';
          } else if (isCompare) {
            barBg = 'linear-gradient(to top, #fbbf24, #d97706)';
            boxShadow = '0 0 12px rgba(251, 191, 36, 0.5)';
          }

          const hPct = (val / maxValue) * 100;

          return (
            <div key={idx} style={{ flex: 1, maxWidth: '45px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: '4px' }}>
              <div
                className={`bar ${extraClass}`}
                style={{
                  width: '100%',
                  height: `${Math.max(hPct, 15)}%`,
                  background: barBg,
                  boxShadow,
                  transform,
                  transition: `height ${animSeconds}s cubic-bezier(0.4, 0, 0.2, 1), background 0.12s, box-shadow 0.12s, transform ${animSeconds}s cubic-bezier(0.34, 1.56, 0.64, 1)`,
                  zIndex: isSwap ? 5 : 1,
                }}
              >
                {val}
              </div>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                [{idx}]
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
