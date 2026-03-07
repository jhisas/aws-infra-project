import React, { useState } from 'react';
import { KeyRound, Shield, Zap, AlertCircle, Loader2 } from 'lucide-react';

interface AwsAuthModalProps {
    onScanComplete: (data: any) => void;
    onClose: () => void;
}

export function AwsAuthModal({ onScanComplete, onClose }: AwsAuthModalProps) {
    const [accessKey, setAccessKey] = useState('');
    const [secretKey, setSecretKey] = useState('');
    const [sessionToken, setSessionToken] = useState('');
    const [region, setRegion] = useState('us-east-1');

    const [isScanning, setIsScanning] = useState(false);
    const [progress, setProgress] = useState(0);
    const [statusMessage, setStatusMessage] = useState('Waiting to start...');
    const [error, setError] = useState<string | null>(null);
    const [validationError, setValidationError] = useState<string | null>(null);

    const startScan = async () => {
        if (!accessKey.trim() || !secretKey.trim()) {
            setValidationError('Access Key and Secret Key are required.');
            return;
        }
        setValidationError(null);
        setError(null);
        setIsScanning(true);
        setProgress(0);
        setStatusMessage('Initiating connection to AWS...');

        try {
            const response = await fetch('/api/discover', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-aws-access-key': accessKey.trim(),
                    'x-aws-secret-key': secretKey.trim(),
                    'x-aws-session-token': sessionToken.trim(),
                    'x-aws-region': region.trim(),
                }
            });

            if (!response.body) throw new Error("ReadableStream not yet supported in this browser.");

            const reader = response.body.getReader();
            const decoder = new TextDecoder("utf-8");

            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });

                const lines = buffer.split('\n\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const dataStr = line.replace('data: ', '').trim();
                        if (dataStr === '[DONE]') {
                            continue;
                        }

                        try {
                            const data = JSON.parse(dataStr);

                            if (data.error) {
                                throw new Error(data.error);
                            }

                            if (data.status === 'complete') {
                                setProgress(100);
                                setStatusMessage('Discovery complete! Formatting graph...');
                                setTimeout(() => {
                                    onScanComplete(data);
                                }, 1000);
                            } else if (data.step !== undefined && data.total !== undefined) {
                                const calcProgress = Math.round((data.step / data.total) * 100);
                                setProgress(p => Math.max(p, calcProgress));
                                setStatusMessage(data.msg || `Processing step ${data.step} of ${data.total}...`);
                            }
                        } catch (e) {
                            console.error("Failed to parse SSE data:", dataStr, e);
                        }
                    }
                }
            }

        } catch (err: any) {
            console.error(err);
            setError(err.message || 'An unknown error occurred during discovery.');
            setIsScanning(false);
        }
    };

    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(1, 4, 9, 0.85)', backdropFilter: 'blur(8px)',
            padding: 20,
            fontFamily: "'JetBrains Mono', 'Fira Code', monospace"
        }}>
            <div style={{
                position: 'relative', width: '100%', maxWidth: 440,
                background: '#0d1117',
                border: '1px solid #30363d',
                borderRadius: 16,
                boxShadow: '0 0 40px rgba(6, 182, 212, 0.15), 0 20px 25px -5px rgba(0, 0, 0, 0.5)',
                overflow: 'hidden'
            }}>

                {/* Neon Top Bar */}
                <div style={{
                    height: 3, width: '100%',
                    background: 'linear-gradient(90deg, #06b6d4, #3b82f6, #9333ea)'
                }} />

                <div style={{ padding: '24px 28px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                        <h2 style={{
                            fontSize: 18, fontWeight: 700, color: '#e6edf3', margin: 0,
                            display: 'flex', alignItems: 'center', gap: 8
                        }}>
                            <Zap size={20} color="#06b6d4" style={{ filter: 'drop-shadow(0 0 5px rgba(6,182,212,0.5))' }} />
                            Live AWS Discovery
                        </h2>
                        {!isScanning && (
                            <button onClick={onClose} style={{
                                background: 'none', border: 'none', color: '#8b949e', cursor: 'pointer',
                                fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'color 0.2s'
                            }}
                                onMouseEnter={(e) => (e.currentTarget.style.color = '#e6edf3')}
                                onMouseLeave={(e) => (e.currentTarget.style.color = '#8b949e')}
                            >
                                ✕
                            </button>
                        )}
                    </div>

                    {!isScanning ? (
                        <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
                            <p style={{ fontSize: 13, color: '#8b949e', marginBottom: 20, lineHeight: 1.5 }}>
                                Enter your temporary AWS credentials to scan your infrastructure. Credentials are sent directly to the serverless function and never stored.
                            </p>

                            {(validationError || error) && (
                                <div style={{
                                    display: 'flex', alignItems: 'flex-start', gap: 8,
                                    fontSize: 12, color: '#ff7b72', background: 'rgba(255, 123, 114, 0.1)',
                                    padding: 12, borderRadius: 8, border: '1px solid rgba(255, 123, 114, 0.2)',
                                    marginBottom: 16
                                }}>
                                    <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                                    <p style={{ margin: 0 }}>{validationError || error}</p>
                                </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8b949e', marginBottom: 6, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                                        Access Key ID
                                    </label>
                                    <div style={{ position: 'relative' }}>
                                        <KeyRound size={16} color="#8b949e" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                                        <input
                                            type="text"
                                            value={accessKey}
                                            onChange={(e) => setAccessKey(e.target.value)}
                                            placeholder="AKIAIOSFODNN7EXAMPLE"
                                            style={inputStyle}
                                            onFocus={handleFocus}
                                            onBlur={handleBlur}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8b949e', marginBottom: 6, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                                        Secret Access Key
                                    </label>
                                    <div style={{ position: 'relative' }}>
                                        <Shield size={16} color="#8b949e" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                                        <input
                                            type="password"
                                            value={secretKey}
                                            onChange={(e) => setSecretKey(e.target.value)}
                                            placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfi...KEY"
                                            style={inputStyle}
                                            onFocus={handleFocus}
                                            onBlur={handleBlur}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8b949e', marginBottom: 6, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                                        Session Token (Optional)
                                    </label>
                                    <textarea
                                        value={sessionToken}
                                        onChange={(e) => setSessionToken(e.target.value)}
                                        placeholder="Required if using temporary STS"
                                        rows={2}
                                        style={{ ...inputStyle, paddingLeft: 12, resize: 'none' }}
                                        onFocus={handleFocus}
                                        onBlur={handleBlur}
                                    />
                                </div>

                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8b949e', marginBottom: 6, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                                        Region
                                    </label>
                                    <input
                                        type="text"
                                        value={region}
                                        onChange={(e) => setRegion(e.target.value)}
                                        placeholder="us-east-1"
                                        style={{ ...inputStyle, paddingLeft: 12 }}
                                        onFocus={handleFocus}
                                        onBlur={handleBlur}
                                    />
                                </div>
                            </div>

                            <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
                                <button
                                    onClick={onClose}
                                    style={{
                                        flex: 1, padding: '10px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                                        color: '#c9d1d9', background: 'transparent', border: '1px solid #30363d',
                                        cursor: 'pointer', transition: 'all 0.2s', fontFamily: 'inherit'
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = '#21262d')}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={startScan}
                                    style={{
                                        flex: 1, padding: '10px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                                        color: '#fff', background: 'linear-gradient(90deg, #06b6d4, #2563eb)',
                                        border: 'none', cursor: 'pointer', transition: 'all 0.2s',
                                        boxShadow: '0 4px 14px rgba(6, 182, 212, 0.4)', fontFamily: 'inherit'
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.transform = 'translateY(-1px)';
                                        e.currentTarget.style.boxShadow = '0 6px 20px rgba(6, 182, 212, 0.5)';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.transform = 'none';
                                        e.currentTarget.style.boxShadow = '0 4px 14px rgba(6, 182, 212, 0.4)';
                                    }}
                                    onMouseDown={(e) => (e.currentTarget.style.transform = 'translateY(1px)')}
                                    onMouseUp={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
                                >
                                    Start Scan
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div style={{
                            padding: '30px 0', display: 'flex', flexDirection: 'column',
                            alignItems: 'center', textAlign: 'center', animation: 'fadeIn 0.5s ease-out'
                        }}>

                            <div style={{ position: 'relative', marginBottom: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <div style={{
                                    position: 'absolute', inset: 0, borderRadius: '50%',
                                    border: '2px solid rgba(6, 182, 212, 0.2)',
                                    boxShadow: '0 0 20px rgba(6, 182, 212, 0.6)'
                                }} />
                                <div style={{
                                    animation: 'spin 2s linear infinite',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    width: 64, height: 64, color: '#06b6d4'
                                }}>
                                    <Loader2 size={64} style={{ filter: 'drop-shadow(0 0 5px rgba(6,182,212,0.8))' }} />
                                </div>
                                <div style={{
                                    position: 'absolute', inset: 0, display: 'flex',
                                    alignItems: 'center', justifyContent: 'center',
                                    fontSize: 14, fontWeight: 700, color: '#67e8f9', textShadow: '0 0 10px rgba(6,182,212,0.5)'
                                }}>
                                    {progress}%
                                </div>
                            </div>

                            <h3 style={{ fontSize: 16, fontWeight: 600, color: '#e6edf3', margin: '0 0 12px 0' }}>
                                Analyzing Infrastructure
                            </h3>

                            <div style={{
                                width: '100%', height: 6, background: '#161b22', borderRadius: 3,
                                marginBottom: 16, overflow: 'hidden', border: '1px solid #30363d'
                            }}>
                                <div style={{
                                    height: '100%', width: `${progress}%`,
                                    background: 'linear-gradient(90deg, #06b6d4, #3b82f6)',
                                    borderRadius: 3, transition: 'width 0.3s ease-out',
                                    boxShadow: '0 0 10px rgba(6,182,212,0.8)'
                                }} />
                            </div>

                            <p style={{
                                fontSize: 12, color: '#67e8f9', opacity: 0.8, margin: 0,
                                height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center'
                            }}>
                                {statusMessage}
                            </p>

                        </div>
                    )}
                </div>
            </div>
            <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
        </div>
    );
}

// Helper functions for inline styles
const inputStyle: React.CSSProperties = {
    width: '100%', background: '#161b22',
    border: '1px solid #30363d', borderRadius: 8,
    padding: '10px 12px 10px 36px',
    fontSize: 13, color: '#e6edf3',
    outline: 'none', transition: 'all 0.2s',
    fontFamily: 'inherit',
    boxSizing: 'border-box'
};

const handleFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.currentTarget.style.borderColor = '#06b6d4';
    e.currentTarget.style.boxShadow = '0 0 0 1px rgba(6, 182, 212, 0.5)';
};

const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.currentTarget.style.borderColor = '#30363d';
    e.currentTarget.style.boxShadow = 'none';
};
