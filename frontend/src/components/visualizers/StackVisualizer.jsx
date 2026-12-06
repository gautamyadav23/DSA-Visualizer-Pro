import React from 'react';

export default function StackVisualizer({ stack, newIndex, poppingIndex }) {
  return (
    <div className="stage" style={{ flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
      {stack.length === 0 ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center', padding: '24px' }}>
          Stack is empty — enter a number on the left and click <strong>Push</strong>.
        </div>
      ) : (
        <div className="stack-holder">
          {stack.map((value, index) => {
            const isNew = index === newIndex;
            const isPopping = index === poppingIndex;

            let className = "stack-box";
            if (isNew) className += " animate-push";
            if (isPopping) className += " animate-pop";

            return (
              <div className={className} key={index}>
                {value}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
