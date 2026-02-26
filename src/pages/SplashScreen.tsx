
import { useEffect } from 'react';
import { useUserStore, generateUser } from '../stores';

interface SplashScreenProps {
  onStart: () => void;
}

export function SplashScreen({ onStart }: SplashScreenProps) {
  useEffect(() => {
    const user = generateUser('Artist');
    useUserStore.getState().setUser(user);
    const timer = setTimeout(onStart, 2000);
    return () => clearTimeout(timer);
  }, [onStart]);

  return (
    <div className="splash-screen">
      <div className="splash-card">
        <h1 className="splash-title">
          <span className="logo-ink">ink</span>
          <span className="logo-party">
            <span className="lp-1">p</span>
            <span className="lp-2">a</span>
            <span className="lp-3">r</span>
            <span className="lp-4">t</span>
            <span className="lp-5">y</span>
          </span>
        </h1>
        <p className="splash-subtitle">draw anything · invite friends</p>
        <div className="splash-loader">
          <div className="splash-loader-track">
            <div className="splash-loader-fill" />
          </div>
        </div>
      </div>
    </div>
  );
}
