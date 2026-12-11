import React, { Suspense, useEffect, useState } from 'react';
import { Box } from 'lucide-react';
import type { Appliance3DViewerProps } from './Appliance3DViewer';

const Appliance3DViewerLazy = React.lazy(() =>
  import('./Appliance3DViewer').then((m) => ({ default: m.Appliance3DViewer })),
);

const ViewerPlaceholder: React.FC<{ type?: Appliance3DViewerProps['type'] }> = ({ type }) => (
  <div
    className="w-full h-full min-h-[320px] flex flex-col items-center justify-center relative select-none"
    aria-hidden="true"
  >
    <div className="w-48 h-48 rounded-full bg-gradient-to-b from-[#2b1d16]/10 to-[#2b1d16]/5 border border-[#cea981]/30 flex flex-col items-center justify-center gap-2 shadow-inner">
      <Box className="w-10 h-10 text-[#2b1d16]/45" />
      <span className="text-[11px] font-bold text-[#2b1d16]/60 tracking-wide">
        {type === 'washer' ? '3D Electrolux' : '3D Showroom'}
      </span>
    </div>
    <div className="mt-3 w-40 h-3 rounded-full bg-[#141822]/25 blur-[2px]" />
  </div>
);

export const LazyAppliance3DViewer: React.FC<Appliance3DViewerProps> = (props) => {
  const [shouldMount, setShouldMount] = useState(false);

  useEffect(() => {
    if (shouldMount) return;
    let cancelled = false;
    let idleId: number | undefined;

    const activate = () => {
      if (!cancelled) setShouldMount(true);
    };

    const timerId = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(activate, { timeout: 1200 });
      } else {
        activate();
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [shouldMount]);

  return (
    <div
      className="w-full h-full min-h-[320px]"
      onPointerEnter={() => setShouldMount(true)}
      onPointerDown={() => setShouldMount(true)}
    >
      {shouldMount ? (
        <Suspense fallback={<ViewerPlaceholder type={props.type} />}>
          <Appliance3DViewerLazy {...props} />
        </Suspense>
      ) : (
        <ViewerPlaceholder type={props.type} />
      )}
    </div>
  );
};
