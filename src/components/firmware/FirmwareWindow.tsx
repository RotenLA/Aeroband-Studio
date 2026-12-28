import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useLanguage } from '@/components/LanguageProvider';
import { parseFirmwarePackage, PackageError, type FirmwarePackage } from '@/lib/firmwarePackage';
import { OtaError, type OtaProgress } from '@/lib/protocol/ota';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connected: boolean;
  /** False while the app is still reading or writing the guitar. */
  ready: boolean;
  onUpgrade: (pkg: FirmwarePackage, onProgress: (p: OtaProgress) => void, onSession: (cancel: () => boolean) => void) => Promise<void>;
  onReconnect: () => void;
}
type Phase = 'select' | 'running' | 'done' | 'failed';

/** Measured on hardware: ~109 ms per 3056-byte packet, ~105 s unpack and ~90 s flashing. */
const SECONDS_PER_PACKET = 0.109;
const PACKET_BYTES = 3056;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Locked while an upgrade runs: no outside click, Esc or close button can dismiss it. */
export function FirmwareWindow({ open, onOpenChange, connected, ready, onUpgrade, onReconnect }: Props) {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<Phase>('select');
  const [fileName, setFileName] = useState('');
  const [pkg, setPkg] = useState<FirmwarePackage | null>(null);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [progress, setProgress] = useState<OtaProgress | null>(null);
  const [failure, setFailure] = useState<{ message: string; detail: string; cancelled: boolean } | null>(null);
  const [now, setNow] = useState(0);
  const stageStart = useRef<{ stage: string; at: number }>({ stage: '', at: 0 });
  const cancelRef = useRef<() => boolean>(() => false);
  const busy = phase === 'running';

  // A finished or failed run is not shown again when the window is reopened.
  useEffect(() => { if (!open) setPhase(p => (p === 'running' ? p : 'select')); }, [open]);

  useEffect(() => {
    if (!busy) return;
    const tick = setInterval(() => setNow(Date.now()), 500);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    // Keeps the computer from sleeping during the transfer where the WebView supports it.
    let lock: { release: () => Promise<void> } | null = null, over = false;
    const wake = (navigator as unknown as { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    void wake?.request('screen').then(l => { if (over) void l.release(); else lock = l; }).catch(() => undefined);
    return () => { over = true; clearInterval(tick); window.removeEventListener('beforeunload', warn); void lock?.release().catch(() => undefined); };
  }, [busy]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); setFileError(''); setPkg(null); setFileName(file.name);
    try {
      if (file.size > 256 * 1024 * 1024) throw new PackageError('固件包超过琴可接收的大小');
      const data = new Uint8Array(await file.arrayBuffer());
      // Let "reading" paint before the checksum pass.
      await new Promise(r => setTimeout(r, 30));
      setPkg(parseFirmwarePackage(data));
    } catch (e) {
      setFileError(e instanceof PackageError ? e.message : '读取固件包失败');
    } finally { setReading(false); }
  };

  const start = async () => {
    if (!pkg || busy) return;
    setPhase('running'); setFailure(null); setProgress(null);
    stageStart.current = { stage: '', at: Date.now() }; setNow(Date.now());
    try {
      await onUpgrade(pkg, p => {
        if (p.stage !== stageStart.current.stage) stageStart.current = { stage: p.stage, at: Date.now() };
        setProgress(p);
      }, cancel => { cancelRef.current = cancel; });
      setPhase('done');
    } catch (e) {
      const known = e instanceof OtaError;
      setFailure({ message: known ? e.message : (e as Error).message, detail: known ? e.detail : '', cancelled: known && e.cancelled });
      setPhase('failed');
    }
  };

  const elapsed = Math.max(0, (now - stageStart.current.at) / 1000);
  const stage = progress?.stage ?? 'prepare';
  const step = stage === 'unpack' ? 1 : stage === 'install' || stage === 'done' ? 2 : 0;
  const sent = progress?.packets ? progress.packet / progress.packets : 0;
  const remaining = progress && progress.packet > 20 ? (progress.packets - progress.packet) * (elapsed / progress.packet) : null;
  const minutes = pkg ? Math.max(1, Math.round(Math.ceil(pkg.data.length / PACKET_BYTES) * SECONDS_PER_PACKET / 60)) : 0;
  const percent = stage === 'transfer' ? Math.floor(sent * 100) : stage === 'install' ? progress?.percent ?? 0 : null;

  return <DialogPrimitive.Root open={open} onOpenChange={v => { if (!busy) onOpenChange(v); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fw-overlay" />
      <DialogPrimitive.Content className="fw-window" data-language-value="" aria-describedby={undefined}
        onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onInteractOutside={e => e.preventDefault()}>
        <div className="fw-head">
          <DialogPrimitive.Title>{t('固件升级')}</DialogPrimitive.Title>
          {!busy && <button type="button" className="float-close" aria-label={t('关闭固件升级')} onClick={() => onOpenChange(false)}>×</button>}
        </div>

        {phase === 'select' && <>
          <label className="fw-file">
            <input type="file" accept=".pkg" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
            <span>{t(pkg ? '更换固件包' : '选择固件包')}</span>
            <small>{fileName || t('琴的整机固件 .pkg')}</small>
          </label>
          {reading && <p className="fw-note">{t('正在读取并校验…')}</p>}
          {fileError && <p className="fw-error" role="alert">{t(fileError)}</p>}
          {pkg && <div className="fw-info">
            <div><span>{t('固件大小')}</span><b>{(pkg.data.length / 1048576).toFixed(2)} MB</b></div>
            <div><span>{t('整包校验')}</span><b>{t('校验通过')} · CRC32 {pkg.crc.toString(16).padStart(8, '0').toUpperCase()}</b></div>
            <details>
              <summary>{t('包含子固件')} · {pkg.parts.length}</summary>
              <ul>{pkg.parts.map((part, i) => <li key={i}><span>{part.name}</span><small>{(part.size / 1024).toFixed(0)} KB</small></li>)}</ul>
            </details>
            <p className="fw-note">{t('预计传输时间：')}{minutes} {t('分钟，之后琴解包写入约 3 分钟')}</p>
          </div>}
          <p className="fw-warn">{t('升级期间请勿拔线、关闭琴电源、关闭软件或让电脑休眠。')}</p>
          {!connected && <p className="fw-note">{t('请先在“连接”里连接串口，再开始升级。')}</p>}
          <div className="fw-actions">
            <button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('取消')}</button>
            <button type="button" className="conn-btn on" disabled={!pkg || !connected || !ready} onClick={() => { void start(); }}>{t('开始升级')}</button>
          </div>
        </>}

        {phase === 'running' && <>
          <ol className="fw-steps">
            {['传输固件', '琴端解包', '琴端写入'].map((name, i) =>
              <li key={name} className={i < step ? 'past' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}>{i + 1}. {t(name)}</li>)}
          </ol>
          <div className={percent === null ? 'fw-bar waiting' : 'fw-bar'} role="progressbar" aria-label={t(['传输固件', '琴端解包', '琴端写入'][step] ?? '')}
            aria-valuemin={0} aria-valuemax={100} {...(percent === null ? {} : { 'aria-valuenow': percent })}>
            <i key={percent === null ? 'waiting' : 'value'} style={percent === null ? undefined : { width: `${percent}%` }} />
          </div>
          <div className="fw-status" role="status">
            {stage === 'prepare' && <span>{t('正在与琴握手…')}</span>}
            {stage === 'transfer' && <>
              <b>{percent}%</b>
              <span>{progress?.packet} / {progress?.packets} {t('个数据包')}</span>
              {remaining !== null && <span>{t('剩余约')} {clock(remaining)}</span>}
            </>}
            {stage === 'verify' && <span>{t('正在校验整包…')}</span>}
            {stage === 'unpack' && <span>{t('琴正在解包，已等待')} {clock(elapsed)}{t('（通常约 2 分钟，期间没有进度是正常的）')}</span>}
            {stage === 'install' && <><b>{percent}%</b><span>{t('琴正在写入各芯片')}</span></>}
          </div>
          <p className="fw-warn">{t(step === 0 ? '请勿拔线、关闭软件或让电脑休眠。' : '琴正在刷写：请勿断电、拔线或关闭软件。')}</p>
          <div className="fw-actions">
            {(stage === 'prepare' || stage === 'transfer') && <button type="button" className="conn-btn" onClick={() => cancelRef.current()}>{t('取消传输')}</button>}
          </div>
        </>}

        {phase === 'done' && <>
          <p className="fw-result ok" role="status">{t('升级成功，琴正在重启。')}</p>
          <p className="fw-note">{t('串口已关闭。等琴启动完成后点“重新连接”。')}</p>
          <div className="fw-actions">
            <button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('关闭窗口')}</button>
            <button type="button" className="conn-btn on" onClick={() => { onOpenChange(false); onReconnect(); }}>{t('重新连接')}</button>
          </div>
        </>}

        {phase === 'failed' && failure && <>
          <p className="fw-result bad" role="alert">{t(failure.cancelled ? '已取消' : '升级未完成')}</p>
          <p className="fw-note">{t(failure.message)}{failure.detail}</p>
          <div className="fw-actions">
            <button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('关闭窗口')}</button>
            <button type="button" className="conn-btn on" onClick={() => setPhase('select')}>{t('返回选择')}</button>
          </div>
        </>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
