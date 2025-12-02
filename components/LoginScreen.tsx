import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Lock, AlertCircle, Info, UserPlus, LogIn, Mail, ArrowLeft, CheckCircle2, Send, X, Bell } from 'lucide-react';
import { User } from '../types';
import { parseJwt } from '../services/authService';

declare var google: any;

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  onRegister: (name: string, email: string) => void;
  allowedEmails: string[];
  googleClientId: string;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess, onRegister, allowedEmails, googleClientId }) => {
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Login State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Registration State
  const [isRegistering, setIsRegistering] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Verification State
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  
  // Simulation Notification State
  const [simulatedEmail, setSimulatedEmail] = useState<{code: string, visible: boolean} | null>(null);

  // Check if the Client ID is configured or is just the placeholder
  const isGoogleConfigured = googleClientId && !googleClientId.includes("YOUR_GOOGLE_CLIENT_ID");

  // Handle Google Response
  const handleCredentialResponse = (response: any) => {
    const token = response.credential;
    const user = parseJwt(token);

    if (user) {
      if (allowedEmails.includes(user.email)) {
        onLoginSuccess(user);
      } else {
        setError(`Acesso negado. O email ${user.email} não possui uma conta vinculada.`);
      }
    } else {
      setError("Falha ao autenticar com Google.");
    }
  };

  // Initialize Google Button only if Configured
  useEffect(() => {
    /* global google */
    if (isGoogleConfigured && typeof google !== 'undefined' && googleButtonRef.current && !isVerifying) {
      try {
        google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleCredentialResponse,
        });
        google.accounts.id.renderButton(googleButtonRef.current, {
          theme: 'filled_black',
          size: 'large',
          width: '100%',
          type: 'standard',
          shape: 'pill',
          text: isRegistering ? 'signup_with' : 'signin_with'
        });
      } catch (e) {
        console.error("Google Auth Error:", e);
      }
    }
  }, [googleClientId, isGoogleConfigured, isRegistering, isVerifying]);

  // Standard Login (Dev/Simulated)
  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (allowedEmails.includes(email)) {
       if (password.length < 3) {
           setError("Senha inválida.");
           return;
       }
       onLoginSuccess({
        email: email,
        name: "Usuário", 
        picture: "", 
        sub: `user-${email}`
      });
    } else {
      setError(`Conta não encontrada para ${email}. Verifique o email ou crie uma conta.`);
    }
  };

  // Step 1: Request Verification Code
  const handleRegisterSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);

      if (!regName || !regEmail || !regPassword) {
          setError("Preencha todos os campos.");
          return;
      }

      if (allowedEmails.includes(regEmail)) {
          setError("Este email já está cadastrado. Faça login.");
          return;
      }

      // Generate OTP
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      setGeneratedCode(code);
      setIsVerifying(true);
      
      // Simulate Email Sending with In-App Notification
      setSimulatedEmail({ code, visible: true });
  };

  // Step 2: Verify Code and Create Account
  const handleVerificationSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);

      if (verificationCode === generatedCode) {
          // Success
          onRegister(regName, regEmail);
      } else {
          setError("Código de verificação incorreto. Tente novamente.");
      }
  };

  const resendCode = () => {
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      setGeneratedCode(code);
      setSimulatedEmail({ code, visible: true });
      setError(null);
  };

  const copyCode = () => {
      if(simulatedEmail) {
          navigator.clipboard.writeText(simulatedEmail.code);
          setVerificationCode(simulatedEmail.code);
      }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      
      {/* Background Decor */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-blue-600/10 rounded-full blur-3xl"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-purple-600/10 rounded-full blur-3xl"></div>
      </div>

      {/* SIMULATED EMAIL NOTIFICATION TOAST */}
      {simulatedEmail && simulatedEmail.visible && (
        <div className="fixed top-6 right-6 md:right-auto z-50 animate-bounce-in">
            <div className="bg-slate-800 border-l-4 border-blue-500 text-white p-4 rounded shadow-2xl max-w-sm flex flex-col gap-2 relative">
                <button 
                    onClick={() => setSimulatedEmail(null)}
                    className="absolute top-2 right-2 text-slate-400 hover:text-white"
                >
                    <X className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2 text-blue-400 font-bold text-sm uppercase">
                    <Bell className="w-4 h-4" />
                    Simulação de E-mail
                </div>
                <div className="text-sm text-slate-300">
                    <p>Olá <strong>{regName}</strong>, seu código de verificação é:</p>
                    <div className="my-2 bg-slate-950 p-3 rounded text-center font-mono text-2xl tracking-widest text-white border border-slate-700">
                        {simulatedEmail.code}
                    </div>
                    <p className="text-xs text-slate-500 italic">
                        (Como não temos servidor de e-mail, exibimos aqui)
                    </p>
                </div>
                <button 
                    onClick={copyCode}
                    className="text-xs bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 py-1 px-2 rounded transition-colors"
                >
                    Clique para preencher automaticamente
                </button>
            </div>
        </div>
      )}

      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-8 relative z-10 animate-fade-in">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="bg-blue-600/20 p-4 rounded-full mb-4 border border-blue-500/30 shadow-lg shadow-blue-500/10">
            <ShieldCheck className="w-10 h-10 text-blue-500" />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">AccessGuard</h1>
          <p className="text-slate-400 mt-2 text-sm">
              {isVerifying 
                ? 'Verificação de Segurança' 
                : isRegistering 
                    ? 'Crie sua conta para acessar' 
                    : 'Área Restrita - Autenticação Necessária'
              }
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-900/20 border border-red-500/20 rounded-lg flex items-start gap-3 text-red-400 text-sm animate-shake">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {isVerifying ? (
            // --- VERIFICATION VIEW ---
            <div className="animate-fade-in">
                <div className="text-center mb-6 bg-slate-800/50 p-4 rounded-xl border border-slate-700">
                    <Mail className="w-8 h-8 text-blue-400 mx-auto mb-2" />
                    <p className="text-sm text-slate-300">
                        Enviamos um código de 6 dígitos para:
                    </p>
                    <p className="font-bold text-white text-sm mt-1">{regEmail}</p>
                </div>

                <form onSubmit={handleVerificationSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-2 text-center">Código de Confirmação</label>
                        <input 
                            type="text" 
                            placeholder="000000" 
                            maxLength={6}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-center text-2xl tracking-[0.5em] font-mono text-white focus:outline-none focus:border-blue-500 transition-colors"
                            value={verificationCode}
                            onChange={(e) => setVerificationCode(e.target.value.replace(/[^0-9]/g, ''))}
                            autoFocus
                        />
                    </div>

                    <button 
                        type="submit"
                        className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-lg text-sm font-bold transition-all shadow-md hover:shadow-blue-500/20 flex items-center justify-center gap-2"
                    >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirmar e Acessar
                    </button>
                </form>

                <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
                    <button onClick={() => setIsVerifying(false)} className="hover:text-slate-300 flex items-center gap-1 transition-colors">
                        <ArrowLeft className="w-3 h-3" /> Corrigir email
                    </button>
                    <button onClick={resendCode} className="hover:text-blue-400 flex items-center gap-1 transition-colors">
                        Reenviar código <Send className="w-3 h-3" />
                    </button>
                </div>
            </div>
        ) : (
            // --- LOGIN / REGISTER VIEW ---
            <>
                {/* TABS */}
                <div className="grid grid-cols-2 gap-2 mb-6 p-1 bg-slate-950 rounded-lg border border-slate-800">
                    <button 
                        onClick={() => { setIsRegistering(false); setError(null); }}
                        className={`py-2 text-sm font-semibold rounded-md transition-all ${!isRegistering ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        Entrar
                    </button>
                    <button 
                        onClick={() => { setIsRegistering(true); setError(null); }}
                        className={`py-2 text-sm font-semibold rounded-md transition-all ${isRegistering ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        Criar Conta
                    </button>
                </div>

                <div className="space-y-6">
                {/* Google Button Container */}
                {isGoogleConfigured ? (
                    <div>
                    <div className="flex items-center gap-2 mb-2">
                        <div className="h-px flex-1 bg-slate-700"></div>
                        <span className="text-xs text-slate-500 uppercase font-bold">Google Workspace</span>
                        <div className="h-px flex-1 bg-slate-700"></div>
                    </div>
                    <div ref={googleButtonRef} className="w-full flex justify-center h-[40px] min-h-[40px]">
                        {typeof google === 'undefined' && (
                            <div className="text-xs text-slate-500 italic">Carregando script Google...</div>
                        )}
                    </div>
                    {isRegistering && (
                        <p className="text-[10px] text-center text-slate-500 mt-1">
                            Ao se cadastrar ou entrar com Google, sua conta é vinculada automaticamente pelo email.
                        </p>
                    )}
                    </div>
                ) : null}

                {!isGoogleConfigured && (
                    <div className="flex items-center gap-2 mb-2">
                        <div className="h-px flex-1 bg-slate-700"></div>
                        <span className="text-xs text-slate-500 uppercase font-bold">
                            {isRegistering ? 'Cadastro Manual' : 'Login'}
                        </span>
                        <div className="h-px flex-1 bg-slate-700"></div>
                    </div>
                )}

                {/* FORM AREA */}
                {isRegistering ? (
                    // REGISTER FORM
                    <form onSubmit={handleRegisterSubmit} className="space-y-3">
                        <div>
                            <input 
                                type="text" 
                                placeholder="Seu Nome Completo" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-slate-200 text-sm focus:outline-none focus:border-blue-500 placeholder-slate-600 transition-colors"
                                value={regName}
                                onChange={(e) => setRegName(e.target.value)}
                                required
                            />
                        </div>
                        <div>
                            <input 
                                type="email" 
                                placeholder="Seu Email Corporativo" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-slate-200 text-sm focus:outline-none focus:border-blue-500 placeholder-slate-600 transition-colors"
                                value={regEmail}
                                onChange={(e) => setRegEmail(e.target.value)}
                                required
                            />
                        </div>
                        <div>
                            <input 
                                type="password" 
                                placeholder="Crie uma Senha" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-slate-200 text-sm focus:outline-none focus:border-blue-500 placeholder-slate-600 transition-colors"
                                value={regPassword}
                                onChange={(e) => setRegPassword(e.target.value)}
                                required
                            />
                        </div>
                        <button 
                            type="submit"
                            className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-lg text-sm font-bold transition-all shadow-md hover:shadow-blue-500/20 flex items-center justify-center gap-2"
                        >
                            <UserPlus className="w-4 h-4" />
                            Continuar
                        </button>
                    </form>
                ) : (
                    // LOGIN FORM
                    <form onSubmit={handleLoginSubmit} className="space-y-3">
                        {/* Hint for testing */}
                        {!isGoogleConfigured && (
                            <div className="mb-2 text-xs text-slate-400 bg-slate-900/50 p-2 rounded border border-slate-700 flex gap-2">
                                <Info className="w-4 h-4 text-blue-400 flex-shrink-0" />
                                <span>Teste: <strong className="text-slate-200">admin@empresa.com</strong> (qualquer senha)</span>
                            </div>
                        )}

                        <div>
                            <input 
                                type="email" 
                                placeholder="Email" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-slate-200 text-sm focus:outline-none focus:border-blue-500 placeholder-slate-600 transition-colors"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                        <div>
                            <input 
                                type="password" 
                                placeholder="Senha" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-slate-200 text-sm focus:outline-none focus:border-blue-500 placeholder-slate-600 transition-colors"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>
                        <button 
                            type="submit"
                            className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-lg text-sm font-bold transition-all shadow-md hover:shadow-blue-500/20 flex items-center justify-center gap-2"
                        >
                            <LogIn className="w-4 h-4" />
                            Acessar Painel
                        </button>
                    </form>
                )}
                </div>
            </>
        )}

        <div className="mt-8 text-center">
            <p className="text-xs text-slate-600 flex items-center justify-center gap-1">
                <Lock className="w-3 h-3" />
                Ambiente Seguro
            </p>
        </div>
      </div>
      
      <div className="mt-8 text-slate-500 text-xs">
         &copy; {new Date().getFullYear()} Ponto Inteligente Enterprise
      </div>
    </div>
  );
};

export default LoginScreen;