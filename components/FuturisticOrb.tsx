
import React from 'react';
import { SessionStatus } from '../types';

interface FuturisticOrbProps {
  status: SessionStatus;
  amplitude: number;
}

const FuturisticOrb: React.FC<FuturisticOrbProps> = ({ status, amplitude }) => {
  const isSpeaking = status === SessionStatus.SPEAKING;
  const isListening = status === SessionStatus.LISTENING;

  // Escala dinâmica baseada na amplitude real capturada do Analyser
  const baseScale = isSpeaking || isListening ? 1 + amplitude * 0.8 : 1;
  const glowIntensity = isSpeaking || isListening ? 0.4 + amplitude * 0.6 : 0.2;

  return (
    <div className="relative flex flex-col items-center justify-center w-full max-w-[280px] aspect-square md:max-w-[380px]">
      <div className="relative w-full h-full flex items-center justify-center">
        {/* Anéis de Rotação */}
        <div 
          className="absolute inset-[2%] rounded-full border border-blue-500/10 border-t-blue-400/40 animate-orbit"
          style={{ transform: `scale(${baseScale * 1.1})`, animationDuration: '8s' }}
        />
        <div 
          className="absolute inset-[8%] rounded-full border border-purple-500/5 border-b-purple-400/30 animate-orbit"
          style={{ 
            animationDirection: 'reverse', 
            animationDuration: '15s',
            transform: `scale(${baseScale * 1.05})`
          }}
        />

        {/* Núcleo do Orbe */}
        <div 
          className="relative w-[75%] h-[75%] rounded-full transition-transform duration-75 ease-out flex items-center justify-center overflow-hidden"
          style={{ 
            transform: `scale(${baseScale})`,
            background: 'radial-gradient(circle at 35% 35%, #3b82f6 0%, #1e3a8a 60%, #030712 100%)',
            boxShadow: `0 0 ${20 + amplitude * 100}px ${5 + amplitude * 20}px rgba(59, 130, 246, ${glowIntensity})`
          }}
        >
          <div className="absolute inset-0 bg-blue-500/10 mix-blend-overlay animate-pulse" />
          
          {/* Brilho Reativo Central */}
          <div className={`w-1/4 h-1/4 rounded-full bg-white/10 blur-3xl transition-all duration-100 ${isSpeaking ? 'bg-cyan-300/40 scale-150' : isListening ? 'bg-green-300/20 scale-110' : 'scale-100'}`} />
          
          {/* Grid Sci-Fi */}
          <svg className="absolute inset-0 w-full h-full opacity-10" viewBox="0 0 100 100">
            <defs>
              <pattern id="orb-grid" width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M 10 0 L 0 0 0 10" fill="none" stroke="white" strokeWidth="0.2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#orb-grid)" />
          </svg>
        </div>
      </div>

      <div className="mt-6 text-center px-4 min-h-[1.5rem]">
        <span className={`text-[9px] md:text-xs tracking-[0.3em] font-bold uppercase transition-colors duration-300 block ${
          status === SessionStatus.SPEAKING ? 'text-cyan-400' : 
          status === SessionStatus.LISTENING ? 'text-green-400' : 
          status === SessionStatus.CONNECTING ? 'text-yellow-400 animate-pulse' : 'text-blue-500/30'
        }`}>
          {status === SessionStatus.SPEAKING ? 'Professor Speaking' : 
           status === SessionStatus.LISTENING ? 'Listening to you' :
           status === SessionStatus.CONNECTING ? 'Syncing with n8n' : 'Voice Interface Idle'}
        </span>
      </div>
    </div>
  );
};

export default FuturisticOrb;
