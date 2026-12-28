import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useLanguage } from '@/components/LanguageProvider';
import { hasNativeHost } from '@/lib/nativeSerial';
import { chooseBank, matchRange, probeDevice, readStatus, startWrite, dreamMessage, hexWord, wordsToMB, DreamError, type DreamBank, type DreamDevice, type DreamStatus } from '@/lib/dream';

interface Props { open: boolean; onOpenChange: (open: boolean) => void }
type Phase = 'select' | 'running' | 'done' | 'failed';
type Failure = { code: string; detail: string };

/** The official tool reaches about 2 MB/s on this hardware. */
const BYTES_PER_SECOND = 2e6;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const asFailure = (e: unknown): Failure => e instanceof DreamError ? { code: e.code, detail: e.detail } : { code: 'unknown', detail: e instanceof Error ? e.message : String(e) };

/** Locked while the flash is written: no outside click, Esc, close or cancel, because a partial bank is unusable. */
export function DreamWindow({ open, onOpenChange }: Props) {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<Phase>('select');
  const [bank, setBank] = useState<DreamBank | null>(null);
  const [device, setDevice] = useState<DreamDevice | null>(null);
  const [fileError, setFileError] = useState<Failure | null>(null);
  const [deviceError, setDeviceError] = useState<Failure | null>(null);
  const [probing, setProbing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [status, setStatus] = useState<DreamStatus | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const probeRun = useRef(0);
  const native = hasNativeHost();
  const busy = phase === 'running';

  const probe = async () => {
    const run = ++probeRun.current;
    setProbing(true); setDeviceError(null); setDevice(null);
    try {
      const found = await probeDevice();
      if (run === probeRun.current) setDevice(found);
    } catch (e) {
      if (run === probeRun.current) setDeviceError(asFailure(e));
    } finally { if (run === probeRun.current) setProbing(false); }
  };

  useEffect(() => {
    if (!open || !native) return;
    setPhase(p => (p === 'running' ? p : 'select'));
    setFailure(null);
    if (!busy) void probe();
    // Only re-run when the window is opened.
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const s = await readStatus();
        if (stop) return;
        setStatus(s); setElapsed((Date.now() - started) / 1000);
        if (s.state === 'done') { setPhase('done'); return; }
        if (s.state === 'failed') { setFailure({ code: s.code, detail: s.detail }); setPhase('failed'); return; }
      } catch { /* The next poll answers; the write itself does not depend on the page. */ }
      if (!stop) timer = setTimeout(() => { void poll(); }, 400);
    };
    void poll();
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { stop = true; clearTimeout(timer); window.removeEventListener('beforeunload', warn); };
  }, [busy]);

  const choose = async () => {
    setChoosing(true); setFileError(null);
    try {
      const picked = await chooseBank();
      // The areas do not depend on the file, so the instrument is only opened again when none have been read.
      if (picked) { setBank(picked); if (!device) await probe(); }
    } catch (e) {
      setBank(null); setFileError(asFailure(e));
    } finally { setChoosing(false); }
  };

  const start = async () => {
    setFailure(null); setStatus(null); setElapsed(0);
    try {
      await startWrite();
      setPhase('running');
    } catch (e) {
      setFailure(asFailure(e)); setPhase('failed');
    }
  };

  const target = device && bank ? matchRange(device, bank) : undefined;
  const mismatch = !!bank && !!device && !target;
  const percent = status?.total ? Math.floor(status.sent / status.total * 100) : 0;
  const finishing = !!status?.total && status.sent >= status.total;
  const remaining = status && status.sent > 4 * 1048576 && !finishing ? (status.total - status.sent) * (elapsed / status.sent) : null;
  const estimate = bank ? Math.max(1, Math.round(bank.size / BYTES_PER_SECOND)) : 0;

  return <DialogPrimitive.Root open={open} onOpenChange={v => { if (!busy) onOpenChange(v); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fw-overlay" />
      <DialogPrimitive.Content className="fw-window" data-language-value="" aria-describedby={undefined}
        onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onInteractOutside={e => e.preventDefault()}>
        <div className="fw-head">
          <DialogPrimitive.Title>{t('Dream 音源升级')}</DialogPrimitive.Title>
          {!busy && <button type="button" className="float-close" aria-label={t('关闭音源升级')} onClick={() => onOpenChange(false)}>×</button>}
        </div>

        {!native && <>
          <p className="fw-note">{t('音源升级需要直接访问 USB，只能在 Windows 或 Mac 桌面版里使用。')}</p>
          <div className="fw-actions"><button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('关闭窗口')}</button></div>
        </>}

        {native && phase === 'select' && <>
          <div className="fw-file">
            <button type="button" disabled={choosing || probing} onClick={() => { void choose(); }}>{t(bank ? '更换音色库' : '选择音色库')}</button>
            <small>{bank ? bank.name : t('Dream 音色库 .bin')}</small>
          </div>
          {fileError && <p className="fw-error" role="alert">{t(dreamMessage(fileError.code))}</p>}
          {bank && <div className="fw-info">
            <div><span>{t('音色库大小')}</span><b>{(bank.size / 1048576).toFixed(2)} MB</b></div>
            <div><span>{t('写入地址')}</span><b>{hexWord(bank.startWord)} – {hexWord(bank.endWord)}</b></div>
            <p className="fw-note">{t('预计写入时间：约')} {clock(estimate)}</p>
          </div>}

          <div className="fw-device">
            <span role="status">{probing ? t('正在检测琴的音源接口…') : device ? t('已连接琴的音源接口') : ''}</span>
            <button type="button" className="conn-btn" disabled={probing || choosing} onClick={() => { void probe(); }}>{t('重新检测')}</button>
          </div>
          {deviceError && <p className="fw-error" role="alert">{t(dreamMessage(deviceError.code))}{deviceError.detail && <small> {deviceError.detail}</small>}</p>}
          {target && <p className="fw-note">{t('目标分区')} <b>{target.name}</b> · {wordsToMB(target.start)}–{wordsToMB(target.end)} MB</p>}
          {mismatch && <p className="fw-error" role="alert">{t(dreamMessage('no_range'))}</p>}
          {device && <details className="fw-info">
            <summary>{t('琴内分区')} · {device.ranges.length}</summary>
            <ul>{device.ranges.map((r, i) => <li key={i}><span>{r.name}</span><small>{hexWord(r.start)} – {hexWord(r.end)}</small></li>)}</ul>
          </details>}

          <p className="fw-warn">{t('写入会覆盖琴内原有音色库，开始后不能取消。期间请勿拔线、断电、弹奏或让电脑休眠。')}</p>
          <div className="fw-actions">
            <button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('取消')}</button>
            <button type="button" className="conn-btn on" disabled={!bank || !target || probing || choosing} onClick={() => { void start(); }}>{t('开始写入')}</button>
          </div>
        </>}

        {native && phase === 'running' && <>
          <div className={finishing || !status?.sent ? 'fw-bar waiting' : 'fw-bar'} role="progressbar" aria-label={t('音色库写入进度')}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <i key={finishing || !status?.sent ? 'waiting' : 'value'} style={finishing || !status?.sent ? undefined : { width: `${percent}%` }} />
          </div>
          <div className="fw-status" role="status">
            {!status?.sent && <span>{t('正在准备写入…')}</span>}
            {!!status?.sent && !finishing && <>
              <b>{percent}%</b>
              <span>{(status.sent / 1048576).toFixed(1)} / {(status.total / 1048576).toFixed(1)} MB</span>
              {remaining !== null && <span>{t('剩余约')} {clock(remaining)}</span>}
            </>}
            {finishing && <span>{t('数据已发完，琴正在保存索引…')}</span>}
          </div>
          <p className="fw-warn">{t('正在写入音源：请勿断电、拔线、弹奏或关闭软件。')}</p>
        </>}

        {native && phase === 'done' && <>
          <p className="fw-result ok" role="status">{t('音色库写入完成。')}</p>
          <p className="fw-warn">{t('请关闭琴的电源再重新打开，新音色库才会生效。')}</p>
          <div className="fw-actions"><button type="button" className="conn-btn on" onClick={() => onOpenChange(false)}>{t('关闭窗口')}</button></div>
        </>}

        {native && phase === 'failed' && failure && <>
          <p className="fw-result bad" role="alert">{t('音色库写入未完成')}</p>
          <p className="fw-note">{t(dreamMessage(failure.code))}{failure.detail && <small> {failure.detail}</small>}</p>
          {status?.wrote && <p className="fw-warn">{t('琴内音色库已被部分改写。请把琴断电重启后，重新完整写入一次。')}</p>}
          <div className="fw-actions">
            <button type="button" className="conn-btn" onClick={() => onOpenChange(false)}>{t('关闭窗口')}</button>
            <button type="button" className="conn-btn on" onClick={() => { setPhase('select'); void probe(); }}>{t('返回选择')}</button>
          </div>
        </>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
