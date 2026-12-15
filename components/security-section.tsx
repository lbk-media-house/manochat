'use client';
import { useState } from 'react';
import { ShieldCheck, ShieldAlert, KeyRound, Copy, Check } from 'lucide-react';
import { startTotpSetup, confirmTotpSetup, disableTotp, cancelTotpSetup } from '@/app/(admin)/settings/security-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Props {
  enabled: boolean;
  remainingBackupCodes: number;
}

type View = 'idle' | 'setup' | 'confirming' | 'disabling';

export function SecuritySection({ enabled, remainingBackupCodes }: Props) {
  const [view, setView] = useState<View>('idle');
  const [qrSvg, setQrSvg] = useState('');
  const [secret, setSecret] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function onStart() {
    setBusy(true); setError('');
    try {
      const res = await startTotpSetup();
      setQrSvg(res.qrSvg);
      setSecret(res.secret);
      setBackupCodes(res.backupCodes);
      setView('setup');
    } catch (e: any) {
      setError(e?.message ?? 'Erro ao iniciar setup');
    } finally { setBusy(false); }
  }

  async function onConfirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const res = await confirmTotpSetup(code);
    setBusy(false);
    if (res.ok) {
      setView('idle');
      setCode(''); setQrSvg(''); setSecret(''); setBackupCodes([]);
      window.location.reload();
    } else setError(res.error ?? 'Erro');
  }

  async function onCancel() {
    await cancelTotpSetup();
    setView('idle');
    setCode(''); setQrSvg(''); setSecret(''); setBackupCodes([]); setError('');
  }

  async function onDisable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const res = await disableTotp(code);
    setBusy(false);
    if (res.ok) { setView('idle'); setCode(''); window.location.reload(); }
    else setError(res.error ?? 'Erro');
  }

  function copyBackupCodes() {
    navigator.clipboard.writeText(backupCodes.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="gap-4 p-6">
      <h2 className="font-semibold flex items-center gap-2">
        {enabled ? <ShieldCheck className="w-4 h-4 text-accent-foreground" /> : <ShieldAlert className="w-4 h-4 text-primary" />}
        Autenticação 2FA (Google Authenticator)
      </h2>

      {view === 'idle' && (
        <>
          {enabled ? (
            <div className="space-y-3">
              <p className="text-sm text-accent-foreground">2FA ativo. Login exige código TOTP além da senha.</p>
              <p className="text-xs text-muted-foreground">Backup codes restantes: <strong>{remainingBackupCodes}</strong> de 10.</p>
              <button
                onClick={() => { setView('disabling'); setError(''); setCode(''); }}
                className="text-sm text-destructive hover:underline inline-flex items-center gap-1.5"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Desativar 2FA
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Adicione uma camada extra de proteção exigindo um código de 6 dígitos do Google Authenticator (ou Authy / 1Password) no login.</p>
              <Button onClick={onStart} disabled={busy}>
                {busy ? 'Gerando...' : 'Ativar 2FA'}
              </Button>
            </div>
          )}
        </>
      )}

      {view === 'setup' && (
        <form onSubmit={onConfirm} className="space-y-4">
          <div className="border border-primary rounded-lg p-3 text-xs text-primary">
            <strong>1.</strong> Escaneie este QR code no seu app autenticador (Google Authenticator, Authy, 1Password).<br />
            <strong>2.</strong> <strong className="text-destructive">Salve os backup codes abaixo agora</strong> - eles não serão mostrados de novo.<br />
            <strong>3.</strong> Digite o código de 6 dígitos que o app gerar pra confirmar.
          </div>
          <div className="flex gap-4">
            <div className="border border-border rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div className="space-y-2 flex-1">
              <p className="text-xs text-muted-foreground">Não consegue escanear? Digite manualmente:</p>
              <code className="block text-xs bg-muted px-2 py-1 rounded-lg break-all font-mono">{secret}</code>
            </div>
          </div>
          <div className="border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-y-3 mb-2">
              <p className="text-xs font-medium text-foreground">Backup codes (use 1x cada se perder o phone):</p>
              <button type="button" onClick={copyBackupCodes} className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
                {copied ? <><Check className="w-3 h-3" /> Copiado</> : <><Copy className="w-3 h-3" /> Copiar todos</>}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1 font-mono text-xs bg-muted/50 border border-border rounded-lg p-2">
              {backupCodes.map((c, i) => <code key={i} className="px-1">{c}</code>)}
            </div>
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="totp-confirm" className="text-xs">Digite o código atual do app:</Label>
              <Input
                id="totp-confirm"
                value={code} onChange={e=>setCode(e.target.value)}
                inputMode="numeric" maxLength={6} required
                className="font-mono tracking-widest text-center text-lg"
                placeholder="000000"
              />
            </div>
            <Button type="submit" disabled={busy || code.length !== 6}>
              {busy ? '...' : 'Confirmar'}
            </Button>
            <Button type="button" variant="ghost" className="text-muted-foreground" onClick={onCancel}>Cancelar</Button>
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
        </form>
      )}

      {view === 'disabling' && (
        <form onSubmit={onDisable} className="space-y-3">
          <p className="text-sm text-foreground flex items-center gap-1.5"><KeyRound className="w-4 h-4 text-muted-foreground" /> Digite um código TOTP (6 dígitos) ou backup (XXXX-XXXX-XXXX) pra confirmar:</p>
          <Input
            value={code} onChange={e=>setCode(e.target.value)}
            required maxLength={14}
            className="font-mono tracking-widest text-center"
            placeholder="000000 ou backup"
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? '...' : 'Desativar 2FA'}
            </Button>
            <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => { setView('idle'); setError(''); setCode(''); }}>Cancelar</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
