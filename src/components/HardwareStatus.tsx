import { useLanguage } from './LanguageProvider';
import type { GuitarSettings } from '@/lib/protocol/guitarSettings';
import { preferredName } from '@/lib/i18n/translate';

/** Read-only hardware status: never sends commands or substitutes material metadata. */
export function HardwareStatus({connected,settings}:{connected:boolean;settings:GuitarSettings|null}) {
  const {t,language}=useLanguage();
  if(!connected || !settings) return null;
  const mode=['手动','半自动','自动'][settings.musicMode ?? -1];
  const name=preferredName({zh:settings.toneNameZh ?? '',en:settings.toneNameEn ?? ''},language);
  return <div className="hardware-status" role="status" aria-label={t('硬件状态')} data-language-value="">
    <span title={name}>{t('音色')} <b>{settings.toneSlot === undefined ? '—' : String(settings.toneSlot).padStart(2,'0')}{name && ` · ${name}`}</b></span>
    <span>BPM <b>{settings.bpm ?? '—'}</b></span>
    <span>{t('移调')} <b>{settings.capo === undefined ? '—' : settings.capo>0 ? `+${settings.capo}` : settings.capo}</b></span>
    <span>{t('模式')} <b>{mode ? t(mode) : '—'}</b></span>
    <span>{t('左手')} <b>{settings.leftMode ?? '—'}</b> / {t('右手')} <b>{settings.rightMode ?? '—'}</b></span>
  </div>;
}
