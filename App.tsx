
import React, { useState, useCallback, useRef, useEffect } from 'react';
import FuturisticOrb from './components/FuturisticOrb';
import { SessionStatus } from './types';

const WEBHOOK_URL = 'https://webhook.servidornivelo.shop/webhook/09ab48a4-3dcd-43c8-9c85-5f3f0d02aa65';

const App: React.FC = () => {
  const [status, setStatus] = useState<SessionStatus>(SessionStatus.IDLE);
  const [amplitude, setAmplitude] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  
  // New states for text outputs
  const [englishText, setEnglishText] = useState<string>("");
  const [portugueseText, setPortugueseText] = useState<string>("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  const cleanup = useCallback(() => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    if (sourceRef.current) {
      try { sourceRef.current.stop(); } catch (e) {}
      sourceRef.current = null;
    }
    setAmplitude(0);
  }, []);

  const monitorAmplitude = (analyser: AnalyserNode) => {
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const update = () => {
      if (!analyser) return;
      analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
      const avg = sum / dataArray.length;
      setAmplitude(avg / 128); 
      animationFrameRef.current = requestAnimationFrame(update);
    };
    update();
  };

  const startListening = async () => {
    try {
      cleanup();
      setErrorMessage(null);
      setEnglishText("");
      setPortugueseText("");
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') await ctx.resume();

      const analyser = ctx.createAnalyser();
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      analyserRef.current = analyser;

      const options = { mimeType: 'audio/webm;codecs=opus' };
      const mediaRecorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported(options.mimeType) ? options : undefined);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType });
        sendToWebhook(audioBlob);
        stream.getTracks().forEach(t => t.stop());
      };

      mediaRecorder.start();
      setStatus(SessionStatus.LISTENING);
      monitorAmplitude(analyser);
    } catch (err: any) {
      setErrorMessage("Microfone não encontrado ou acesso negado. Verifique as permissões do navegador.");
      setStatus(SessionStatus.IDLE);
    }
  };

  const sendToWebhook = async (blob: Blob) => {
    setStatus(SessionStatus.CONNECTING);
    setAmplitude(0);
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);

    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Audio = (reader.result as string).split(',')[1];
        
        let response;
        try {
          response = await fetch(WEBHOOK_URL, {
            method: 'POST',
            mode: 'cors',
            headers: { 
              'Content-Type': 'application/json',
              'Accept': 'application/json, audio/*'
            },
            body: JSON.stringify({
              audio: base64Audio,
              mimeType: blob.type,
              filename: 'input_audio.webm',
              timestamp: new Date().toISOString()
            })
          });
        } catch (fetchErr) {
          console.error("Fetch Error Detail:", fetchErr);
          throw new Error("Erro de Conexão: O servidor n8n pode estar offline ou bloqueando a requisição (CORS). Certifique-se que o n8n permite a origem deste app.");
        }

        if (!response.ok) {
          const errorText = await response.text();
          console.error("Server Response Error:", errorText);
          throw new Error(`Servidor n8n retornou erro: ${response.status} ${response.statusText}`);
        }

        const contentType = response.headers.get('content-type') || '';
        let audioBufferData: ArrayBuffer | null = null;

        if (contentType.includes('application/json')) {
          const json = await response.json();
          console.log("Response JSON:", json);
          
          const data = Array.isArray(json) ? json[0] : json;
          
          if (data.English || data.english || data.en) setEnglishText(data.English || data.english || data.en);
          if (data.Portuguese || data.portuguese || data.pt) setPortugueseText(data.Portuguese || data.portuguese || data.pt);

          const potentialAudioKeys = ['audio', 'data', 'output', 'audio_base64', 'file', 'content'];
          let base64Response = '';

          for (const key of potentialAudioKeys) {
            if (data[key] && typeof data[key] === 'string' && data[key].length > 100) {
              base64Response = data[key];
              break;
            }
          }

          if (!base64Response) {
            const keysFound = Object.keys(data).join(', ');
            throw new Error(`Áudio não encontrado no JSON. Campos recebidos: ${keysFound}. Garanta que o n8n retorne o áudio em Base64 num campo chamado 'audio'.`);
          }

          base64Response = base64Response.replace(/^data:audio\/\w+;base64,/, '').replace(/\s/g, '');
          
          try {
            const binaryString = atob(base64Response);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
            audioBufferData = bytes.buffer;
          } catch (e) {
            throw new Error("Erro ao processar Base64. A string de áudio retornada é inválida.");
          }
        } else {
          audioBufferData = await response.arrayBuffer();
        }

        if (audioBufferData && audioBufferData.byteLength > 0) {
          playResponse(audioBufferData);
        } else if (!englishText && !portugueseText) {
          throw new Error("O servidor não retornou áudio nem texto.");
        } else {
           setStatus(SessionStatus.IDLE);
        }
      };
    } catch (err: any) {
      setErrorMessage(err.message || "Erro inesperado na comunicação.");
      setStatus(SessionStatus.IDLE);
    }
  };

  const playResponse = async (arrayBuffer: ArrayBuffer) => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') await ctx.resume();

      const bufferCopy = arrayBuffer.slice(0);
      
      try {
        const audioBuffer = await ctx.decodeAudioData(bufferCopy);
        const source = ctx.createBufferSource();
        const analyser = ctx.createAnalyser();
        source.buffer = audioBuffer;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        
        sourceRef.current = source;
        setStatus(SessionStatus.SPEAKING);
        monitorAmplitude(analyser);

        source.onended = () => {
          setStatus(SessionStatus.IDLE);
          setAmplitude(0);
          if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        };

        source.start(0);
      } catch (decodeErr) {
        console.error("Decode Error:", decodeErr);
        throw new Error("Formato de áudio incompatível. Use MP3, WAV ou OGG Opus.");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Erro ao reproduzir áudio.");
      setStatus(SessionStatus.IDLE);
    }
  };

  const handleToggle = () => {
    if (status === SessionStatus.IDLE || status === SessionStatus.ERROR) {
      startListening();
    } else if (status === SessionStatus.LISTENING) {
      mediaRecorderRef.current?.stop();
    } else {
      cleanup();
      setStatus(SessionStatus.IDLE);
      setErrorMessage(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-between py-6 md:py-12 px-4 relative bg-[#030712] selection:bg-blue-500/30">
      {/* Background decoration */}
      <div className="absolute top-0 left-0 w-full h-full -z-10 bg-radial-at-t from-blue-900/20 to-transparent pointer-events-none" />
      
      <header className="text-center z-10 pt-4 group">
        <h1 className="text-3xl md:text-5xl font-black text-white mb-1 tracking-tight transition-all duration-300 group-hover:text-blue-400">
          AI English <span className="text-blue-500 group-hover:text-white">Professor</span>
        </h1>
        <p className="text-blue-300/30 font-medium tracking-[0.4em] text-[10px] md:text-xs uppercase">
          Agent Response Interface
        </p>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center w-full z-10 space-y-8 md:space-y-12 max-w-4xl mx-auto py-8">
        
        <div className="flex flex-col items-center justify-center w-full">
            <FuturisticOrb status={status} amplitude={amplitude} />
        </div>

        {/* Text Response Area */}
        {(englishText || portugueseText) && (
          <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in slide-in-from-bottom-8 duration-700">
            {/* English Card */}
            <div className="bg-white/5 border border-blue-500/20 backdrop-blur-xl rounded-2xl p-6 md:p-8 shadow-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-500 opacity-50"></div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-[10px] font-bold text-blue-400 uppercase tracking-widest bg-blue-500/10 px-2 py-0.5 rounded">English</span>
                <i className="fa-solid fa-language text-blue-500/30 text-xs"></i>
              </div>
              <p className="text-white text-base md:text-xl font-medium leading-relaxed">
                {englishText}
              </p>
            </div>

            {/* Portuguese Card */}
            <div className="bg-white/5 border border-emerald-500/20 backdrop-blur-xl rounded-2xl p-6 md:p-8 shadow-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1.5 h-full bg-emerald-500 opacity-50"></div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-2 py-0.5 rounded">Português</span>
                <i className="fa-solid fa-flag text-emerald-500/30 text-xs"></i>
              </div>
              <p className="text-gray-300 text-base md:text-xl font-normal leading-relaxed italic">
                {portugueseText}
              </p>
            </div>
          </div>
        )}
      </main>

      <footer className="flex flex-col items-center gap-6 z-10 w-full max-w-md mt-auto pb-8">
        {errorMessage && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-300 px-6 py-4 rounded-xl text-xs mb-2 text-center max-w-full backdrop-blur-md shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-center gap-3">
              <i className="fa-solid fa-circle-exclamation text-red-500 text-lg"></i>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        <div className="relative flex flex-col items-center gap-4">
          <button
            onClick={handleToggle}
            className={`group relative flex items-center justify-center w-20 h-20 md:w-28 md:h-28 rounded-full transition-all duration-500 transform hover:scale-105 active:scale-90 shadow-2xl ${
              status === SessionStatus.IDLE 
                ? 'bg-blue-600 hover:bg-blue-500' 
                : status === SessionStatus.LISTENING 
                ? 'bg-red-600 animate-pulse' 
                : status === SessionStatus.CONNECTING
                ? 'bg-amber-600 cursor-wait'
                : 'bg-white/10 border border-white/20 backdrop-blur-md hover:bg-white/20'
            }`}
          >
            {status === SessionStatus.IDLE ? (
              <i className="fa-solid fa-microphone text-3xl md:text-4xl text-white"></i>
            ) : status === SessionStatus.CONNECTING ? (
              <i className="fa-solid fa-cloud-arrow-up fa-bounce text-3xl md:text-4xl text-white"></i>
            ) : status === SessionStatus.LISTENING ? (
              <i className="fa-solid fa-stop text-3xl md:text-4xl text-white"></i>
            ) : (
              <i className="fa-solid fa-volume-high animate-pulse text-3xl md:text-4xl text-white"></i>
            )}
            
            {(status === SessionStatus.LISTENING || status === SessionStatus.SPEAKING) && (
              <span className="absolute inset-[-8px] rounded-full border-2 border-white/10 animate-[ping_2s_linear_infinite] opacity-50"></span>
            )}
          </button>

          <div className="flex flex-col items-center gap-1">
            <p className="text-white/80 text-xs md:text-sm font-bold tracking-widest uppercase">
              {status === SessionStatus.IDLE && 'Iniciar Conversa'}
              {status === SessionStatus.LISTENING && 'Ouvindo...'}
              {status === SessionStatus.CONNECTING && 'Processando'}
              {status === SessionStatus.SPEAKING && 'Professor Speaking'}
            </p>
          </div>
        </div>
      </footer>

      <div className="absolute inset-0 pointer-events-none opacity-[0.02] bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')]"></div>
    </div>
  );
};

export default App;
